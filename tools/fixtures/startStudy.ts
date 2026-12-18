/**
 * ADR-0021 study: "a set opens only from the start pose". Measures the three
 * candidates on the dev clips and prints the tables of the ADR.
 *
 *   yarn tsx tools/fixtures/startStudy.ts <replay-fixtures dir>
 *       distributions on held cycles, thresholds by the rule written in the
 *       ADR, leave-one-subject-out, phantom reps and core counts on the
 *       selection conditions (clean, dark, blur, lowres, G5 gate cells)
 *   yarn tsx tools/fixtures/startStudy.ts gates <replay-fixtures dir> \
 *       <off|A|B|C> [threshold]
 *       every dev gate (G1-G5, G6, G7) with one candidate switched on
 *   yarn tsx tools/fixtures/startStudy.ts sweep <replay-fixtures dir> \
 *       30,35,40,45 0.55 [<web-detector dir>]
 *       information only (no selection): A at fixed limits and B, also on
 *       the web detector's landmarks of the same clips
 *
 * <replay-fixtures dir>: the `replay-fixtures-<sha>` artifact of a Device
 * run (degraded landmarks `<clip>.mp-full-deg-<profile>.landmarks.json`).
 * Dev clips only; the engine options come from `setEngineDefaults`.
 */
import { readdirSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef, PoseFrame, StartStudy } from '@gfe/core';
import { degradeResult, findDegraded } from './degrade';
import {
  applyWindow,
  isOnSetup,
  loadClips,
  loadDefs,
  predictWithEngine,
  readJsonMaybeGz,
  readManifestViews,
  scoreClip,
  setEngineDefaults,
  type Clip,
  type Evaluation,
} from './evalLib';
import { g6Detector, g6Report } from './g6';
import { CORE_REP_EXERCISES, transformFrames, type Condition } from './gates';
import { gateReport } from './gatesReport';
import { quantile } from './cycles';
import { FPS_GRID, subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export type Candidate = 'A' | 'B' | 'C';
export const CANDIDATES: readonly Candidate[] = ['C', 'A', 'B'];

/** Threshold rules of ADR-0021 ("Luật đặt ngưỡng"). */
export function leanThreshold(d: readonly number[]): number {
  const p99 = quantile(d, 0.99);
  return p99 === null ? Number.NaN : Math.ceil((1.3 * p99) / 5 - 1e-9) * 5;
}
export function riseThreshold(d: readonly number[]): number {
  const p1 = quantile(d, 0.01);
  return p1 === null ? Number.NaN : Math.floor((0.7 * p1) / 0.05 + 1e-9) * 0.05;
}

export function studyOptions(c: Candidate, threshold: number): StartStudy {
  if (c === 'A') return { leanMax: threshold };
  if (c === 'B') return { riseMin: threshold };
  return { still: true };
}

type Cond = { name: string; frames: (c: Clip) => PoseFrame[] | null };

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
  /** Every counted cycle (for phantom chains on negatives). */
  counted: CycleTrace[];
};

function runOne(
  cond: Cond,
  clip: Clip,
  ev: Evaluation,
  def: ExerciseDef,
  view: string | null,
  study: StartStudy | undefined
): Run | null {
  const frames = cond.frames(clip);
  if (!frames || frames.length === 0) return null;
  const traces: CycleTrace[] = [];
  const was = setEngineDefaults(study ? { startStudy: study } : {});
  const moved = { ...clip, frames };
  const p = predictWithEngine(moved, def, { onCycle: (c) => traces.push(c) });
  setEngineDefaults(was);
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

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '—');
function dist(xs: readonly number[], f: (x: number) => string): string {
  const v = xs.filter(Number.isFinite);
  const q = (p: number) => f(quantile(v, p) ?? Number.NaN);
  return `${v.length} | ${q(0)} / ${q(0.01)} / ${q(0.5)} / ${q(0.99)} / ${q(1)}`;
}

/** Landmark files `<clip>.<detector>.landmarks.json` under `dir`. */
function landmarkFiles(dir: string, detector: string): Map<string, string> {
  const out = new Map<string, string>();
  const tail = `.${detector}.landmarks.json`;
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(tail))
        out.set(e.name.slice(0, -tail.length), full);
    }
  };
  walk(dir);
  return out;
}

/** The web detector's landmarks of the same clips (R12 part D), as conditions. */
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

