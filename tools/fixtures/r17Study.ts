/**
 * R17 engine study (dev only, ADR-0026): two counting losses.
 *
 *   bun tools/fixtures/r17Study.ts f2-floor  [--opts JSON] [--shard i/n]
 *   bun tools/fixtures/r17Study.ts f2-windows
 *   bun tools/fixtures/r17Study.ts f4-pause  [--opts JSON] [--shard i/n]
 *   bun tools/fixtures/r17Study.ts f4-slow   [--opts JSON] [--shard i/n]
 *   bun tools/fixtures/r17Study.ts f4-demo   [--opts JSON]
 *   bun tools/fixtures/r17Study.ts positives [--opts JSON] [--shard i/n]
 *   bun tools/fixtures/r17Study.ts phantom   [--opts JSON] [--shard i/n] [--exercise squat,pushup]
 *
 * F2 "lost set on a fast start": the start-posture noise floor measured on
 * movement switches the engine to timer mode. `f2-floor` is the P set of
 * ADR-0024 (rest before rep 1 × tempo, clean + σ 0.004 × 5); `f2-windows`
 * describes the 500 ms windows the floor is built from.
 *
 * F4 "first rep dropped by the set-opening rule": a pause after rep 1 longer
 * than the pair gap drops the held rep. `f4-pause` inserts a still pause of
 * 2–5 s before rep 2; `f4-slow` stretches time (speed ×0.7 / ×0.6 / ×0.5);
 * `f4-demo` runs the two knee demo fixtures.
 *
 * `positives` checks every dev positive rep run for over- and under-counts
 * under the gate conditions; `phantom` is the F3 check of ADR-0024 (every
 * dev negative clip × squat / push-up / lunge / sit-up × every condition).
 *
 * `--opts` is a JSON object of evaluation options (EvalEngineOptions). The
 * candidates of ADR-0026 (`{"noiseMoveShare": Q}`, `{"firstGap": G}`) ran
 * on the study commit 638155a, whose engine carried them as evaluation-only
 * options; the chosen one is now the engine's behaviour and the options are
 * gone (check out 638155a to run a candidate again). `f2-windows` reads the
 * floor's windows as main had them (on 638155a with no options).
 *
 * Every number comes from the committed dev fixtures (`mp-full`, its
 * frame-skip replays and the two knee demo fixtures); no holdout clip is
 * read.
 */
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef, PoseFrame } from '@gfe/core';
import {
  NoiseFloor,
  detrendedRange,
  quadraticRange,
} from '../../packages/core/src/noise';
import {
  isOnSetup,
  loadDefs,
  predictWithEngine,
  readJsonMaybeGz,
  readManifestViews,
  type Clip,
  type EvalEngineOptions,
} from './evalLib';
import { addNoise } from './simulate';
import { transformFrames, type Condition } from './gates';
import {
  loadDev,
  negatives,
  perturb,
  personOf,
  phantomConditions,
  phantomRun,
  PHANTOM_EXERCISES,
  seeds,
} from './r16Study';

const ROOT = path.resolve(__dirname, '../..');
const DEFS: Map<string, ExerciseDef> = loadDefs(
  path.join(ROOT, 'content/exercises')
);
const VIEWS = readManifestViews(
  path.join(ROOT, 'tools/fixtures/manifest.yaml')
);

type Run = { clip: Clip; exercise: string; reps: number; alt: number[] };

/** Squat and push-up runs of the core group (48, as in ADR-0024). */
export function coreRuns(clips: readonly Clip[]): Run[] {
  return positiveRuns(clips).filter(
    (r) => r.exercise === 'squat' || r.exercise === 'pushup'
  );
}

/** Every dev positive run of a rep exercise filmed in its own view. */
export function positiveRuns(clips: readonly Clip[]): Run[] {
  return clips.flatMap((c) =>
    c.labels.evaluate
      .filter((e) => {
        const def = DEFS.get(e.exercise);
        return (
          def !== undefined &&
          def.mode === 'rep' &&
          e.kind !== 'negative' &&
          typeof e.reps === 'number' &&
          e.reps > 0 &&
          isOnSetup(def, VIEWS.get(c.id) ?? null)
        );
      })
      .map((e) => ({
        clip: c,
        exercise: e.exercise,
        reps: e.reps as number,
        alt: e.repsAlt ?? [],
      }))
  );
}

