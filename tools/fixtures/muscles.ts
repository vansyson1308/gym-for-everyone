/**
 * `yarn tsx tools/fixtures/muscles.ts [--deg <dir>] [--check]` (R20, MV-2):
 * the muscle activation model on the committed dev clips, through the real
 * engine. Dev split only; holdout clips are skipped by their label.
 *
 * Frames are the app detector's (`mp-full`). `--deg <dir>` adds the dark,
 * blur and lowres replays the device workflow writes (MV-2d). `--check`
 * exits 1 when a threshold of docs/qc/QC-R20.md section 5 is missed.
 */
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  ExerciseEngine,
  MuscleTracker,
  sourceSupport,
  type EngineEvent,
  type EngineSnapshot,
  type ExerciseDef,
  type ExerciseMuscles,
  type MuscleValues,
  type PoseFrame,
  type RepRecord,
} from '@gfe/core';
import {
  APP_DETECTOR,
  loadClips,
  loadDefs,
  readJsonMaybeGz,
  applyWindow,
  type Clip,
} from './evalLib';
import { findDegraded } from './degrade';
import { loadMuscles, MUSCLE_CORE } from '../content/validateContent';

const ROOT = path.resolve(__dirname, '../..');
/** Two frames this far apart or closer are "neighbours at 30 fps", ms. */
export const NEIGHBOUR_MS = 40;

export type Trace = {
  t: number[];
  /** Value of the exercise's top muscle (= the drive). */
  top: number[];
  values: MuscleValues[];
  progress: number[];
  holding: boolean[];
  reps: RepRecord[];
  /** Time spent in MuscleTracker.update + values, ms. */
  costMs: number;
};

/** One clip through the engine and the tracker, armed from frame one. */
export function traceMuscles(
  def: ExerciseDef,
  muscles: ExerciseMuscles,
  frames: ReadonlyArray<PoseFrame | { t: number; missing: true }>
): Trace {
  const first = frames.find((f): f is PoseFrame => !('missing' in f));
  const source = first?.src ?? 'mediapipe';
  const d = sourceSupport(def, source).def ?? def;
  const engine = new ExerciseEngine(d, { source, armed: true });
  const tracker = new MuscleTracker(d, muscles);
  const out: Trace = {
    t: [],
    top: [],
    values: [],
    progress: [],
    holding: [],
    reps: [],
    costMs: 0,
  };
  for (const f of frames) {
    const events: EngineEvent[] =
      'missing' in f ? engine.process(null, f.t) : engine.process(f);
    for (const e of events) if (e.type === 'REP_DONE') out.reps.push(e.rep);
    const snap: EngineSnapshot = engine.snapshot();
    const t0 = performance.now();
    const drive = tracker.update(snap, {
      events,
      landmarks: 'missing' in f ? null : f.lm,
      aspect: 'missing' in f ? 1 : f.width / f.height,
    });
    const values = tracker.values();
    out.costMs += performance.now() - t0;
    out.t.push(f.t);
    out.top.push(drive);
    out.values.push(values);
    out.progress.push(tracker.progress ?? NaN);
    out.holding.push(snap.hold.holding);
  }
  return out;
}

export type RepCheck = {
  clip: string;
  rep: number;
  peak: number;
  peakT: number;
  from: number;
  to: number;
  /** Peak inside [start of bottom, middle of lifting]. */
  peakOk: boolean;
  /** Highest value at a `top` frame of the rep, share of the peak. */
  topShare: number;
  topOk: boolean;
};

/** Progress under which the session calls the position `top`. */
const TOP_PROGRESS = 0.2;

export function checkReps(clip: string, tr: Trace): RepCheck[] {
  return tr.reps.map((rep, k) => {
    let peak = -1;
    let peakT = 0;
    let deepest = -Infinity;
    let deepT = rep.startT;
    let topMax = 0;
    for (let i = 0; i < tr.t.length; i++) {
      const t = tr.t[i]!;
      if (t < rep.startT || t > rep.endT) continue;
      if (tr.top[i]! > peak) {
        peak = tr.top[i]!;
        peakT = t;
      }
      const p = tr.progress[i]!;
      if (p > deepest) {
        deepest = p;
        deepT = t;
      }
      if (p < TOP_PROGRESS) topMax = Math.max(topMax, tr.top[i]!);
    }
    let from: number;
    let to: number;
    if (rep.tempo) {
      from = rep.startT + rep.tempo.downMs;
      to = from + rep.tempo.bottomMs + rep.tempo.upMs / 2;
    } else {
      // Two phases: second half of the lowering to first half of the lift.
      from = (rep.startT + deepT) / 2;
      to = (deepT + rep.endT) / 2;
    }
    const share = peak > 0 ? topMax / peak : 1;
    return {
      clip,
      rep: k + 1,
      peak,
      peakT,
      from,
      to,
      peakOk: peak > 0 && peakT >= from && peakT <= to,
      topShare: share,
      topOk: share <= 0.3,
    };
  });
}