/**
 * Information only (not a selection): candidate A at fixed lean limits and
 * candidate B at its rule threshold, for the reader of the ADR. Lost and
 * gained exact runs on the threshold conditions, phantom reps on the
 * selection conditions and, with `<web dir>` (the `web-detector-<sha>`
 * artifact), on the web detector's landmarks of the same clips: a second
 * set of landmarks that no threshold was set on.
 */
function sweep(argv: string[]): void {
  const [dir, list, riseArg, webDir] = argv;
  if (!dir || !list || !riseArg) {
    throw new Error('usage: startStudy.ts sweep <dir> 30,45 0.55 [<web dir>]');
  }
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = loadClips(path.join(ROOT, 'fixtures'), DETECTOR).filter(
    (c) => !c.synthetic && c.labels.split === 'dev'
  );
  const standing = (ex: string) => {
    const d = defs.get(ex);
    return (
      !!d &&
      d.mode === 'rep' &&
      !!d.counter &&
      d.postureGate.family === 'standingUpright'
    );
  };
  const evals = clips.flatMap((clip) =>
    clip.labels.evaluate
      .filter((ev) => standing(ev.exercise))
      .map((ev) => ({ clip, ev, def: defs.get(ev.exercise)! }))
  );
  const view = (c: Clip) => views.get(c.id) ?? null;
  const tConds = thresholdConditions(dir);
  const sConds = [tConds[0]!, ...degradedConditions(dir), ...g5Conditions()];
  const wConds = webDir ? webConditions(webDir) : [];
  const variants: Array<{ name: string; study?: StartStudy }> = [
    { name: 'tắt' },
    ...list.split(',').map((t) => ({
      name: `A θ ${t}°`,
      study: { leanMax: Number(t) },
    })),
    { name: `B u ${riseArg}`, study: { riseMin: Number(riseArg) } },
  ];
  console.log(
    `| Ứng viên | Lượt dương mất / thêm (${tConds.length} điều kiện đặt ngưỡng) | Rep ảo (${sConds.length} điều kiện chọn) | Web: rep ảo sạch · dark | Web: squat đúng setup đếm đúng, sạch · dark |`
  );
  console.log('|---|---|---|---|---|');
  const base = new Map<string, boolean>();
  for (const v of variants) {
    let lost = 0;
    let gained = 0;
    const positive = (e: (typeof evals)[number]) =>
      e.ev.kind !== 'negative' && isOnSetup(e.def, view(e.clip));
    for (const cond of tConds) {
      for (const e of evals.filter(positive)) {
        const r = runOne(cond, e.clip, e.ev, e.def, view(e.clip), v.study);
        if (!r) continue;
        const k = `${cond.name}|${r.clip}|${r.exercise}`;
        const now = r.reps === r.label;
        if (!v.study) base.set(k, now);
        else if (base.get(k) && !now) lost++;
        else if (!base.get(k) && now) gained++;
      }
    }
    const phantoms = (conds: Cond[]) => {
      const m = new Map<string, number>();
      for (const cond of conds) {
        for (const e of evals) {
          if (e.ev.kind !== 'negative') continue;
          const r = runOne(cond, e.clip, e.ev, e.def, view(e.clip), v.study);
          if (r && r.reps > 0) {
            m.set(`${cond.name}: ${r.clip} (${r.exercise})`, r.reps);
          }
        }
      }
      return [...m].map(([id, n]) => `${id} ${n}`).join('; ') || '0';
    };
    const exact = (cond: Cond) => {
      let ok = 0;
      let n = 0;
      for (const e of evals.filter(positive)) {
        if (e.ev.exercise !== 'squat') continue;
        const r = runOne(cond, e.clip, e.ev, e.def, view(e.clip), v.study);
        if (!r) continue;
        n++;
        if (r.reps === r.label) ok++;
      }
      return `${ok}/${n}`;
    };
    console.log(
      `| ${v.name} | ${v.study ? `${lost} / ${gained}` : '—'} | ${phantoms(sConds)} | ${wConds.length ? wConds.map((c) => phantoms([c])).join(' · ') : '—'} | ${wConds.length ? wConds.map(exact).join(' · ') : '—'} |`
    );
  }
}

