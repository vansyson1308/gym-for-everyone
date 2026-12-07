/**
 * Dev gates G1-G5 of ADR-0006 round 3 (QC-R08 "Bổ sung" mục 6): run the
 * labelled dev clips through the core under the simulated phone pipeline,
 * once per seed, and score the core group (squat + push-up on setup, plank).
 * Pure functions; the CLI is tools/fixtures/eval.ts (`--gates`).
 */
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import { evaluateAll, faultGate, type Clip, type ClipResult } from './evalLib';
import {
  addNoise,
  applyProfile,
  DEFAULT_JITTER,
  DEFAULT_SEEDS,
  downsample,
  FPS_GRID,
  p10,
  simulatePipeline,
  subjectOf,
  type NoiseSpec,
  type PipelineCell,
  type Profile,
} from './simulate';

/** "Đóng M1" core group: rep exercises counted in the 48 runs. */
export const CORE_REP_EXERCISES = ['squat', 'pushup'] as const;
export const CORE_HOLD_EXERCISES = ['plank'] as const;

export type Condition = {
  /** Pipeline cell; undefined = every frame at the clip's own rate. */
  cell?: PipelineCell;
  /** QC-R08's plain downsampling to this rate (comparison only). */
  downsampleFps?: number;
  noise?: NoiseSpec;
  profile?: Profile;
  jitter?: number;
};

/** Frames the core sees for one clip under a condition and seed. */
export function transformFrames(
  frames: readonly PoseFrame[],
  cond: Condition,
  seed: number
): PoseFrame[] {
  let out: PoseFrame[] = [...frames];
  if (cond.cell) {
    out = simulatePipeline(out, cond.cell, seed, cond.jitter ?? DEFAULT_JITTER);
  }
  if (cond.downsampleFps) {
    out = downsample(
      out,
      cond.downsampleFps,
      seed,
      cond.jitter ?? DEFAULT_JITTER
    );
  }
  if (cond.profile) out = applyProfile(out, cond.profile);
  if (cond.noise) out = addNoise(out, cond.noise, seed);
  return out;
}

export function runCondition(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  cond: Condition,
  seed: number
): ClipResult[] {
  const moved = clips.map((c) => ({
    ...c,
    frames: transformFrames(c.frames, cond, seed),
  }));
  return evaluateAll(moved, defs, views);
}

const isCoreRep = (r: ClipResult) =>
  r.onSetup === true &&
  r.mode === 'rep' &&
  r.kind !== 'negative' &&
  (CORE_REP_EXERCISES as readonly string[]).includes(r.exercise);

/** Scores of one run (one seed of one condition). */
export type RunScore = {
  coreExact: number;
  coreRuns: number;
  coreLabelReps: number;
  coreAbsError: number;
  /** Reps counted on negative clips, every exercise (on or off setup). */
  phantomReps: number;
  phantomByClip: Record<string, number>;
  /** Largest |hold error| of the core hold exercise, ms (null: no clip). */
  maxHoldErrorMs: number | null;
  /** Rep exercises on setup whose total error exceeds 5% of label reps. */
  exercisesOver5pct: string[];
  pushupTruePos: number;
  pushupFalsePos: number;
  /** Core rep runs counted wrong: clip id → [label, predicted]. */
  coreMisses: Record<string, [number, number]>;
};

export function scoreRun(results: readonly ClipResult[]): RunScore {
  const real = results.filter((r) => !r.synthetic);
  const core = real.filter(isCoreRep);
  const neg = real.filter((r) => r.kind === 'negative' && r.mode === 'rep');
  const holds = real.filter(
    (r) =>
      r.mode === 'hold' &&
      r.onSetup === true &&
      (CORE_HOLD_EXERCISES as readonly string[]).includes(r.exercise)
  );
  const phantomByClip: Record<string, number> = {};
  for (const r of neg) {
    if (r.predReps) {
      const k = `${r.clipId}:${r.exercise}`;
      phantomByClip[k] = (phantomByClip[k] ?? 0) + r.predReps;
    }
  }
  const byEx = new Map<string, { label: number; err: number }>();
  for (const r of real.filter(
    (x) => x.onSetup === true && x.mode === 'rep' && x.kind !== 'negative'
  )) {
    const e = byEx.get(r.exercise) ?? { label: 0, err: 0 };
    e.label += r.labelReps ?? 0;
    e.err += Math.abs(r.predReps - (r.labelReps ?? 0));
    byEx.set(r.exercise, e);
  }
  const push = faultGate(
    real.filter((r) => r.exercise === 'pushup' && r.onSetup === true)
  );
  const coreMisses: Record<string, [number, number]> = {};
  for (const r of core) {
    if (r.predReps !== r.labelReps) {
      coreMisses[r.clipId] = [r.labelReps ?? 0, r.predReps];
    }
  }
  const holdErrs = holds.map((r) =>
    Math.abs((r.predHoldMs ?? 0) - (r.labelHoldMs ?? 0))
  );
  return {
    coreExact: core.filter((r) => r.predReps === r.labelReps).length,
    coreRuns: core.length,
    coreLabelReps: core.reduce((s, r) => s + (r.labelReps ?? 0), 0),
    coreAbsError: core.reduce(
      (s, r) => s + Math.abs(r.predReps - (r.labelReps ?? 0)),
      0
    ),
    phantomReps: neg.reduce((s, r) => s + r.predReps, 0),
    phantomByClip,
    maxHoldErrorMs: holdErrs.length ? Math.max(...holdErrs) : null,
    exercisesOver5pct: [...byEx.entries()]
      .filter(([, e]) => e.err > 0.05 * e.label)
      .map(([ex]) => ex)
      .sort(),
    pushupTruePos: push.truePos,
    pushupFalsePos: push.falsePos,
    coreMisses,
  };
}

