/**
 * Accuracy evaluation of the TS core on labelled fixtures (M1 AC M1-5..M1-8).
 * Pure functions: load clips, run ExerciseEngine, compare with labels, and
 * aggregate per exercise. The CLI is tools/fixtures/eval.ts.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as path from 'node:path';
import {
  ExerciseEngine,
  sourceSupport,
  type CycleTrace,
  type EngineEvent,
  type EvidenceParams,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';

export type FaultLabel = {
  ruleId: string;
  fromMs: number;
  toMs: number;
  /**
   * Visual severity (R07, docs/FAULT_TAXONOMY.md): M1-7 recall counts only
   * `clear` labels; `mild` ones are reported separately. Missing = clear
   * (synthetic clips).
   */
  grade?: 'clear' | 'mild';
  gradeReason?: string;
};

/** One way to score a clip: run it as `exercise` and compare to the labels. */
export type Evaluation = {
  exercise: string;
  /** positive: correct reps/hold; fault: has labelled faults; negative: must not count. */
  kind: 'positive' | 'fault' | 'negative';
  /** Rep mode: number of reps a human counts (negative clips: 0). */
  reps?: number;
  /**
   * Holdout v3 (QC-R13 contract): every rep count accepted when the label is
   * ambiguous at the clip's edges. The clip counts right when the engine's
   * count is in this list (unless scoring is strict, `setStrictReps`).
   */
  repsAlt?: number[];
  /** Rep mode: time each rep ends (back at the start position), ms. */
  repEndsMs?: number[];
  /** Hold mode: total time the hold is correctly held, ms. */
  holdMs?: number;
  faults?: FaultLabel[];
  /** True when every fault in the clip is labelled (detections elsewhere are false positives). */
  faultsComplete?: boolean;
};

/**
 * `demo` (R16, ADR-0025): public demo clips of exercises without a dev set;
 * never used for tuning or acceptance, so loadClips leaves them out unless
 * asked and SPLITS (the scored splits) does not list them.
 * `study` (R24): windows of a posture for one measurement, no set to score
 * and read by one detector only; loadClips never returns them.
 */
export type Split = 'dev' | 'holdout' | 'demo' | 'study';
export const SPLITS: readonly Split[] = ['dev', 'holdout'];

export type ClipLabels = {
  id: string;
  /**
   * dev: used to tune rules and thresholds; holdout: never looked at while
   * tuning, acceptance thresholds are measured on it. Split by person/source.
   */
  split?: Split;
  /**
   * Set when the clip is kept only as a record and not scored (e.g. a
   * duplicate file in the dataset); the reason, in English.
   */
  excluded?: string;
  /**
   * Scoring window inside the clip (ms, clip time): the clip is scored as if
   * it started at `fromMs` and ended at `toMs`, so that it begins and ends at
   * rest like a real set after the 3-2-1 countdown (QC-R05). Chosen by eye
   * on the video frames, never from engine output. Device replay cuts the
   * video to the same window.
   */
  window?: EvalWindow;
  evaluate: Evaluation[];
  /**
   * Holdout v3 (QC-R13 contract): filmed in the exercise's `camera.view` or
   * `altViews`. Only these clips enter the M1-6 thresholds.
   */
  inView?: boolean;
  /** Holdout v3 negative clips: movement like a squat (read-only field). */
  squatLike?: boolean;
  /**
   * Holdout sets labelled by hand: each labeller's own reading, by name,
   * written before any measurement. Scoring reads only the two edge fields
   * (holdoutReport.ts `isEdgeCut`, docs/qc/PREREG-R19.md section 3); sets
   * that take a dataset's own labels have no such entry.
   */
  labellers?: Record<string, LabellerReading>;
  method: string;
  labeledBy: string;
  reviewed: boolean;
};

export type EvalWindow = { fromMs: number; toMs: number; reason: string };

/** See ClipLabels.labellers. Unknown extra fields are kept as a record. */
export type LabellerReading = {
  reps?: number;
  bottomsS?: number[];
  /** The clip starts with the person at the top (rest) position. */
  startsAtTop?: boolean;
  /** The clip ends with the person back at the top (rest) position. */
  endsAtTop?: boolean;
};