function main(argv: string[]): void {
  if (argv[0] === 'gates') return gates(argv.slice(1));
  if (argv[0] === 'sweep') return sweep(argv.slice(1));
  const dir = argv[0];
  if (!dir) throw new Error('usage: startStudy.ts <replay-fixtures dir>');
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
  const out: string[] = [];
  const say = (s = '') => {
    out.push(s);
    console.log(s);
  };
  const tConds = thresholdConditions(dir);
  const sConds = [tConds[0]!, ...degradedConditions(dir), ...g5Conditions()];
  const evals = clips.flatMap((clip) =>
    clip.labels.evaluate
      .filter((ev) => defs.get(ev.exercise)?.mode === 'rep')
      .map((ev) => ({ clip, ev, def: defs.get(ev.exercise)! }))
  );
  const run = (cond: Cond, e: (typeof evals)[number], s?: StartStudy) =>
    runOne(cond, e.clip, e.ev, e.def, views.get(e.clip.id) ?? null, s);
  /** Positive sets on setup of the standing family: the threshold data. */
  const positives = evals.filter(
    (e) =>
      standing.has(e.ev.exercise) &&
      e.ev.kind !== 'negative' &&
      isOnSetup(e.def, views.get(e.clip.id) ?? null)
  );
  say(
    `Bài họ standingUpright có bộ đếm v2: ${[...standing].sort().join(', ')} · hiệp dương đúng setup: ${positives.length} · điều kiện đặt ngưỡng: ${tConds.length} · điều kiện chọn: ${sConds.length}`
  );

  // 1. Baseline (no candidate) on the threshold conditions: D and LOSO base.
  const base = new Map<string, Run>();
  const key = (cond: string, clip: string, ex: string) =>
    `${cond}|${clip}|${ex}`;
  for (const cond of tConds) {
    for (const e of positives) {
      const r = run(cond, e);
      if (r) base.set(key(cond.name, r.clip, r.exercise), r);
    }
  }
  const heldOf = (keep: (r: Run) => boolean) =>
    [...base.values()].filter(keep).flatMap((r) => r.held);
  say('\n### Phân bố D trên chu kỳ được giữ rồi được đếm (ứng viên tắt)\n');
  say('| Đại lượng | Nhóm | n | min / p1 / p50 / p99 / max |');
  say('|---|---|---|---|');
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
  for (const [name, keep] of groups) {
    const h = heldOf(keep);
    say(
      `| A: thân nghiêng ở đỉnh (°) | ${name} | ${dist(
        h.map((c) => c.topLean),
        f1
      )} |`
    );
  }
  for (const [name, keep] of groups) {
    const h = heldOf(keep);
    say(
      `| B: vai cao hơn hông ÷ thân | ${name} | ${dist(
        h.map((c) => c.topRise),
        f2
      )} |`
    );
  }
  const all = heldOf(() => true);
  say(
    `\nC: chu kỳ được giữ rời từ "đứng yên ở nghỉ": ${all.filter((c) => c.fromStill).length}/${all.length}; chu kỳ **đầu chuỗi** rời từ đứng yên: ${all.filter((c) => c.chainLength <= 1 && c.fromStill).length}/${all.filter((c) => c.chainLength <= 1).length}. Chưa đo được đại lượng (NaN): A ${all.filter((c) => !Number.isFinite(c.topLean)).length}, B ${all.filter((c) => !Number.isFinite(c.topRise)).length}.`
  );

  // 2. Thresholds: every subject, and each leave-one-subject-out fold.
  const subjects = [
    ...new Set(positives.map((e) => subjectOf(e.clip.id))),
  ].sort();
  const thr = (c: Candidate, keep: (r: Run) => boolean): number => {
    const h = heldOf(keep);
    if (c === 'A')
      return leanThreshold(h.map((x) => x.topLean).filter(Number.isFinite));
    if (c === 'B')
      return riseThreshold(h.map((x) => x.topRise).filter(Number.isFinite));
    return Number.NaN;
  };
  const allThr: Record<Candidate, number> = {
    A: thr('A', () => true),
    B: thr('B', () => true),
    C: Number.NaN,
  };
  say(
    `\n**Ngưỡng trên mọi người tập:** A θ = ${allThr.A}° (1,3 × p99 = ${f1(1.3 * (quantile(all.map((c) => c.topLean).filter(Number.isFinite), 0.99) ?? Number.NaN))}°, làm tròn lên 5°) · B u = ${f2(allThr.B)} (0,7 × p1 = ${f2(0.7 * (quantile(all.map((c) => c.topRise).filter(Number.isFinite), 0.01) ?? Number.NaN))}, làm tròn xuống 0,05) · C không có ngưỡng.`
  );

  say('\nTheo người tập (mọi điều kiện đặt ngưỡng):\n');
  say('| Người tập | n | A: p50 / p99 / max (°) | B: min / p1 / p50 |');
  say('|---|---|---|---|');
  for (const subj of subjects) {
    const h = heldOf((r) => subjectOf(r.clip) === subj);
    const a = h.map((c) => c.topLean);
    const b = h.map((c) => c.topRise);
    const q = (xs: number[], p: number) => quantile(xs, p) ?? Number.NaN;
    say(
      `| ${subj} | ${h.length} | ${f1(q(a, 0.5))} / ${f1(q(a, 0.99))} / ${f1(q(a, 1))} | ${f2(q(b, 0))} / ${f2(q(b, 0.01))} / ${f2(q(b, 0.5))} |`
    );
  }
  if (argv.includes('--dist-only')) return;

  // 3. Leave-one-subject-out: lost exact runs on the held-out subject.
  say('\n### Bỏ một người (LOSO) — lượt đếm đúng bị mất trên người bỏ ra\n');
  say(
    '| Bỏ ra | Lượt (đúng khi tắt) | A: θ · mất · thêm | B: u · mất · thêm | C: mất · thêm |'
  );
  say('|---|---|---|---|---|');
  const lostTotal: Record<Candidate, number> = { A: 0, B: 0, C: 0 };
  const lostList: string[] = [];
  for (const subj of subjects) {
    const mine = positives.filter((e) => subjectOf(e.clip.id) === subj);
    const cells: string[] = [];
    let runs = 0;
    let exact = 0;
    for (const c of ['A', 'B', 'C'] as const) {
      const t =
        c === 'C' ? Number.NaN : thr(c, (r) => subjectOf(r.clip) !== subj);
      let lost = 0;
      let gained = 0;
      runs = 0;
      exact = 0;
      for (const cond of tConds) {
        for (const e of mine) {
          const b = base.get(key(cond.name, e.clip.id, e.ev.exercise));
          if (!b) continue;
          const r = run(cond, e, studyOptions(c, t));
          if (!r) continue;
          runs++;
          const was = b.reps === b.label;
          const now = r.reps === r.label;
          if (was) exact++;
          if (was && !now) {
            lost++;
            lostList.push(
              `${c} · ${subj} · ${cond.name} · ${e.clip.id} (${e.ev.exercise}) ${b.label}: ${b.reps} → ${r.reps}`
            );
          }
          if (!was && now) gained++;
        }
      }
      lostTotal[c] += lost;
      cells.push(
        c === 'C'
          ? `${lost} · ${gained}`
          : `${c === 'A' ? `${t}°` : f2(t)} · ${lost} · ${gained}`
      );
    }
    say(`| ${subj} | ${runs} (${exact}) | ${cells.join(' | ')} |`);
  }
  say(
    `\nTổng lượt mất: A ${lostTotal.A} · B ${lostTotal.B} · C ${lostTotal.C}.`
  );
  if (lostList.length) {
    say('\nLượt mất (tối đa 40 dòng đầu):\n');
    for (const l of lostList.slice(0, 40)) say(`- ${l}`);
    if (lostList.length > 40) say(`- … và ${lostList.length - 40} lượt nữa`);
  }

  // 4. Selection conditions: phantom reps on every negative, core counts.
  say('\n### Điều kiện chọn — rep ảo trên clip âm và lượt lõi đếm đúng\n');
  const variants: Array<{ name: string; study?: StartStudy; c?: Candidate }> = [
    { name: 'tắt' },
    ...CANDIDATES.map((c) => ({
      name:
        c === 'C'
          ? 'C'
          : `${c} (${c === 'A' ? `θ ${allThr.A}°` : `u ${f2(allThr.B)}`})`,
      study: studyOptions(c, allThr[c]),
      c,
    })),
  ];
  const groupOf = (cond: string) =>
    cond.startsWith('G5') ? 'G5 (6 ô cổng × 10 seed)' : cond;
  const groupNames = [
    'sạch',
    'dark',
    'blur',
    'lowres',
    'G5 (6 ô cổng × 10 seed)',
  ];
  const isCore = (r: Run) =>
    r.kind !== 'negative' &&
    r.onSetup &&
    (CORE_REP_EXERCISES as readonly string[]).includes(r.exercise);
  const table: string[] = [];
  const phantomChains: string[] = [];
  const baseSel = new Map<string, Run>();
  for (const v of variants) {
    const phantom = new Map<string, Map<string, number>>();
    const core = new Map<
      string,
      { exact: number; runs: number; wrong: string[] }
    >();
    for (const cond of sConds) {
      const g = groupOf(cond.name);
      const coreCond = !cond.name.startsWith('G5');
      for (const e of evals) {
        const neg = e.ev.kind === 'negative';
        if (!neg && !coreCond) continue;
        // A and B only act on the standing family: other exercises keep
        // the result of the run without a candidate.
        const same =
          v.c !== undefined && v.c !== 'C' && !standing.has(e.ev.exercise);
        const k = key(cond.name, e.clip.id, e.ev.exercise);
        const r = same ? baseSel.get(k)! : run(cond, e, v.study);
        if (!r) continue;
        if (!v.c) baseSel.set(k, r);
        if (neg) {
          if (r.reps > 0) {
            const m = phantom.get(g) ?? new Map<string, number>();
            const id = `${r.clip} (${r.exercise})`;
            m.set(id, Math.max(m.get(id) ?? 0, r.reps));
            phantom.set(g, m);
            if (!v.c) {
              phantomChains.push(
                `| ${cond.name} | ${r.clip} (${r.exercise}) | ${r.counted.map((c) => `${(c.startT / 1000).toFixed(2)} s: ${f1(c.topLean)}° · ${f2(c.topRise)} · ${c.fromStill ? 'yên' : 'không yên'}`).join('; ')} |`
              );
            }
          }
        } else if (isCore(r)) {
          const s = core.get(g) ?? { exact: 0, runs: 0, wrong: [] };
          s.runs++;
          if (r.reps === r.label) s.exact++;
          else
            s.wrong.push(
              `${r.clip.replace(/-side$/, '')} ${r.label}→${r.reps}`
            );
          core.set(g, s);
        }
      }
    }
    table.push(
      `| ${v.name} | ${groupNames
        .map((g) => {
          const m = phantom.get(g);
          return m ? [...m].map(([id, n]) => `${id} ${n}`).join('; ') : '0';
        })
        .join(' | ')} | ${groupNames
        .slice(0, 4)
        .map((g) => {
          const s = core.get(g);
          return s ? `${s.exact}/${s.runs}` : '—';
        })
        .join(' | ')} |`
    );
    const wrong = groupNames
      .slice(0, 4)
      .map((g) => `${g}: ${core.get(g)?.wrong.sort().join('; ') || 'không'}`);
    table.push(`| ↳ lõi sai | ${wrong.join(' · ')} | | | | | | | | |`);
  }
  say(
    `| Ứng viên | Rep ảo: sạch | dark | blur | lowres | G5 | Lõi đúng: sạch | dark | blur | lowres |`
  );
  say('|---|---|---|---|---|---|---|---|---|---|');
  for (const l of table) say(l);
  say(
    '\nChuỗi ảo khi ứng viên tắt (mỗi chu kỳ được đếm: lúc rời đỉnh, A, B, C):\n'
  );
  say('| Điều kiện | Clip | Chu kỳ |');
  say('|---|---|---|');
  for (const l of phantomChains) say(l);
}