/** Thresholds of ADR-0006 round 3 (QC-R08 "Bổ sung" mục 6). */
export const GATES = {
  g1CoreExact: 44,
  /** G2 floor: core p10 ≥ max(g2CoreP10, G1 − g2BelowG1) (QC-R09 mục 5). */
  g2CoreP10: 43,
  g2BelowG1: 2,
  g5CoreP10: 42,
  /** G6 (QC-R09): real frame-skip replay at 10 fps, core ≥ G1 − g6BelowG1. */
  g6BelowG1: 2,
  maxHoldErrorMs: 1500,
  maxAbsErrorRatio: 0.05,
  g3Precision: 0.8,
} as const;

/**
 * G2 threshold since QC-R09 (mục 5): the core p10 may lose at most
 * `g2BelowG1` clips against the native-rate G1 result, and never go below
 * the R08 floor of 43.
 */
export function g2MinCoreP10(g1CoreExact: number): number {
  return Math.max(GATES.g2CoreP10, g1CoreExact - GATES.g2BelowG1);
}

/** G6 threshold (QC-R09): core exact on the real frame-skip replay. */
export function g6MinCore(g1CoreExact: number): number {
  return g1CoreExact - GATES.g6BelowG1;
}

/** Summary over seeds of one condition. */
export type SeedSummary = {
  seeds: number;
  coreExactBySeed: number[];
  coreP10: number;
  coreMin: number;
  /** Worst seed. */
  phantomMax: number;
  maxHoldErrorMs: number | null;
  /** Total core error at the second-worst seed (same rank as p10). */
  absErrorP90: number;
  coreLabelReps: number;
  pushupPrecision: number | null;
  pushupTruePos: number;
  pushupFalsePos: number;
  /** Clips with phantom reps in any seed → worst count. */
  phantomClips: Record<string, number>;
  /** Core clips wrong in at least one seed → seeds wrong. */
  missCounts: Record<string, number>;
};

export function summarizeSeeds(runs: readonly RunScore[]): SeedSummary {
  if (!runs.length) throw new Error('no runs');
  const exact = runs.map((r) => r.coreExact);
  const errs = runs.map((r) => r.coreAbsError).sort((a, b) => b - a);
  const holds = runs
    .map((r) => r.maxHoldErrorMs)
    .filter((x): x is number => x !== null);
  const tp = runs.reduce((s, r) => s + r.pushupTruePos, 0);
  const fp = runs.reduce((s, r) => s + r.pushupFalsePos, 0);
  const phantomClips: Record<string, number> = {};
  const missCounts: Record<string, number> = {};
  for (const r of runs) {
    for (const [k, n] of Object.entries(r.phantomByClip)) {
      phantomClips[k] = Math.max(phantomClips[k] ?? 0, n);
    }
    for (const k of Object.keys(r.coreMisses)) {
      missCounts[k] = (missCounts[k] ?? 0) + 1;
    }
  }
  return {
    seeds: runs.length,
    coreExactBySeed: exact,
    coreP10: p10(exact),
    coreMin: Math.min(...exact),
    phantomMax: Math.max(...runs.map((r) => r.phantomReps)),
    maxHoldErrorMs: holds.length ? Math.max(...holds) : null,
    absErrorP90:
      errs[Math.min(errs.length - 1, Math.floor(0.1 * errs.length))]!,
    coreLabelReps: runs[0]!.coreLabelReps,
    pushupPrecision: tp + fp ? tp / (tp + fp) : null,
    pushupTruePos: tp,
    pushupFalsePos: fp,
    phantomClips,
    missCounts,
  };
}

export type GateVerdict = { pass: boolean; why: string[] };

/** G1 on one native-rate run. */
export function g1Verdict(r: RunScore): GateVerdict {
  const why: string[] = [];
  if (r.coreExact < GATES.g1CoreExact) {
    why.push(`lõi ${r.coreExact}/${r.coreRuns} < ${GATES.g1CoreExact}`);
  }
  if (r.phantomReps > 0) why.push(`${r.phantomReps} rep ảo`);
  if (r.exercisesOver5pct.length) {
    why.push(`sai số > 5%: ${r.exercisesOver5pct.join(', ')}`);
  }
  if (r.maxHoldErrorMs !== null && r.maxHoldErrorMs > GATES.maxHoldErrorMs) {
    why.push(`giữ lệch ${(r.maxHoldErrorMs / 1000).toFixed(1)} s`);
  }
  return { pass: why.length === 0, why };
}