/** |change| of every drawn value between neighbouring frames. */
export function steps(tr: Trace): number[] {
  const out: number[] = [];
  for (let i = 1; i < tr.t.length; i++) {
    if (tr.t[i]! - tr.t[i - 1]! > NEIGHBOUR_MS) continue;
    for (const g of Object.keys(tr.values[i]!))
      out.push(Math.abs(tr.values[i]![g]! - tr.values[i - 1]![g]!));
  }
  return out;
}

export const quantile = (xs: readonly number[], q: number): number => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]!;
};

/** Time after the last plank frame until the top value is under `under`. */
export function fadeAfterHold(
  def: ExerciseDef,
  muscles: ExerciseMuscles,
  hold: readonly PoseFrame[],
  after: readonly PoseFrame[] | null
): number {
  const end = hold[hold.length - 1]!.t;
  const tail: Array<PoseFrame | { t: number; missing: true }> = after
    ? after.map((f) => ({ ...f, t: f.t - after[0]!.t + end + 33 }))
    : Array.from({ length: 60 }, (_, i) => ({
        t: end + 33 * (i + 1),
        missing: true as const,
      }));
  const tr = traceMuscles(def, muscles, [...hold, ...tail]);
  for (let i = 0; i < tr.t.length; i++)
    if (tr.t[i]! > end && tr.top[i]! < 0.2) return tr.t[i]! - end;
  return Infinity;
}

const same = (a: Trace, b: Trace) =>
  JSON.stringify([a.t, a.values]) === JSON.stringify([b.t, b.values]);

type Row = {
  id: string;
  what: string;
  value: string;
  limit: string;
  ok: boolean;
};