/** Every dev gate with one candidate on (or `off`). */
function gates(argv: string[]): void {
  const [dir, cand, thrArg] = argv;
  if (!dir || !cand) {
    throw new Error('usage: startStudy.ts gates <dir> <off|A|B|C> [threshold]');
  }
  if (cand !== 'off') {
    const c = cand as Candidate;
    if (c !== 'C' && thrArg === undefined) throw new Error('threshold needed');
    setEngineDefaults({ startStudy: studyOptions(c, Number(thrArg)) });
  }
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = loadClips(path.join(ROOT, 'fixtures'), DETECTOR).filter(
    (c) => !c.synthetic && c.labels.split === 'dev'
  );
  console.log(`## Ứng viên ${cand}${thrArg ? ` (ngưỡng ${thrArg})` : ''}\n`);
  const g = gateReport(DETECTOR, clips, defs, views);
  console.log(g.markdown);
  const fixtures = path.join(ROOT, 'fixtures');
  const dev = (c: Clip) => c.labels.split === 'dev';
  console.log(
    g6Report(
      clips,
      (level) => loadClips(fixtures, g6Detector(level)).filter(dev),
      defs,
      views
    ).markdown
  );
  console.log(degradeResult(dir, defs, clips).markdown);
}

if (require.main === module) main(process.argv.slice(2));
