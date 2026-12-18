/**
 * ADR-0021: "a set opens only from the start pose" (the trunk rise at the
 * top of a held cycle, in the person's torso lengths). Prints the tables of
 * the ADR for the mechanism in the engine: the distribution on held cycles
 * with the check off, the bound by the written rule, leave-one-subject-out,
 * and phantom reps and core counts on the selection conditions with the
 * check off and on.
 *
 *   yarn tsx tools/fixtures/startStudy.ts <replay-fixtures dir> \
 *       [--web <web-detector dir>] [--dist-only]
 *
 * <replay-fixtures dir>: the `replay-fixtures-<sha>` artifact of a Device
 * run (degraded landmarks `<clip>.mp-full-deg-<profile>.landmarks.json`).
 * --web: the `web-detector-<sha>` artifact of the same run, a second set of
 * landmarks of the same clips that no bound was set on (report only).
 * Dev clips only.
 *
 * The comparison of the three candidates of the ADR (A lean angle, B this
 * one, C still rest) ran on the study commits named in the ADR; the two
 * that were not selected are not in the core.
 */
import { readdirSync } from 'node:fs';
import * as path from 'node:path';
import {
  POSTURE_V2,
  type CycleTrace,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import { quantile } from './cycles';
import { findDegraded } from './degrade';
import {
  applyWindow,
  isOnSetup,
  loadClips,
  loadDefs,
  predictWithEngine,
  readJsonMaybeGz,
  readManifestViews,
  scoreClip,
  type Clip,
  type Evaluation,
} from './evalLib';
import { CORE_REP_EXERCISES, transformFrames, type Condition } from './gates';
import { FPS_GRID, subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The rule of ADR-0021 (that of ADR-0011): 0.7 × p1, down to 0.05. */
export function riseThreshold(d: readonly number[]): number {
  const p1 = quantile(d, 0.01);
  return p1 === null ? Number.NaN : Math.floor((0.7 * p1) / 0.05 + 1e-9) * 0.05;
}

type Cond = { name: string; frames: (c: Clip) => PoseFrame[] | null };

function degradedConditions(dir: string): Cond[] {
  const found = findDegraded(dir);
  return [...found.keys()].sort().map((profile) => ({
    name: profile,
    frames: (c: Clip) => {
      const file = found.get(profile)!.get(c.id);
      if (!file) return null;
      const doc = readJsonMaybeGz(file) as { frames: PoseFrame[] };
      return applyWindow(doc.frames, c.labels.window);
    },
  }));
}

/** Clean, the design noise of ADR-0010/0011 and the three degraded replays. */
function thresholdConditions(dir: string): Cond[] {
  const out: Cond[] = [{ name: 'sạch', frames: (c) => [...c.frames] }];
  for (const sigma of [0.003, 0.005]) {
    for (const seed of SEEDS) {
      out.push({
        name: `σ ${sigma} s${seed}`,
        frames: (c) => transformFrames(c.frames, { noise: { sigma } }, seed),
      });
    }
  }
  out.push(...degradedConditions(dir));
  return out;
}

/** The six G5 gate cells × seeds (as gatesReport.ts runs them). */
function g5Conditions(): Cond[] {
  const out: Cond[] = [];
  for (const sigma of [0.002, 0.004]) {
    for (const level of ['15', '10']) {
      for (const cell of FPS_GRID[level]!) {
        for (const seed of SEEDS) {
          const cond: Condition = { cell, noise: { sigma } };
          out.push({
            name: `G5 σ ${sigma} · cam ${cell.cameraFps}, L ${cell.busyMs} s${seed}`,
            frames: (c) => transformFrames(c.frames, cond, seed),
          });
        }
      }
    }
  }
  return out;
}

/** Landmark files `<clip>.<detector>.landmarks.json` under `dir`. */
function landmarkFiles(dir: string, detector: string): Map<string, string> {
  const out = new Map<string, string>();
  const tail = `.${detector}.landmarks.json`;
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(tail)) {
        out.set(e.name.slice(0, -tail.length), full);
      }
    }
  };
  walk(dir);
  return out;
}