/** Frames inside the window (all frames when there is none). */
export function applyWindow<T extends { t: number }>(
  frames: readonly T[],
  window: EvalWindow | undefined
): T[] {
  if (!window) return [...frames];
  if (!(window.fromMs < window.toMs)) {
    throw new Error(`window ${window.fromMs}..${window.toMs} is empty`);
  }
  return frames.filter((f) => f.t >= window.fromMs && f.t <= window.toMs);
}

export type Clip = {
  id: string;
  synthetic: boolean;
  frames: PoseFrame[];
  labels: ClipLabels;
};

/**
 * The R10 hard negatives (QC-R09): activity between sets (getting up, walking,
 * chairs, the floor), picked to look like the start of a set. Their labels'
 * `method` starts with this mark. They are not rest: the noise floor
 * (noise.ts) leaves them out.
 */
export const HARD_NEGATIVE_MARK = 'R10 hard negative';

export const isHardNegative = (labels: ClipLabels): boolean =>
  labels.method.startsWith(HARD_NEGATIVE_MARK);

export type ClipResult = {
  clipId: string;
  /** null for synthetic clips. */
  split: Split | null;
  /** Camera view from the manifest (`side`, `front`, `oblique`, ...). */
  view: string | null;
  /**
   * The clip was filmed in a view the exercise supports (`camera.view` or
   * `camera.altViews`, ADR-0004). Only these count towards M1-6 / M1-7.
   * null for synthetic clips.
   */
  onSetup: boolean | null;
  exercise: string;
  kind: Evaluation['kind'];
  synthetic: boolean;
  mode: 'rep' | 'hold';
  labelReps: number | null;
  predReps: number;
  predValidReps: number;
  matchedReps: number;
  falseReps: number;
  missedReps: number;
  timingErrorsMs: number[];
  labelHoldMs: number | null;
  predHoldMs: number | null;
  /** Labelled fault intervals (clear grade) detected / missed. */
  faultHits: number;
  faultMisses: number;
  /** Mild-grade labels detected / missed (reported, not in M1-7 recall). */
  mildFaultHits?: number;
  mildFaultMisses?: number;
  /** Detected fault episodes inside / outside a labelled interval. */
  faultTruePos: number;
  faultFalsePos: number;
  /** The exercise is blocked on the clip's pose source (R09). */
  blocked?: boolean;
  /** SIGNAL_TOO_NOISY time: rep counting ended (timer mode), R09. */
  timerModeAt?: number;
  /**
   * R10 (QC-R09 mục 2e): reps finished when the first count shows, from the
   * engine's own records (repsDoneAtFirstCount): the dev labels have no rep
   * times. Absent for holds; null when nothing was counted.
   */
  repsBeforeFirstCount?: number | null;
};

/** A detected rep counts as matching a labelled rep within this window. */
export const REP_TOLERANCE_MS = 700;
/** Fault detections this close to a labelled interval still count. */
export const FAULT_TOLERANCE_MS = 500;
/** Detections of one rule closer than this are one episode. */
export const FAULT_EPISODE_GAP_MS = 1500;

/** Greedy nearest matching of detected rep ends to labelled rep ends. */
export function matchReps(
  labelled: readonly number[],
  detected: readonly number[],
  toleranceMs = REP_TOLERANCE_MS
): { matched: number; errorsMs: number[] } {
  const used = new Set<number>();
  const errorsMs: number[] = [];
  for (const l of labelled) {
    let best = -1;
    let bestErr = Infinity;
    detected.forEach((d, i) => {
      const err = Math.abs(d - l);
      if (!used.has(i) && err <= toleranceMs && err < bestErr) {
        best = i;
        bestErr = err;
      }
    });
    if (best >= 0) {
      used.add(best);
      errorsMs.push(detected[best]! - l);
    }
  }
  return { matched: used.size, errorsMs };
}

/**
 * M1-7 scope (QC-R06, docs/FAULT_TAXONOMY.md "Phạm vi chấm M1-7"): only the
 * faults the table marks "đo được" (measurable in 2D) are scored, and of
 * those only rules the coach speaks. Faults marked "không chắc" or "không đo
 * được" stay labelled for the record but are neither hits, misses nor
 * detections. A test keeps this set equal to the table.
 */
export const MEASURABLE_FAULTS: ReadonlySet<string> = new Set([
  'pushup.hipSag',
  'pushup.hipPike',
  'plank.hipSag',
  'plank.hipSagSevere',
  'plank.hipPike',
  'lateral-raise.tooHigh',
  'lateral-raise.elbowBending',
  'lateral-raise.uneven',
]);