function main(): void {
  const args = process.argv.slice(2);
  const degDir = args.includes('--deg')
    ? args[args.indexOf('--deg') + 1]
    : null;
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const table = loadMuscles().exercises;
  const clips = loadClips(path.join(ROOT, 'fixtures'), APP_DETECTOR).filter(
    (c) => c.labels.split === 'dev' && !c.synthetic
  );
  const rows: Row[] = [];
  const pct = (a: number, b: number) =>
    `${a}/${b} (${b ? ((100 * a) / b).toFixed(1) : '—'} %)`;

  const pos: Array<{ clip: Clip; ex: string; tr: Trace }> = [];
  const neg: Array<{ clip: Clip; ex: string; tr: Trace }> = [];
  let inRange = 0;
  let total = 0;
  let repeat = 0;
  for (const clip of clips) {
    for (const ev of clip.labels.evaluate) {
      const negative = ev.kind === 'negative';
      if (
        !negative &&
        !(MUSCLE_CORE as readonly string[]).includes(ev.exercise)
      )
        continue;
      const def = defs.get(ev.exercise)!;
      const run = () => traceMuscles(def, table[ev.exercise]!, clip.frames);
      const tr = run();
      if (same(tr, run()) && same(tr, run())) repeat++;
      for (const v of tr.values)
        for (const x of Object.values(v)) {
          total++;
          if (x >= 0 && x <= 1) inRange++;
        }
      (negative ? neg : pos).push({ clip, ex: ev.exercise, tr });
    }
  }
  const runs = pos.length + neg.length;
  rows.push({
    id: 'MV-2a',
    what: 'giá trị trong [0, 1]; 3 lần chạy giống hệt',
    value: `${pct(inRange, total)}; ${pct(repeat, runs)} lượt chạy`,
    limit: '100 %',
    ok: inRange === total && repeat === runs,
  });
  const reps = pos.flatMap((p) =>
    checkReps(p.clip.id, p.tr).map((r) => ({ ...r, ex: p.ex }))
  );
  const share = (xs: readonly boolean[]) => xs.filter(Boolean).length;
  const line = (rs: typeof reps, key: 'peakOk' | 'topOk') =>
    pct(share(rs.map((r) => r[key])), rs.length);
  const byEx = (key: 'peakOk' | 'topOk') =>
    [...new Set(reps.map((r) => r.ex))]
      .map(
        (ex) =>
          `${ex} ${line(
            reps.filter((r) => r.ex === ex),
            key
          )}`
      )
      .join('; ');
  for (const [id, key, what] of [
    ['MV-2b', 'peakOk', 'đỉnh từ đầu `bottom` tới giữa `lifting`'],
    ['MV-2c', 'topOk', 'mọi khung pha `top` ≤ 30 % đỉnh của rep'],
  ] as const) {
    const ok = share(reps.map((r) => r[key]));
    rows.push({
      id,
      what,
      value: `${pct(ok, reps.length)} rep. ${byEx(key)}`,
      limit: '≥ 95 %',
      ok: ok >= 0.95 * reps.length,
    });
  }
  const clean = [...pos, ...neg].flatMap((p) => steps(p.tr));
  rows.push({
    id: 'MV-2d',
    what: 'thay đổi giữa hai khung liền nhau, bản gốc',
    value: `p99 ${quantile(clean, 0.99).toFixed(3)} (${clean.length} bước)`,
    limit: 'p99 ≤ 0,10',
    ok: quantile(clean, 0.99) <= 0.1,
  });
  if (degDir) {
    const byId = new Map(clips.map((c) => [c.id, c]));
    for (const [profile, files] of [...findDegraded(degDir)].sort()) {
      const st: number[] = [];
      let n = 0;
      for (const [id, file] of files) {
        const clip = byId.get(id);
        if (!clip) continue;
        const doc = readJsonMaybeGz(file) as { frames: PoseFrame[] };
        const frames = applyWindow(doc.frames, clip.labels.window);
        for (const ev of clip.labels.evaluate) {
          const m = table[ev.exercise];
          const def = defs.get(ev.exercise);
          if (!m || !def || frames.length === 0) continue;
          st.push(...steps(traceMuscles(def, m, frames)));
          n++;
        }
      }
      rows.push({
        id: 'MV-2d',
        what: `như trên, bản \`${profile}\` (${n} lượt chạy)`,
        value: `p99 ${quantile(st, 0.99).toFixed(3)} (${st.length} bước)`,
        limit: 'p99 ≤ 0,10',
        ok: st.length > 0 && quantile(st, 0.99) <= 0.1,
      });
    }
  }
  const negFrames = neg.flatMap((n) => n.tr.top);
  const lit = negFrames.filter((x) => x > 0.5).length;
  const perClip = new Map<string, number>();
  for (const n of neg) {
    const k = n.tr.top.filter((x) => x > 0.5).length;
    if (k) perClip.set(`${n.clip.id}/${n.ex}`, k);
  }
  rows.push({
    id: 'MV-2e',
    what: `khung có cơ > 0,5 trên clip âm (${new Set(neg.map((n) => n.clip.id)).size} clip, ${neg.length} lượt chạy clip × bài)`,
    value: `${pct(lit, negFrames.length)}. ${[...perClip].map(([a, b]) => `${a}: ${b}`).join('; ')}`,
    limit: '≤ 2 %',
    ok: lit <= 0.02 * negFrames.length,
  });
  const planks = pos.filter((p) => p.ex === 'plank');
  // The labelled hold is the end of each clip (see the labels' `method`).
  const holdOf = (p: (typeof planks)[number]) => {
    const ms = p.clip.labels.evaluate[0]!.holdMs!;
    const end = p.tr.t[p.tr.t.length - 1]!;
    return p.tr.top.filter((_, i) => p.tr.t[i]! >= end - ms);
  };
  const held = planks.flatMap(holdOf);
  const strong = held.filter((x) => x >= 0.6).length;
  rows.push({
    id: 'MV-2f',
    what: 'plank: cơ cao nhất ≥ 0,6 trong đoạn giữ',
    value: `${pct(strong, held.length)}. ${planks.map((p) => `${p.clip.id} ${pct(holdOf(p).filter((x) => x >= 0.6).length, holdOf(p).length)}`).join('; ')}`,
    limit: '≥ 90 %',
    ok: strong >= 0.9 * held.length,
  });
  const standing = clips
    // Squat sets start standing (their labels' window), so not in a plank.
    .filter((c) =>
      c.labels.evaluate.some(
        (e) => e.exercise === 'squat' && e.kind !== 'negative'
      )
    )
    .map((c) => c.frames.slice(0, 60))
    .filter((f) => f.length === 60);
  const def = defs.get('plank')!;
  const fades = planks.flatMap((p) =>
    [null, ...standing].map((after) =>
      fadeAfterHold(def, table.plank!, p.clip.frames, after)
    )
  );
  rows.push({
    id: 'MV-2f',
    what: 'plank: sau khi hết giữ, xuống < 0,2 (nối khung đứng hoặc khung không có người)',
    value: `chậm nhất ${Math.max(...fades).toFixed(0)} ms trong ${fades.length} lần nối`,
    limit: '≤ 1000 ms',
    ok: Math.max(...fades) <= 1000,
  });
  const frames = [...pos, ...neg].reduce((s, p) => s + p.tr.t.length, 0);
  const cost = [...pos, ...neg].reduce((s, p) => s + p.tr.costMs, 0) / frames;
  rows.push({
    id: 'MV-2g',
    what: 'chi phí mỗi khung trên Node',
    value: `${cost.toFixed(4)} ms (${frames} khung)`,
    limit: '≤ 0,05 ms',
    ok: cost <= 0.05,
  });

  console.log('### MV-2 — mức hoạt động theo nhịp, clip dev `mp-full`\n');
  console.log('| # | Đo gì | Kết quả | Ngưỡng | Đạt |');
  console.log('|---|---|---|---|---|');
  for (const r of rows)
    console.log(
      `| ${r.id} | ${r.what} | ${r.value} | ${r.limit} | ${r.ok ? 'có' : '**KHÔNG**'} |`
    );
  if (args.includes('--reps')) {
    for (const r of reps.filter((x) => !x.peakOk || !x.topOk))
      console.log(
        `${r.clip} #${r.rep}: peak ${r.peak.toFixed(2)} at ${r.peakT}, window ${r.from.toFixed(0)}–${r.to.toFixed(0)}, top ${(100 * r.topShare).toFixed(0)} %`
      );
  }
  if (args.includes('--check') && rows.some((r) => !r.ok)) process.exit(1);
}

if (require.main === module) main();