/** The web detector's landmarks of the same clips (R12 part D). */
function webConditions(dir: string): Cond[] {
  return [
    ['web sạch', 'mp-web'],
    ['web dark', 'mp-web-deg-dark'],
  ].map(([name, detector]) => {
    const files = landmarkFiles(dir, detector!);
    return {
      name: name!,
      frames: (c: Clip) => {
        const file = files.get(c.id);
        if (!file) return null;
        const doc = readJsonMaybeGz(file) as { frames: PoseFrame[] };
        return applyWindow(doc.frames, c.labels.window);
      },
    };
  });
}

type Run = {
  cond: string;
  clip: string;
  exercise: string;
  kind: Evaluation['kind'];
  onSetup: boolean;
  label: number;
  reps: number;
  /** Held cycles that were then counted (first reps of a set). */
  held: CycleTrace[];
  /** Every counted cycle (the phantom chains on negatives). */
  counted: CycleTrace[];
};

/** One evaluation of one clip; `bound`: null = check off. */
function runOne(
  cond: Cond,
  clip: Clip,
  ev: Evaluation,
  def: ExerciseDef,
  view: string | null,
  bound: number | null
): Run | null {
  const frames = cond.frames(clip);
  if (!frames || frames.length === 0) return null;
  const traces: CycleTrace[] = [];
  const moved = { ...clip, frames };
  const p = predictWithEngine(moved, def, {
    onCycle: (c) => traces.push(c),
    startMinRise: bound,
  });
  const r = scoreClip(moved, ev, def, view, p);
  const ends = new Set(p.repCycleEnds ?? []);
  const counted = traces.filter((t) => ends.has(t.endT));
  return {
    cond: cond.name,
    clip: clip.id,
    exercise: ev.exercise,
    kind: ev.kind,
    onSetup: isOnSetup(def, view),
    label: r.labelReps ?? 0,
    reps: r.predReps ?? 0,
    held: counted.filter((t) => !t.setOpen),
    counted,
  };
}

const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '—');
function dist(xs: readonly number[]): string {
  const v = xs.filter(Number.isFinite);
  const q = (p: number) => f2(quantile(v, p) ?? Number.NaN);
  return `${v.length} | ${q(0)} / ${q(0.01)} / ${q(0.5)} / ${q(0.99)} / ${q(1)}`;
}