/** Rules the coach never says aloud (`speak: false`): the user cannot hear
 * their detections, so they are left out of M1-7 precision. */
export function silentRules(def: ExerciseDef): Set<string> {
  return new Set(
    def.formRules
      .filter((r) => (r as { speak?: boolean }).speak === false)
      .map((r) => r.id)
  );
}

type FaultEvent = { t: number; ruleId: string };

/** Groups detections of the same rule into episodes [from, to]. */
export function faultEpisodes(
  events: readonly FaultEvent[],
  gapMs = FAULT_EPISODE_GAP_MS
): Array<{ ruleId: string; fromMs: number; toMs: number }> {
  const byRule = new Map<string, number[]>();
  for (const e of events) {
    byRule.set(e.ruleId, [...(byRule.get(e.ruleId) ?? []), e.t]);
  }
  const out: Array<{ ruleId: string; fromMs: number; toMs: number }> = [];
  for (const [ruleId, ts] of byRule) {
    ts.sort((a, b) => a - b);
    let from = ts[0]!;
    let to = ts[0]!;
    for (const t of ts.slice(1)) {
      if (t - to > gapMs) {
        out.push({ ruleId, fromMs: from, toMs: to });
        from = t;
      }
      to = t;
    }
    out.push({ ruleId, fromMs: from, toMs: to });
  }
  return out.sort((a, b) => a.fromMs - b.fromMs);
}

const overlaps = (
  a: { fromMs: number; toMs: number },
  b: { fromMs: number; toMs: number },
  tol: number
) => a.fromMs <= b.toMs + tol && b.fromMs <= a.toMs + tol;

export function scoreFaults(
  labels: readonly FaultLabel[],
  events: readonly FaultEvent[],
  complete: boolean,
  toleranceMs = FAULT_TOLERANCE_MS
) {
  const episodes = faultEpisodes(events);
  const hit = (l: FaultLabel) =>
    episodes.some((e) => e.ruleId === l.ruleId && overlaps(e, l, toleranceMs));
  // A detection inside any label of its rule is right, clear or mild.
  const inLabel = (e: (typeof episodes)[number]) =>
    labels.some((l) => l.ruleId === e.ruleId && overlaps(e, l, toleranceMs));
  const clear = labels.filter((l) => l.grade !== 'mild');
  const mild = labels.filter((l) => l.grade === 'mild');
  const faultHits = clear.filter(hit).length;
  const mildHits = mild.filter(hit).length;
  const truePos = episodes.filter(inLabel).length;
  return {
    faultHits,
    faultMisses: clear.length - faultHits,
    faultTruePos: truePos,
    faultFalsePos: complete ? episodes.length - truePos : 0,
    mildFaultHits: mildHits,
    mildFaultMisses: mild.length - mildHits,
  };
}

/** Runs one clip through the engine as `ev.exercise` and scores it. */
/**
 * What a detector + engine run produced on one clip, in fixture time (ms).
 * From the engine on MediaPipe landmarks (`predictWithEngine`) or from the
 * app's replay report on the phone (ML Kit, tools/device).
 */
export type Prediction = {
  /** When each rep was (or would have been) counted live (`countT`). */
  repEnds: number[];
  /**
   * R10: when the first count showed (its REP_DONE event; back-counted reps
   * of a set come out together when it opens) and how many counted reps had
   * finished their cycle by then (`repsDoneAtFirstCount`).
   */
  firstShownAt?: number;
  repCycleEnds?: number[];
  faults: Array<{ t: number; ruleId: string }>;
  reps: number;
  validReps: number;
  heldMs: number;
  /** The exercise cannot run on the clip's pose source (R09). */
  blocked?: boolean;
  /**
   * When the engine said the counter signal is too noisy (R09): the app
   * leaves rep counting for timer mode then, so reps after it are not
   * counted here either.
   */
  timerModeAt?: number;
};

/** Engine settings an evaluation may override (R09: k selection). */
export type EvalEngineOptions = {
  noiseK?: number;
  /** Set opening evidence (R10 selection, evidence.ts). */
  evidence?: Partial<EvidenceParams>;
  /** Diagnosis (R10, cycles.ts): every cycle the set gate sees. */
  onCycle?: (c: CycleTrace) => void;
  /** Start pose (ADR-0021, startStudy.ts): a bound, or null for off. */
  startMinRise?: number | null;
};