const ok = (r: Run, n: number) => n === r.reps || r.alt.includes(n);

function predict(
  clip: Clip,
  frames: PoseFrame[],
  def: ExerciseDef,
  opts: EvalEngineOptions
) {
  return predictWithEngine({ ...clip, frames }, def, opts);
}

/** Cycles the engine sees on a clip (set gate decisions, in order). */
function cycles(
  clip: Clip,
  frames: PoseFrame[],
  def: ExerciseDef
): CycleTrace[] {
  const out: CycleTrace[] = [];
  predict(clip, frames, def, { onCycle: (c) => out.push(c) });
  return out;
}

/**
 * Inserts a still pause of `ms` at time `at`: the frame at or before `at`
 * is repeated at the clip's own frame interval, later frames move by `ms`.
 */
export function insertPause(
  frames: readonly PoseFrame[],
  at: number,
  ms: number
): PoseFrame[] {
  const i = frames.findIndex((f) => f.t > at);
  if (i <= 0 || ms <= 0) return [...frames];
  const still = frames[i - 1]!;
  const step = Math.max(1, (frames.at(-1)!.t - frames[0]!.t) / frames.length);
  const out = frames.slice(0, i);
  for (let t = still.t + step; t < still.t + ms; t += step) {
    out.push({ ...still, t });
  }
  for (const f of frames.slice(i)) out.push({ ...f, t: f.t + ms });
  return out;
}

/** Shard of a list (`--shard i/n`, i from 0). */
function shard<T>(xs: readonly T[], argv: string[]): T[] {
  const j = argv.indexOf('--shard');
  if (j < 0) return [...xs];
  const [i, n] = argv[j + 1]!.split('/').map(Number) as [number, number];
  return xs.filter((_, k) => k % n === i);
}

function parseOpts(argv: string[]): EvalEngineOptions {
  const j = argv.indexOf('--opts');
  return j < 0 ? {} : (JSON.parse(argv[j + 1]!) as EvalEngineOptions);
}

const NOISE_SEEDS = seeds(30);

// ------------------------------------------------------------------ F2

/** P set of ADR-0024 with the given options. */
function f2Floor(opts: EvalEngineOptions, argv: string[]): void {
  let exact = 0;
  let total = 0;
  let timer = 0;
  const lost: string[] = [];
  for (const run of shard(coreRuns(loadDev()), argv)) {
    const def = DEFS.get(run.exercise)!;
    for (const tempo of [1, 0.9, 0.8]) {
      const base = perturb(run.clip.frames, { name: '', tempo });
      // Rep 1 start from the engine of main on the unperturbed lead.
      const first = cycles(run.clip, base, def)[0]?.startT ?? base[0]!.t;
      for (const lead of [Infinity, 1500, 1000, 700]) {
        const fr = base.filter((f) => f.t >= first - lead);
        for (const sd of [0, ...seeds(5)]) {
          const x = sd === 0 ? fr : addNoise(fr, { sigma: 0.004 }, sd);
          const p = predict(run.clip, x, def, opts);
          total++;
          if (p.timerModeAt !== undefined) timer++;
          if (p.reps === run.reps) exact++;
          else if (p.reps === 0) {
            lost.push(
              `${run.clip.id} (${personOf(run.clip.id)}) ×${tempo} lead ${lead} seed ${sd}`
            );
          }
        }
      }
    }
  }
  console.log(
    JSON.stringify({ cmd: 'f2-floor', exact, total, timer, lost: lost.length })
  );
  for (const l of lost) console.log(`  lost set: ${l}`);
}

type Win = {
  /** Range of the window in the floor's unit (÷ level for `scale: rest`). */
  size: number;
  /** The floor is of a `scale: rest` signal. */
  relative: boolean;
  /** Quadratic residual range ÷ linear residual range. */
  share: number;
};

/**
 * Windows the noise floor takes, read through its own `add` (diagnosis
 * only: the class is patched for the duration of `fn`).
 */
