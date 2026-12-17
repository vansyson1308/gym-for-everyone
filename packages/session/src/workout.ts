/**
 * A guided workout of several sets (MS-11, docs/DESIGN.md §6.8):
 * setup → precheck → countdown 3-2-1 → set → rest → countdown → set … →
 * summary. Pure state machine on a caller-supplied clock: it never reads
 * the time itself, so the web demo, the app and the tests drive it alike.
 * Each set is still a SetSession; this class only sequences them and adds
 * up their results.
 */
import type { ExerciseDef, Severity } from '@gfe/core';
import type { SessionState, SetSummaryView } from './session';

export type WorkoutStep =
  'setup' | 'precheck' | 'countdown' | 'set' | 'rest' | 'summary' | 'stopped';

export type WorkoutPlan = {
  sets: number;
  /** Rep exercises: target reps per set. */
  reps: number | null;
  /** Hold exercises: target seconds per set. */
  holdSec: number | null;
  restSec: number;
};

export const PLAN_LIMITS = {
  sets: { min: 1, max: 5, default: 2 },
  reps: { min: 3, max: 20 },
  holdSec: { min: 10, max: 120 },
  restSec: { min: 15, max: 120 },
} as const;

/** Length of each countdown number, ms ("3", "2", "1"). */
export const COUNTDOWN_STEP_MS = 1000;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(v)));

/** The exercise's defaults, two sets (DESIGN §6.8), within PLAN_LIMITS. */
export function defaultPlan(def: ExerciseDef): WorkoutPlan {
  const d = def.defaults;
  return normalizePlan(def, {
    sets: PLAN_LIMITS.sets.default,
    reps: def.mode === 'rep' ? (d.reps ?? 10) : null,
    holdSec: def.mode === 'hold' ? (d.holdSec ?? 30) : null,
    restSec: d.restSec ?? 60,
  });
}

/** Clamps a user-edited plan to PLAN_LIMITS and to the exercise's mode. */
export function normalizePlan(
  def: ExerciseDef,
  p: Partial<WorkoutPlan>
): WorkoutPlan {
  const L = PLAN_LIMITS;
  const d = def.defaults;
  return {
    sets: clamp(p.sets ?? L.sets.default, L.sets.min, L.sets.max),
    reps:
      def.mode === 'rep'
        ? clamp(p.reps ?? d.reps ?? 10, L.reps.min, L.reps.max)
        : null,
    holdSec:
      def.mode === 'hold'
        ? clamp(p.holdSec ?? d.holdSec ?? 30, L.holdSec.min, L.holdSec.max)
        : null,
    restSec: clamp(p.restSec ?? d.restSec ?? 60, L.restSec.min, L.restSec.max),
  };
}

/** What one finished set left behind. */
export type SetResult = {
  counted: number;
  goodForm: number;
  durationMs: number;
  heldMs: number | null;
  avgTempo: { downMs: number; holdMs: number; upMs: number } | null;
  /** Tempo of every rep, to average over the whole workout. */
  tempos: Array<{ downMs: number; holdMs: number; upMs: number }>;
  correction: {
    text: string;
    id: string;
    severity: Severity | 'rom';
    count: number;
  } | null;
  skipped: boolean;
};

/** A SetSession's final state → the set's result. */
export function setResult(state: SessionState, skipped = false): SetResult {
  const s: SetSummaryView | null = state.summary;
  const key = s?.mainCorrectionKey ?? null;
  return {
    counted: s?.confirmedReps ?? state.reps.confirmed,
    goodForm:
      s?.goodFormReps ?? state.repHistory.filter((r) => r.goodForm).length,
    durationMs: s?.durationMs ?? 0,
    heldMs: s?.heldMs ?? null,
    avgTempo: s?.avgTempo ?? null,
    tempos: state.repHistory
      .map((r) => r.tempo)
      .filter((x): x is NonNullable<typeof x> => x !== null),
    correction:
      s?.mainCorrection && key ? { text: s.mainCorrection, ...key } : null,
    skipped,
  };
}

export type WorkoutSummary = {
  sets: Array<{ counted: number; goodForm: number; heldMs: number | null }>;
  counted: number;
  goodForm: number;
  heldMs: number | null;
  avgTempo: { downMs: number; holdMs: number; upMs: number } | null;
  /** The one correction that matters most over the workout (with a number). */
  correction: string | null;
  durationMs: number;
};

/** Sound and banner moments of the flow (the coach voice plays these). */
export type FlowCue =
  | { kind: 'countdown'; n: number }
  | { kind: 'go' }
  | { kind: 'restStart' }
  | { kind: 'restOver' }
  | { kind: 'workoutDone' };

export type WorkoutState = {
  step: WorkoutStep;
  /** 0-based index of the current (or next) set. */
  setIndex: number;
  plan: WorkoutPlan;
  /** Countdown number on screen (3, 2, 1), or null. */
  countdown: number | null;
  rest: { remainingMs: number; totalMs: number } | null;
  results: SetResult[];
  summary: WorkoutSummary | null;
};

const RANK: Readonly<Record<Severity | 'rom', number>> = {
  danger: 3,
  warn: 2,
  rom: 1,
  info: 0,
};

const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