export function predictWithEngine(
  clip: Clip,
  def: ExerciseDef,
  opts: EvalEngineOptions = {}
): Prediction {
  // R09: the engine adapts the exercise to the clip's pose source (joint
  // fallbacks, rules off) or refuses it (blocked: nothing counted).
  const source = clip.frames[0]?.src ?? 'mediapipe';
  const support = sourceSupport(def, source);
  if (!support.def) {
    return {
      repEnds: [],
      faults: [],
      reps: 0,
      validReps: 0,
      heldMs: 0,
      blocked: true,
    };
  }
  // ADR-0009: armed for the whole clip, so negative clips are scored as if
  // the coach had said "go" at their first frame (worst case).
  const engine = new ExerciseEngine(def, { source, ...opts, armed: true });
  const events: EngineEvent[] = [];
  for (const f of clip.frames) events.push(...engine.process(f));
  const summary = engine.summary();
  // The app's contract (R09): SIGNAL_TOO_NOISY ends rep counting (timer
  // mode). Only reps reported before it count.
  const noisy = events.findIndex((e) => e.type === 'SIGNAL_TOO_NOISY');
  const counted = noisy < 0 ? events : events.slice(0, noisy);
  const repEvents = counted.flatMap((e) => (e.type === 'REP_DONE' ? [e] : []));
  const reps = repEvents.map((e) => e.rep);
  return {
    ...(repEvents.length > 0 ? { firstShownAt: repEvents[0]!.t } : {}),
    repCycleEnds: reps.map((r) => r.endT),
    // The first rep of a set is only reported once the second confirms it
    // (ADR-0004 §4): score when it would have been counted live.
    repEnds: reps.map((r) => r.countT),
    faults: events.flatMap((e) =>
      e.type === 'FORM_FAULT' ? [{ t: e.t, ruleId: e.ruleId }] : []
    ),
    reps: reps.length,
    validReps: reps.filter((r) => r.outcome === 'valid').length,
    heldMs: summary.hold?.heldMs ?? 0,
    ...(noisy >= 0 ? { timerModeAt: events[noisy]!.t } : {}),
  };
}

/** Scores a prediction against the labels of one evaluation of a clip. */
let strictReps = false;

/**
 * Strict scoring accepts only `reps`, never `repsAlt` (the holdout report
 * gives both results). Returns the previous setting.
 */
export function setStrictReps(strict: boolean): boolean {
  const was = strictReps;
  strictReps = strict;
  return was;
}

/**
 * The label count a prediction is scored against: the engine's own count
 * when the label accepts it (`repsAlt`, not strict), else `reps`.
 */
export function labelRepsFor(ev: Evaluation, predicted: number): number {
  const reps = ev.reps ?? 0;
  if (strictReps || !ev.repsAlt || predicted === reps) return reps;
  return ev.repsAlt.includes(predicted) ? predicted : reps;
}

export function scoreClip(
  clip: Pick<Clip, 'id' | 'synthetic' | 'labels'>,
  ev: Evaluation,
  def: ExerciseDef,
  view: string | null,
  p: Prediction
): ClipResult {
  const labelReps = def.mode === 'rep' ? labelRepsFor(ev, p.reps) : null;
  let matched = 0;
  let timingErrorsMs: number[] = [];
  if (labelReps !== null) {
    if (ev.repEndsMs) {
      const m = matchReps(ev.repEndsMs, p.repEnds);
      matched = m.matched;
      timingErrorsMs = m.errorsMs;
    } else {
      matched = Math.min(labelReps, p.repEnds.length);
    }
  }
  const silent = silentRules(def);
  const scored = (ruleId: string) =>
    MEASURABLE_FAULTS.has(ruleId) && !silent.has(ruleId);
  const f = scoreFaults(
    (ev.faults ?? []).filter((l) => scored(l.ruleId)),
    p.faults.filter((e) => scored(e.ruleId)),
    ev.faultsComplete ?? false
  );
  return {
    clipId: clip.id,
    split: clip.labels.split ?? null,
    view: clip.synthetic ? null : view,
    onSetup: clip.synthetic ? null : isOnSetup(def, view),
    exercise: ev.exercise,
    kind: ev.kind,
    synthetic: clip.synthetic,
    mode: def.mode,
    labelReps,
    predReps: p.reps,
    predValidReps: p.validReps,
    matchedReps: matched,
    falseReps: labelReps === null ? 0 : p.repEnds.length - matched,
    missedReps: labelReps === null ? 0 : labelReps - matched,
    timingErrorsMs,
    labelHoldMs: def.mode === 'hold' ? (ev.holdMs ?? 0) : null,
    predHoldMs: def.mode === 'hold' ? p.heldMs : null,
    ...f,
    ...(p.blocked ? { blocked: true } : {}),
    ...(p.timerModeAt !== undefined ? { timerModeAt: p.timerModeAt } : {}),
    ...(labelReps !== null && p.repCycleEnds
      ? {
          repsBeforeFirstCount: repsDoneAtFirstCount(
            p.repCycleEnds,
            p.firstShownAt
          ),
        }
      : {}),
  };
}