function withWindows(fn: () => void): Win[] {
  const out: Win[] = [];
  const proto = NoiseFloor.prototype as unknown as {
    add: (t: number, v: number) => void;
  };
  const orig = proto.add;
  proto.add = function (this: unknown, t: number, v: number) {
    const self = this as {
      ranges: number[];
      run: Array<{ t: number; v: number }>;
      relative: boolean;
      level: number;
    };
    const before = self.ranges.length;
    const last = self.ranges.at(-1);
    orig.call(this, t, v);
    const grew =
      self.ranges.length > before ||
      (self.ranges.length === before && self.ranges.at(-1) !== last);
    if (!grew) return;
    const run = [...self.run];
    const lin = detrendedRange(run);
    const level = self.level;
    const size = self.relative ? lin / level : lin;
    out.push({
      size,
      relative: self.relative,
      share: lin > 0 ? quadraticRange(run) / lin : 1,
    });
  };
  try {
    fn();
  } finally {
    proto.add = orig;
  }
  return out;
}

function f2Windows(): void {
  const runs = coreRuns(loadDev());
  // (a) windows of the runs whose set is lost on the P set.
  const lostWins: Win[] = [];
  const normalBig: Win[] = [];
  let normalAll = 0;
  for (const run of runs) {
    const def = DEFS.get(run.exercise)!;
    const sigs = Object.values(def.counter!.signals).flat();
    const minOf = (rel: boolean) =>
      Math.min(
        ...sigs
          .filter((g) => (g!.scale === 'rest') === rel)
          .map((g) => g!.minAmplitude)
      );
    for (const tempo of [1, 0.9, 0.8]) {
      const base = perturb(run.clip.frames, { name: '', tempo });
      const first = cycles(run.clip, base, def)[0]?.startT ?? base[0]!.t;
      for (const lead of [Infinity, 1500, 1000, 700]) {
        const fr = base.filter((f) => f.t >= first - lead);
        for (const sd of [0, ...seeds(5)]) {
          const x = sd === 0 ? fr : addNoise(fr, { sigma: 0.004 }, sd);
          let reps = 0;
          const w = withWindows(() => {
            reps = predict(run.clip, x, def, {}).reps;
          });
          if (reps === 0) lostWins.push(...w);
          else {
            normalAll += w.length;
            normalBig.push(...w.filter((q) => q.size >= minOf(q.relative)));
          }
        }
      }
    }
  }
  const q = (xs: number[], p: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length
      ? s[Math.min(s.length - 1, Math.floor(p * s.length))]!
      : NaN;
  };
  const describe = (name: string, ws: Win[]) =>
    console.log(
      `${name}: ${ws.length} windows; share p50 ${q(
        ws.map((w) => w.share),
        0.5
      ).toFixed(3)} p90 ${q(
        ws.map((w) => w.share),
        0.9
      ).toFixed(3)} max ${q(
        ws.map((w) => w.share),
        1
      ).toFixed(3)}; size p50 ${q(
        ws.map((w) => w.size),
        0.5
      ).toFixed(4)}`
    );
  describe('lost-set runs (all windows)', lostWins);
  console.log(`runs counted: ${normalAll} windows in all`);
  describe('runs counted, windows ≥ content minimum', normalBig);
}

// ------------------------------------------------------------------ F4

function f4Pause(opts: EvalEngineOptions, argv: string[]): void {
  const pauses = [0, 2000, 3000, 4000, 5000];
  const tally = new Map<
    number,
    { exact: number; total: number; minus1: number; more: number }
  >();
  for (const p of pauses)
    tally.set(p, { exact: 0, total: 0, minus1: 0, more: 0 });
  const losses = new Map<string, number>();
  for (const run of shard(positiveRuns(loadDev()), argv)) {
    const def = DEFS.get(run.exercise)!;
    const cs = cycles(run.clip, run.clip.frames, def);
    if (cs.length < 2) continue;
    // Rep 2 leaves rest here: the person pauses at rest before it.
    const at = cs[1]!.startT;
    for (const ms of pauses) {
      const fr = insertPause(run.clip.frames, at, ms);
      for (const sd of [0, ...NOISE_SEEDS]) {
        const x = sd === 0 ? fr : addNoise(fr, { sigma: 0.004 }, sd);
        const n = predict(run.clip, x, def, opts).reps;
        const t = tally.get(ms)!;
        t.total++;
        if (ok(run, n)) t.exact++;
        else if (n === run.reps - 1) t.minus1++;
        else if (n > run.reps) t.more++;
        if (!ok(run, n) && n < run.reps) {
          const k = `${run.clip.id}:${run.exercise} pause ${ms}`;
          losses.set(k, (losses.get(k) ?? 0) + 1);
        }
      }
    }
  }
  console.log(
    JSON.stringify({ cmd: 'f4-pause', tally: Object.fromEntries(tally) })
  );
  for (const [k, v] of losses) console.log(`  under: ${k} ×${v}`);
}