/** Adds up the set results (pure; exported for tests and the app). */
export function summarizeWorkout(
  results: readonly SetResult[],
  mode: 'rep' | 'hold'
): WorkoutSummary {
  const tempos = results.flatMap((r) => r.tempos);
  const byId = new Map<
    string,
    { severity: Severity | 'rom'; count: number; sets: number; text: string }
  >();
  for (const r of results) {
    const c = r.correction;
    if (!c) continue;
    const cur = byId.get(c.id);
    byId.set(c.id, {
      severity: c.severity,
      count: (cur?.count ?? 0) + c.count,
      sets: (cur?.sets ?? 0) + 1,
      // The latest set's text carries the latest measured number.
      text: c.text,
    });
  }
  let best: { key: number; text: string } | null = null;
  for (const v of byId.values()) {
    const key = RANK[v.severity] * 1e6 + v.sets * 1e3 + v.count;
    if (!best || key > best.key) best = { key, text: v.text };
  }
  const avg = (k: 'downMs' | 'holdMs' | 'upMs') =>
    mean(tempos.map((x) => x[k]))!;
  return {
    sets: results.map((r) => ({
      counted: r.counted,
      goodForm: r.goodForm,
      heldMs: r.heldMs,
    })),
    counted: results.reduce((a, r) => a + r.counted, 0),
    goodForm: results.reduce((a, r) => a + r.goodForm, 0),
    heldMs:
      mode === 'hold' ? results.reduce((a, r) => a + (r.heldMs ?? 0), 0) : null,
    avgTempo: tempos.length
      ? { downMs: avg('downMs'), holdMs: avg('holdMs'), upMs: avg('upMs') }
      : null,
    correction: best?.text ?? null,
    durationMs: results.reduce((a, r) => a + r.durationMs, 0),
  };
}

export class Workout {
  readonly plan: WorkoutPlan;
  private readonly mode: 'rep' | 'hold';
  private step: WorkoutStep = 'setup';
  private setIndex = 0;
  private stepT = 0;
  private t = 0;
  private lastCountdown: number | null = null;
  private results: SetResult[] = [];

  constructor(def: ExerciseDef, plan?: Partial<WorkoutPlan>) {
    this.mode = def.mode === 'hold' ? 'hold' : 'rep';
    this.plan = plan ? normalizePlan(def, plan) : defaultPlan(def);
  }

  private enter(step: WorkoutStep, t: number, cues: FlowCue[]): void {
    this.step = step;
    this.stepT = t;
    this.t = t;
    if (step === 'countdown') {
      this.lastCountdown = 3;
      cues.push({ kind: 'countdown', n: 3 });
    } else {
      this.lastCountdown = null;
    }
    if (step === 'rest') cues.push({ kind: 'restStart' });
    if (step === 'summary') cues.push({ kind: 'workoutDone' });
  }

  /**
   * Moves on from the current step: setup → precheck → countdown → set.
   * In rest it skips the rest; in countdown it starts the set now. A set
   * ends only through finishSet (it needs the set's result).
   */
  next(t: number): FlowCue[] {
    const cues: FlowCue[] = [];
    switch (this.step) {
      case 'setup':
        this.enter('precheck', t, cues);
        break;
      case 'precheck':
        this.enter('countdown', t, cues);
        break;
      case 'countdown':
        cues.push({ kind: 'go' });
        this.enter('set', t, cues);
        break;
      case 'rest':
        cues.push({ kind: 'restOver' });
        this.enter('countdown', t, cues);
        break;
      default:
        break;
    }
    return cues;
  }

  /** Same as next(): every step can be skipped (DESIGN §6.8). */
  skip(t: number): FlowCue[] {
    return this.next(t);
  }

  /** The current set ended (target reached, "Xong hiệp" or skipped). */
  finishSet(t: number, result: SetResult): FlowCue[] {
    const cues: FlowCue[] = [];
    if (this.step !== 'set') return cues;
    this.results.push(result);
    this.setIndex++;
    if (this.setIndex >= this.plan.sets) this.enter('summary', t, cues);
    else this.enter('rest', t, cues);
    return cues;
  }

  /** Stop: back to choosing an exercise; nothing more happens. */
  stop(t: number): void {
    this.step = 'stopped';
    this.t = t;
  }

  /** Advances the timers: countdown numbers and the rest clock. */
  tick(t: number): FlowCue[] {
    const cues: FlowCue[] = [];
    // A long gap (a background tab) may cross rest and countdown at once.
    for (let i = 0; i < 3; i++) {
      const before = this.step;
      this.tickOnce(t, cues);
      if (this.step === before) break;
    }
    return cues;
  }

  private tickOnce(t: number, cues: FlowCue[]): void {
    this.t = Math.max(this.t, t);
    const dt = this.t - this.stepT;
    if (this.step === 'countdown') {
      const n = 3 - Math.floor(dt / COUNTDOWN_STEP_MS);
      if (n <= 0) {
        cues.push({ kind: 'go' });
        this.enter('set', this.stepT + 3 * COUNTDOWN_STEP_MS, cues);
        this.t = Math.max(this.t, t);
      } else if (n !== this.lastCountdown) {
        this.lastCountdown = n;
        cues.push({ kind: 'countdown', n });
      }
    } else if (this.step === 'rest' && dt >= this.plan.restSec * 1000) {
      cues.push({ kind: 'restOver' });
      this.enter('countdown', this.stepT + this.plan.restSec * 1000, cues);
      this.t = Math.max(this.t, t);
    }
  }

  /** Time the current step began (the set's clock starts here). */
  stepStart(): number {
    return this.stepT;
  }

  state(): WorkoutState {
    const dt = this.t - this.stepT;
    const restMs = this.plan.restSec * 1000;
    return {
      step: this.step,
      setIndex: Math.min(this.setIndex, this.plan.sets - 1),
      plan: this.plan,
      countdown:
        this.step === 'countdown'
          ? Math.max(1, 3 - Math.floor(dt / COUNTDOWN_STEP_MS))
          : null,
      rest:
        this.step === 'rest'
          ? { remainingMs: Math.max(0, restMs - dt), totalMs: restMs }
          : null,
      results: [...this.results],
      summary:
        this.step === 'summary'
          ? summarizeWorkout(this.results, this.mode)
          : null,
    };
  }
}