/**
 * See ClipResult.repsBeforeFirstCount: counted reps whose cycle had ended
 * when the first count showed; null when nothing was counted. The dev
 * labels carry rep counts, not rep times, so the reps are the engine's own.
 */
export function repsDoneAtFirstCount(
  cycleEnds: readonly number[],
  firstShownAt: number | undefined
): number | null {
  if (firstShownAt === undefined || cycleEnds.length === 0) return null;
  return cycleEnds.filter((t) => t <= firstShownAt).length;
}

export function evaluateClip(
  clip: Clip,
  ev: Evaluation,
  def: ExerciseDef,
  view: string | null = null,
  opts: EvalEngineOptions = {}
): ClipResult {
  return scoreClip(clip, ev, def, view, predictWithEngine(clip, def, opts));
}

export type ExerciseRow = {
  exercise: string;
  clips: number;
  negativeClips: number;
  syntheticClips: number;
  labelReps: number;
  predReps: number;
  matchedReps: number;
  falseReps: number;
  missedReps: number;
  /** Clips (rep mode) whose detected count equals the label. */
  exactCountClips: number;
  repClips: number;
  /** Mean |detected - labelled| reps per clip. */
  meanAbsCountError: number | null;
  meanAbsTimingMs: number | null;
  /** Detected reps on negative clips. */
  negativeFalseReps: number;
  meanAbsHoldErrorMs: number | null;
  faultPrecision: number | null;
  faultRecall: number | null;
  faultLabels: number;
};

const meanOf = (xs: number[]) =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;