function f4Slow(opts: EvalEngineOptions, argv: string[]): void {
  const speeds = [1, 0.7, 0.6, 0.5];
  const tally = new Map<
    number,
    { exact: number; total: number; minus1: number; more: number }
  >();
  for (const s of speeds)
    tally.set(s, { exact: 0, total: 0, minus1: 0, more: 0 });
  const misses = new Map<string, number>();
  for (const run of shard(positiveRuns(loadDev()), argv)) {
    const def = DEFS.get(run.exercise)!;
    for (const sp of speeds) {
      const fr = perturb(run.clip.frames, { name: '', tempo: 1 / sp });
      for (const sd of [0, ...NOISE_SEEDS]) {
        const x = sd === 0 ? fr : addNoise(fr, { sigma: 0.004 }, sd);
        const n = predict(run.clip, x, def, opts).reps;
        const t = tally.get(sp)!;
        t.total++;
        if (ok(run, n)) t.exact++;
        else if (n === run.reps - 1) t.minus1++;
        else if (n > run.reps) t.more++;
        if (!ok(run, n)) {
          const k = `${run.clip.id}:${run.exercise} ×${sp} ${run.reps}→${n}`;
          misses.set(k, (misses.get(k) ?? 0) + 1);
        }
      }
    }
  }
  console.log(
    JSON.stringify({ cmd: 'f4-slow', tally: Object.fromEntries(tally) })
  );
  for (const [k, v] of misses) console.log(`  miss: ${k} ×${v}`);
}

const DEMOS = [
  ['single-leg-squat', 'single-leg-squat-dvids-548723', 4],
  ['step-down', 'step-down-dvids-551038', 3],
] as const;

function f4Demo(opts: EvalEngineOptions): void {
  for (const [ex, id, label] of DEMOS) {
    const doc = readJsonMaybeGz(
      path.join(ROOT, 'fixtures', ex, `${id}.landmarks.json`)
    ) as { frames: PoseFrame[] };
    const clip = {
      id,
      synthetic: false,
      frames: doc.frames,
      labels: { id, evaluate: [], method: '', labeledBy: '', reviewed: true },
    } as Clip;
    const def = DEFS.get(ex)!;
    const p = predictWithEngine(clip, def, opts);
    console.log(`${id} (${ex}): label ${label}, engine ${p.reps}`);
  }
}

// ------------------------------------------------ positives and phantom

/** Gate conditions of ADR-0024 F3, applied to positive runs. */
function conditions() {
  const g6 = new Map<string, Map<string, Clip>>();
  for (const lvl of ['15', '10', '7.5']) {
    g6.set(lvl, new Map(loadDev(`mp-full-g6-${lvl}`).map((c) => [c.id, c])));
  }
  const cells: Array<[string, { cameraFps: number; busyMs: number }]> = [
    ['15 (30/59)', { cameraFps: 30, busyMs: 59 }],
    ['15 (15/59)', { cameraFps: 15, busyMs: 59 }],
    ['10 (30/78)', { cameraFps: 30, busyMs: 78 }],
  ];
  return [
    { name: 'clean', seeds: [1], frames: (c: Clip) => c.frames },
    ...[0.002, 0.004, 0.006].map((sigma) => ({
      name: `σ ${sigma}`,
      seeds: NOISE_SEEDS,
      frames: (c: Clip, s: number) => addNoise(c.frames, { sigma }, s),
    })),
    ...['15', '10', '7.5'].map((lvl) => ({
      name: `g6 ${lvl}`,
      seeds: [1],
      frames: (c: Clip) => g6.get(lvl)!.get(c.id)?.frames ?? null,
    })),
    ...cells.flatMap(([n, cell]) =>
      [0.002, 0.004].map((sigma) => ({
        name: `G5 ${n} σ ${sigma}`,
        seeds: NOISE_SEEDS,
        frames: (c: Clip, s: number) =>
          transformFrames(c.frames, { cell, noise: { sigma } } as Condition, s),
      }))
    ),
  ] as Array<{
    name: string;
    seeds: number[];
    frames: (c: Clip, s: number) => PoseFrame[] | null;
  }>;
}