/** G2 (minCore g2MinCoreP10(G1)) or G5 (minCore 42) on a seed summary. */
export function seedVerdict(
  s: SeedSummary,
  minCoreP10: number,
  checkErrorAndHold = true
): GateVerdict {
  const why: string[] = [];
  if (s.coreP10 < minCoreP10) why.push(`lõi p10 ${s.coreP10} < ${minCoreP10}`);
  if (s.phantomMax > 0) why.push(`${s.phantomMax} rep ảo (seed xấu nhất)`);
  if (checkErrorAndHold) {
    if (s.absErrorP90 > GATES.maxAbsErrorRatio * s.coreLabelReps) {
      why.push(`sai số ${s.absErrorP90}/${s.coreLabelReps} > 5%`);
    }
    if (s.maxHoldErrorMs !== null && s.maxHoldErrorMs > GATES.maxHoldErrorMs) {
      why.push(`giữ lệch ${(s.maxHoldErrorMs / 1000).toFixed(1)} s`);
    }
  }
  return { pass: why.length === 0, why };
}

/** Runs every seed of a condition. */
export function runSeeds(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  cond: Condition,
  seeds: readonly number[] = DEFAULT_SEEDS
): SeedSummary {
  return summarizeSeeds(
    seeds.map((s) => scoreRun(runCondition(clips, defs, views, cond, s)))
  );
}

/** One level of the fps grid: every cell must pass. */
export type LevelResult = {
  level: string;
  cells: Array<{
    cell: PipelineCell;
    summary: SeedSummary;
    verdict: GateVerdict;
  }>;
  pass: boolean;
};

export function runLevel(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  level: string,
  base: Omit<Condition, 'cell'>,
  minCoreP10: number,
  seeds: readonly number[] = DEFAULT_SEEDS,
  checkErrorAndHold = true
): LevelResult {
  const grid = FPS_GRID[level];
  if (!grid) throw new Error(`unknown fps level ${level}`);
  const cells = grid.map((cell) => {
    const summary = runSeeds(clips, defs, views, { ...base, cell }, seeds);
    return {
      cell,
      summary,
      verdict: seedVerdict(summary, minCoreP10, checkErrorAndHold),
    };
  });
  return { level, cells, pass: cells.every((c) => c.verdict.pass) };
}

/**
 * f_min (ADR-0006 round 3): the lowest level such that it and every higher
 * level pass G2; null when even the highest fails. `levels` from high to low.
 */
export function fMin(results: readonly LevelResult[]): string | null {
  let best: string | null = null;
  for (const r of results) {
    if (!r.pass) break;
    best = r.level;
  }
  return best;
}

/** Core results per subject of one run (leave-one-subject-out tables). */
export function bySubject(
  results: readonly ClipResult[]
): Map<string, { exact: number; runs: number }> {
  const out = new Map<string, { exact: number; runs: number }>();
  for (const r of results.filter((x) => !x.synthetic && isCoreRep(x))) {
    const s = subjectOf(r.clipId);
    const e = out.get(s) ?? { exact: 0, runs: 0 };
    e.runs++;
    if (r.predReps === r.labelReps) e.exact++;
    out.set(s, e);
  }
  return new Map([...out.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Leave-one-subject-out choice of a parameter: for every subject, pick the
 * candidate with the best score on the other subjects (ties → the first
 * candidate, i.e. the order given), then report that candidate's result on
 * the held-out subject. `perCandidate` gives, per candidate, the core result
 * of every subject.
 */
export function leaveOneSubjectOut<C>(
  candidates: readonly C[],
  perCandidate: ReadonlyMap<C, Map<string, { exact: number; runs: number }>>
): Array<{
  subject: string;
  chosen: C;
  trainExact: number;
  trainRuns: number;
  heldExact: number;
  heldRuns: number;
}> {
  const subjects = new Set<string>();
  for (const m of perCandidate.values())
    for (const s of m.keys()) subjects.add(s);
  return [...subjects].sort().map((subject) => {
    let chosen: C = candidates[0] as C;
    let best = -1;
    let bestRuns = 0;
    for (const c of candidates) {
      let ex = 0;
      let runs = 0;
      for (const [s, v] of perCandidate.get(c) ?? []) {
        if (s === subject) continue;
        ex += v.exact;
        runs += v.runs;
      }
      if (ex > best) {
        best = ex;
        bestRuns = runs;
        chosen = c;
      }
    }
    const held = perCandidate.get(chosen)?.get(subject) ?? {
      exact: 0,
      runs: 0,
    };
    return {
      subject,
      chosen,
      trainExact: best,
      trainRuns: bestRuns,
      heldExact: held.exact,
      heldRuns: held.runs,
    };
  });
}