export function aggregate(results: readonly ClipResult[]): ExerciseRow[] {
  const groups = new Map<string, ClipResult[]>();
  for (const r of results) {
    groups.set(r.exercise, [...(groups.get(r.exercise) ?? []), r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([exercise, rs]) => {
      const reps = rs.filter((r) => r.mode === 'rep');
      const holds = rs.filter((r) => r.mode === 'hold');
      const tp = rs.reduce((s, r) => s + r.faultTruePos, 0);
      const fp = rs.reduce((s, r) => s + r.faultFalsePos, 0);
      const hits = rs.reduce((s, r) => s + r.faultHits, 0);
      const labels = hits + rs.reduce((s, r) => s + r.faultMisses, 0);
      const sum = (k: keyof ClipResult) =>
        reps.reduce((s, r) => s + (r[k] as number), 0);
      return {
        exercise,
        clips: rs.length,
        negativeClips: rs.filter((r) => r.kind === 'negative').length,
        syntheticClips: rs.filter((r) => r.synthetic).length,
        labelReps: sum('labelReps'),
        predReps: sum('predReps'),
        matchedReps: sum('matchedReps'),
        falseReps: sum('falseReps'),
        missedReps: sum('missedReps'),
        exactCountClips: reps.filter((r) => r.predReps === r.labelReps).length,
        repClips: reps.length,
        meanAbsCountError: meanOf(
          reps.map((r) => Math.abs(r.predReps - (r.labelReps ?? 0)))
        ),
        meanAbsTimingMs: meanOf(
          reps.flatMap((r) => r.timingErrorsMs.map(Math.abs))
        ),
        negativeFalseReps: reps
          .filter((r) => r.kind === 'negative')
          .reduce((s, r) => s + r.predReps, 0),
        meanAbsHoldErrorMs: meanOf(
          holds.map((r) => Math.abs((r.predHoldMs ?? 0) - (r.labelHoldMs ?? 0)))
        ),
        faultPrecision: tp + fp > 0 ? tp / (tp + fp) : null,
        faultRecall: labels > 0 ? hits / labels : null,
        faultLabels: labels,
      };
    });
}

/** M1-6 acceptance figures over a set of results (rep and hold). */
export type AccuracyGate = {
  /** Positive/fault rep clips whose count equals the label. */
  exactClips: number;
  repClips: number;
  labelReps: number;
  /** Reps counted (valid + partial + rejected): what M1-6 scores. */
  predReps: number;
  /** Of those, reps graded `valid` (for reference only, ADR-0004 §3). */
  validReps: number;
  /** Sum over rep clips of |detected - labelled|. */
  absCountError: number;
  /** Reps detected on negative clips. */
  negativeFalseReps: number;
  negativeRuns: number;
  holdClips: number;
  maxAbsHoldErrorMs: number | null;
  /** True when every M1-6 threshold is met. */
  pass: boolean;
};

export const M1_6 = {
  exactClipRatio: 0.9,
  absErrorRatio: 0.05,
  maxHoldErrorMs: 1500,
} as const;

export function accuracyGate(results: readonly ClipResult[]): AccuracyGate {
  const rep = results.filter((r) => r.mode === 'rep' && r.kind !== 'negative');
  const neg = results.filter((r) => r.mode === 'rep' && r.kind === 'negative');
  const holds = results.filter((r) => r.mode === 'hold');
  const labelReps = rep.reduce((s, r) => s + (r.labelReps ?? 0), 0);
  const absCountError = rep.reduce(
    (s, r) => s + Math.abs(r.predReps - (r.labelReps ?? 0)),
    0
  );
  const exactClips = rep.filter((r) => r.predReps === r.labelReps).length;
  const negativeFalseReps = neg.reduce((s, r) => s + r.predReps, 0);
  const holdErrors = holds.map((r) =>
    Math.abs((r.predHoldMs ?? 0) - (r.labelHoldMs ?? 0))
  );
  const maxAbsHoldErrorMs = holdErrors.length ? Math.max(...holdErrors) : null;
  const pass =
    rep.length > 0 &&
    exactClips / rep.length >= M1_6.exactClipRatio &&
    absCountError <= M1_6.absErrorRatio * labelReps &&
    negativeFalseReps === 0 &&
    (maxAbsHoldErrorMs === null || maxAbsHoldErrorMs <= M1_6.maxHoldErrorMs);
  return {
    exactClips,
    repClips: rep.length,
    labelReps,
    predReps: rep.reduce((s, r) => s + r.predReps, 0),
    validReps: rep.reduce((s, r) => s + r.predValidReps, 0),
    absCountError,
    negativeFalseReps,
    negativeRuns: neg.length,
    holdClips: holds.length,
    maxAbsHoldErrorMs,
    pass,
  };
}

/** One line (Vietnamese) with the M1-6 figures against their thresholds. */
export function gateLine(g: AccuracyGate): string {
  const ratio = g.repClips ? Math.round((100 * g.exactClips) / g.repClips) : 0;
  const err = g.labelReps
    ? ((100 * g.absCountError) / g.labelReps).toFixed(1)
    : '—';
  const hold =
    g.maxAbsHoldErrorMs === null
      ? 'không có clip giữ'
      : `${(g.maxAbsHoldErrorMs / 1000).toFixed(1)} s (≤ 1,5 s)`;
  return [
    `**M1-6:** clip đếm đúng ${g.exactClips}/${g.repClips} = ${ratio}% (≥ 90%)`,
    `tổng sai số ${g.absCountError}/${g.labelReps} rep = ${err}% (≤ 5%)`,
    `rep đếm ${g.predReps} (hợp lệ ${g.validReps}, chỉ tham khảo)`,
    `rep ảo trên clip âm ${g.negativeFalseReps} trên ${g.negativeRuns} lượt (= 0)`,
    `sai số giữ lớn nhất ${hold}`,
    g.pass ? '**ĐẠT**' : '**CHƯA ĐẠT**',
  ].join(' · ');
}

/** M1-7 acceptance figures: form-fault precision and recall. */
export type FaultGate = {
  /** Detected episodes inside a labelled interval / all detected episodes. */
  precision: number | null;
  /** Labelled intervals detected / all labelled intervals. */
  recall: number | null;
  truePos: number;
  falsePos: number;
  hits: number;
  labels: number;
  /** Mild-grade labels detected / all mild labels (reported separately). */
  mildHits: number;
  mildLabels: number;
  /** Exercises with at least one clip of kind "fault". */
  faultExercises: string[];
  pass: boolean;
};

/**
 * MILESTONES M1-7 (revised in QC-R03): the exercises with real fault clips,
 * squat and push-up; plank and lunge move to M2-9 when data exists.
 */
export const M1_7 = {
  precision: 0.8,
  recall: 0.7,
  exercises: ['squat', 'pushup'],
} as const;

/**
 * Precision counts only detections on clips whose faults are fully labelled
 * (`faultsComplete`); elsewhere an unlabelled detection may be real.
 */
export function faultGate(results: readonly ClipResult[]): FaultGate {
  const sum = (k: 'faultTruePos' | 'faultFalsePos' | 'faultHits') =>
    results.reduce((s, r) => s + r[k], 0);
  const truePos = sum('faultTruePos');
  const falsePos = sum('faultFalsePos');
  const hits = sum('faultHits');
  const labels = hits + results.reduce((s, r) => s + r.faultMisses, 0);
  const mildHits = results.reduce((s, r) => s + (r.mildFaultHits ?? 0), 0);
  const mildLabels =
    mildHits + results.reduce((s, r) => s + (r.mildFaultMisses ?? 0), 0);
  const precision =
    truePos + falsePos > 0 ? truePos / (truePos + falsePos) : null;
  const recall = labels > 0 ? hits / labels : null;
  const faultExercises = [
    ...new Set(
      results.filter((r) => r.kind === 'fault').map((r) => r.exercise)
    ),
  ].sort();
  const pass =
    precision !== null &&
    recall !== null &&
    precision >= M1_7.precision &&
    recall >= M1_7.recall &&
    M1_7.exercises.every((e) => faultExercises.includes(e));
  return {
    precision,
    recall,
    truePos,
    falsePos,
    hits,
    labels,
    mildHits,
    mildLabels,
    faultExercises,
    pass,
  };
}

export function faultGateLine(g: FaultGate): string {
  const missing = M1_7.exercises.filter((e) => !g.faultExercises.includes(e));
  return [
    `**M1-7:** precision ${g.truePos}/${g.truePos + g.falsePos} = ${pct(g.precision)} (≥ 80%)`,
    `recall ${g.hits}/${g.labels} nhãn rõ = ${pct(g.recall)} (≥ 70%)`,
    `nhãn nhẹ (báo riêng) ${g.mildHits}/${g.mildLabels}`,
    `bài có clip lỗi: ${g.faultExercises.join(', ') || 'không có'}` +
      (missing.length ? ` (thiếu ${missing.join(', ')})` : ''),
    g.pass ? '**ĐẠT**' : '**CHƯA ĐẠT**',
  ].join(' · ');
}

const fmt = (x: number | null, digits = 0, suffix = '') =>
  x === null ? '—' : `${x.toFixed(digits)}${suffix}`;
const pct = (x: number | null) =>
  x === null ? '—' : `${Math.round(x * 100)}%`;

/** Markdown table (Vietnamese headers, for the round log). */
export function toMarkdown(rows: readonly ExerciseRow[]): string {
  const head =
    '| Bài | Clip (âm/tổng hợp) | Rep nhãn | Rep đếm | Khớp | Rep ảo | Sót | Clip đếm đúng | Sai số đếm TB | Lệch thời điểm TB | Rep ảo trên clip âm | Sai số giữ TB | Lỗi form P / R (số nhãn) |';
  const sep = `|${'---|'.repeat(13)}`;
  const lines = rows.map(
    (r) =>
      `| ${r.exercise} | ${r.clips} (${r.negativeClips}/${r.syntheticClips}) | ${r.labelReps} | ${r.predReps} | ${r.matchedReps} | ${r.falseReps} | ${r.missedReps} | ${r.repClips ? `${r.exactCountClips}/${r.repClips}` : '—'} | ${fmt(r.meanAbsCountError, 2)} | ${fmt(r.meanAbsTimingMs, 0, ' ms')} | ${r.negativeFalseReps} | ${fmt(r.meanAbsHoldErrorMs === null ? null : r.meanAbsHoldErrorMs / 1000, 1, ' s')} | ${pct(r.faultPrecision)} / ${pct(r.faultRecall)} (${r.faultLabels}) |`
  );
  return [head, sep, ...lines].join('\n');
}

/** View the exercise is filmed in correctly (ADR-0004, MILESTONES M1-6). */
export function isOnSetup(def: ExerciseDef, view: string | null): boolean {
  if (view === null) return false;
  return (
    view === def.camera.view ||
    (def.camera.altViews ?? []).includes(view as never)
  );
}

/**
 * Minimal reader for the flat `videos:` list of tools/fixtures/manifest.yaml:
 * clip id → `view`.
 */
export function readManifestViews(file: string): Map<string, string> {
  const text = readFileSync(file, 'utf8');
  const out = new Map<string, string>();
  for (const block of text.split(/\n {2}- id: /).slice(1)) {
    const id = block.split('\n')[0]!.trim();
    const m = block.match(/\n {4}view: *([^\s#]+)/);
    if (m) out.set(id, m[1]!);
  }
  return out;
}

/** Loads every `<id>.labels.json` with its `<id>.landmarks.json` under `dir`. */
/**
 * Landmark file of a clip: `<id>.landmarks.json` (MediaPipe full, extracted
 * offline from the source video) or, with a detector (R07, ADR-0006),
 * `<id>.<detector>.landmarks.json` exported by the app's replay on the
 * emulator. Large files may be gzipped (`.json.gz`).
 */
export function landmarkFile(
  labelsFile: string,
  detector?: string
): string | null {
  const base = labelsFile.replace(/\.labels\.json$/, '');
  const name = detector
    ? `${base}.${detector}.landmarks.json`
    : `${base}.landmarks.json`;
  if (existsSync(name)) return name;
  if (existsSync(`${name}.gz`)) return `${name}.gz`;
  return null;
}

export function readJsonMaybeGz(file: string): unknown {
  const buf = readFileSync(file);
  return JSON.parse(
    (file.endsWith('.gz') ? gunzipSync(buf) : buf).toString('utf8')
  );
}

/**
 * Loads every labelled clip under `dir`. With `detector`, the frames come
 * from that detector's replay export and clips without one are skipped
 * (holdout, synthetic); without it, from the MediaPipe fixture (required).
 */
/**
 * The detector content thresholds are measured on (ADR-0006 round 3, R09:
 * `mp-full` is the common detector of both platforms; ML Kit leaves the
 * chain). `minAmplitude` (R06 method) = 3 × its noise on its replay export;
 * noisier links of the chain raise it in session (core noise.ts). The
 * release APK's `DEFAULT_DETECTOR` (example/src/detectors.ts) follows at R10.
 */
export const APP_DETECTOR = 'mp-full';

export function loadClips(
  dir: string,
  detector?: string,
  opts: { includeDemo?: boolean } = {}
): Clip[] {
  const clips: Clip[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__') walk(full);
      } else if (entry.name.endsWith('.labels.json')) {
        const labels = JSON.parse(readFileSync(full, 'utf8')) as ClipLabels;
        if (labels.excluded) continue;
        if (labels.split === 'study') continue;
        if (labels.split === 'demo' && !opts.includeDemo) continue;
        const lmFile = landmarkFile(full, detector);
        if (!lmFile) {
          if (detector) continue;
          throw new Error(
            `${full}: missing ${path.basename(full).replace(/\.labels\.json$/, '.landmarks.json')}`
          );
        }
        const doc = readJsonMaybeGz(lmFile) as {
          meta?: { synthetic?: boolean };
          frames: PoseFrame[];
        };
        clips.push({
          id: labels.id,
          synthetic: Boolean(doc.meta?.synthetic),
          frames: applyWindow(doc.frames, labels.window),
          labels,
        });
      }
    }
  };
  walk(dir);
  return clips.sort((a, b) => a.id.localeCompare(b.id));
}

export function loadDefs(dir: string): Map<string, ExerciseDef> {
  return new Map(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
      .map((f) => {
        const def = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
        return [def.id as string, def as ExerciseDef];
      })
  );
}

export function evaluateAll(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string> = new Map(),
  opts: EvalEngineOptions = {}
): ClipResult[] {
  return clips.flatMap((clip) =>
    clip.labels.evaluate.map((ev) => {
      const def = defs.get(ev.exercise);
      if (!def) throw new Error(`${clip.id}: unknown exercise ${ev.exercise}`);
      return evaluateClip(clip, ev, def, views.get(clip.id) ?? null, opts);
    })
  );
}