/**
 * Per run and condition: reps of the options against reps of the engine
 * as it is (`base`). Prints exact counts and every run that differs.
 */
function positives(opts: EvalEngineOptions, argv: string[]): void {
  let total = 0;
  let exactBase = 0;
  let exactOpts = 0;
  let over = 0;
  let overBase = 0;
  let better = 0;
  let worse = 0;
  const diffs: string[] = [];
  const conds = conditions();
  for (const run of shard(positiveRuns(loadDev()), argv)) {
    const def = DEFS.get(run.exercise)!;
    for (const cond of conds) {
      for (const sd of cond.seeds) {
        const fr = cond.frames(run.clip, sd);
        if (!fr) continue;
        const a = predict(run.clip, fr, def, {}).reps;
        const b = predict(run.clip, fr, def, opts).reps;
        total++;
        if (ok(run, a)) exactBase++;
        if (ok(run, b)) exactOpts++;
        if (a > run.reps) overBase++;
        if (b > run.reps) over++;
        const ea = Math.abs(a - run.reps);
        const eb = Math.abs(b - run.reps);
        if (eb < ea) better++;
        if (eb > ea) worse++;
        if (a !== b) {
          diffs.push(
            `${cond.name} seed ${sd} ${run.clip.id}:${run.exercise} label ${run.reps}: ${a} → ${b}`
          );
        }
      }
    }
  }
  console.log(
    JSON.stringify({
      cmd: 'positives',
      total,
      exactBase,
      exactOpts,
      overBase,
      over,
      better,
      worse,
    })
  );
  for (const d of diffs) console.log(`  diff: ${d}`);
}

function phantom(opts: EvalEngineOptions, argv: string[]): void {
  let runs = 0;
  let reps = 0;
  const bad: string[] = [];
  const negs = shard(negatives(loadDev()), argv);
  // `--exercise a,b` runs only those of PHANTOM_EXERCISES (R19).
  const j = argv.indexOf('--exercise');
  const only = j < 0 ? null : (argv[j + 1] ?? '').split(',');
  for (const cond of phantomConditions()) {
    for (const ex of PHANTOM_EXERCISES) {
      if (only && !only.includes(ex)) continue;
      const def = DEFS.get(ex)!;
      for (const c of negs) {
        for (const sd of cond.seeds) {
          const fr = cond.frames(c, sd);
          if (!fr) continue;
          const r = phantomRun(fr, def, opts);
          runs++;
          reps += r.reps;
          if (r.reps)
            bad.push(`${cond.name} seed ${sd} ${c.id}:${ex} ${r.reps}`);
        }
      }
    }
  }
  console.log(JSON.stringify({ cmd: 'phantom', runs, reps }));
  for (const b of bad) console.log(`  phantom: ${b}`);
}

function main(argv: string[]): void {
  const opts = parseOpts(argv);
  const cmd = argv[0];
  if (cmd === 'f2-floor') f2Floor(opts, argv);
  else if (cmd === 'f2-windows') f2Windows();
  else if (cmd === 'f4-pause') f4Pause(opts, argv);
  else if (cmd === 'f4-slow') f4Slow(opts, argv);
  else if (cmd === 'f4-demo') f4Demo(opts);
  else if (cmd === 'positives') positives(opts, argv);
  else if (cmd === 'phantom') phantom(opts, argv);
  else {
    console.log(
      'usage: r17Study.ts f2-floor|f2-windows|f4-pause|f4-slow|f4-demo|positives|phantom [--opts JSON] [--shard i/n]'
    );
  }
}

if (require.main === module) main(process.argv.slice(2));