function main(argv: string[]): void {
  const dir = argv[0];
  if (!dir || dir.startsWith('--')) {
    throw new Error(
      'usage: startStudy.ts <replay-fixtures dir> [--web <dir>] [--dist-only]'
    );
  }
  const webAt = argv.indexOf('--web');
  const webDir = webAt >= 0 ? argv[webAt + 1] : undefined;
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = loadClips(path.join(ROOT, 'fixtures'), DETECTOR).filter(
    (c) => !c.synthetic && c.labels.split === 'dev'
  );
  const standing = new Set(
    [...defs.values()]
      .filter(
        (d) =>
          d.mode === 'rep' &&
          d.counter &&
          d.postureGate.family === 'standingUpright'
      )
      .map((d) => d.id)
  );
  const say = (s = '') => console.log(s);
  const tConds = thresholdConditions(dir);
  const sConds = [tConds[0]!, ...degradedConditions(dir), ...g5Conditions()];
  const evals = clips.flatMap((clip) =>
    clip.labels.evaluate
      .filter((ev) => standing.has(ev.exercise))
      .map((ev) => ({ clip, ev, def: defs.get(ev.exercise)! }))
  );
  const run = (cond: Cond, e: (typeof evals)[number], bound: number | null) =>
    runOne(cond, e.clip, e.ev, e.def, views.get(e.clip.id) ?? null, bound);
  /** Positive sets on setup of the standing family: the threshold data. */
  const positives = evals.filter(
    (e) =>
      e.ev.kind !== 'negative' && isOnSetup(e.def, views.get(e.clip.id) ?? null)
  );
  const inEngine = POSTURE_V2.standingStartMinRise;
  say(
    `Bài họ standingUpright có bộ đếm v2: ${[...standing].sort().join(', ')} · hiệp dương đúng setup: ${positives.length} · điều kiện đặt ngưỡng: ${tConds.length} · điều kiện chọn: ${sConds.length} · ngưỡng trong engine: ${inEngine}`
  );

  // 1. Check off on the threshold conditions: D and the LOSO baseline.
  const base = new Map<string, Run>();
  const key = (cond: string, clip: string, ex: string) =>
    `${cond}|${clip}|${ex}`;
  for (const cond of tConds) {
    for (const e of positives) {
      const r = run(cond, e, null);
      if (r) base.set(key(cond.name, r.clip, r.exercise), r);
    }
  }
  const riseOf = (keep: (r: Run) => boolean) =>
    [...base.values()]
      .filter(keep)
      .flatMap((r) => r.held)
      .map((c) => c.topRise);
  say(
    '\n### Phân bố D: vai cao hơn hông ÷ thân, ở đỉnh chu kỳ được giữ rồi được đếm (kiểm tra tắt)\n'
  );
  say('| Nhóm | n | min / p1 / p50 / p99 / max |');
  say('|---|---|---|');
  const groups: Array<[string, (r: Run) => boolean]> = [
    ['mọi điều kiện đặt ngưỡng', () => true],
    ['sạch', (r) => r.cond === 'sạch'],
    ['σ 0,003 và 0,005', (r) => r.cond.startsWith('σ')],
    ['dark', (r) => r.cond === 'dark'],
    ['blur', (r) => r.cond === 'blur'],
    ['lowres', (r) => r.cond === 'lowres'],
    ...[...standing]
      .sort()
      .map((ex): [string, (r: Run) => boolean] => [
        `bài ${ex}`,
        (r) => r.exercise === ex,
      ]),
  ];
  for (const [name, keep] of groups) say(`| ${name} | ${dist(riseOf(keep))} |`);
  const subjects = [
    ...new Set(positives.map((e) => subjectOf(e.clip.id))),
  ].sort();
  say('\nTheo người tập (mọi điều kiện đặt ngưỡng):\n');
  say('| Người tập | n | min / p1 / p50 / p99 / max |');
  say('|---|---|---|');
  for (const subj of subjects) {
    say(`| ${subj} | ${dist(riseOf((r) => subjectOf(r.clip) === subj))} |`);
  }
  const all = riseOf(() => true);
  const unknown = all.filter((x) => !Number.isFinite(x)).length;
  const thr = (keep: (r: Run) => boolean) =>
    riseThreshold(riseOf(keep).filter(Number.isFinite));
  const u = thr(() => true);
  const dMin = quantile(all, 0) ?? Number.NaN;
  say(
    `\nChưa đo được (NaN, cho qua): ${unknown}/${all.length}. **Ngưỡng theo luật trên mọi người tập: u = ${f2(u)}** (0,7 × p1 = ${f2(0.7 * (quantile(all, 0.01) ?? Number.NaN))}, làm tròn xuống 0,05); trong engine: ${inEngine}. Lề phía hiệp thật: min(D) ${f2(dMin)} − u = ${f2(dMin - u)}.`
  );
  if (argv.includes('--dist-only')) return;

  // 2. Leave-one-subject-out: lost exact runs on the held-out subject.
  say(
    '\n### Bỏ một người (LOSO): ngưỡng từ những người còn lại, chấm người bỏ ra\n'
  );
  say('| Bỏ ra | Lượt | Đúng khi tắt | Ngưỡng | Lượt mất | Lượt thêm |');
  say('|---|---|---|---|---|---|');
  let lostTotal = 0;
  for (const subj of subjects) {
    const t = thr((r) => subjectOf(r.clip) !== subj);
    let runs = 0;
    let exact = 0;
    let lost = 0;
    let gained = 0;
    for (const cond of tConds) {
      for (const e of positives) {
        if (subjectOf(e.clip.id) !== subj) continue;
        const b = base.get(key(cond.name, e.clip.id, e.ev.exercise));
        const r = b && run(cond, e, t);
        if (!b || !r) continue;
        runs++;
        const was = b.reps === b.label;
        const now = r.reps === r.label;
        if (was) exact++;
        if (was && !now) lost++;
        if (!was && now) gained++;
      }
    }
    lostTotal += lost;
    say(`| ${subj} | ${runs} | ${exact} | ${f2(t)} | ${lost} | ${gained} |`);
  }
  say(`\nTổng lượt mất: ${lostTotal}.`);

  // 3. Selection conditions: phantom reps on negatives, core squat counts.
  say('\n### Điều kiện chọn: rep ảo trên clip âm và squat lõi đếm đúng\n');
  const wConds = webDir ? webConditions(webDir) : [];
  const groupOf = (cond: string) =>
    cond.startsWith('G5') ? 'G5 (6 ô cổng × 10 seed)' : cond;
  const names = [
    'sạch',
    'dark',
    'blur',
    'lowres',
    'G5 (6 ô cổng × 10 seed)',
    ...wConds.map((c) => c.name),
  ];
  const coreNames = names.filter((n) => !n.startsWith('G5'));
  const chains: string[] = [];
  say(
    `| Kiểm tra | ${names.map((n) => `Rep ảo: ${n}`).join(' | ')} | ${coreNames
      .map((n) => `Squat lõi đúng: ${n}`)
      .join(' | ')} |`
  );
  say(`|${'---|'.repeat(1 + names.length + coreNames.length)}`);
  for (const bound of [null, u]) {
    const phantom = new Map<string, Map<string, number>>();
    const core = new Map<string, { exact: number; runs: number }>();
    for (const cond of [...sConds, ...wConds]) {
      const g = groupOf(cond.name);
      for (const e of evals) {
        const neg = e.ev.kind === 'negative';
        if (!neg && cond.name.startsWith('G5')) continue;
        const r = run(cond, e, bound);
        if (!r) continue;
        if (neg) {
          if (r.reps === 0) continue;
          const m = phantom.get(g) ?? new Map<string, number>();
          const id = `${r.clip} (${r.exercise})`;
          m.set(id, Math.max(m.get(id) ?? 0, r.reps));
          phantom.set(g, m);
          if (bound === null) {
            chains.push(
              `| ${cond.name} | ${id} | ${r.counted.map((c) => `${(c.startT / 1000).toFixed(2)} s: ${f2(c.topRise)}`).join('; ')} |`
            );
          }
        } else if (
          r.onSetup &&
          (CORE_REP_EXERCISES as readonly string[]).includes(r.exercise)
        ) {
          const s = core.get(g) ?? { exact: 0, runs: 0 };
          s.runs++;
          if (r.reps === r.label) s.exact++;
          core.set(g, s);
        }
      }
    }
    say(
      `| ${bound === null ? 'tắt' : `u = ${f2(bound)}`} | ${names
        .map((g) => {
          const m = phantom.get(g);
          return m ? [...m].map(([id, n]) => `${id} ${n}`).join('; ') : '0';
        })
        .join(' | ')} | ${coreNames
        .map((g) => {
          const s = core.get(g);
          return s ? `${s.exact}/${s.runs}` : '—';
        })
        .join(' | ')} |`
    );
  }
  say(
    '\nChuỗi ảo khi kiểm tra tắt: lúc rời đỉnh và D của từng chu kỳ được đếm (chu kỳ dưới ngưỡng bị từ chối khi bật):\n'
  );
  say('| Điều kiện | Clip | Chu kỳ |');
  say('|---|---|---|');
  for (const l of chains) say(l);
}

if (require.main === module) main(process.argv.slice(2));
