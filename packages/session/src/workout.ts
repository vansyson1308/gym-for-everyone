/**
 * A guided workout of several sets (MS-11, docs/DESIGN.md §6.8):
 * setup → precheck → countdown 3-2-1 → set → rest → countdown → set … →
 * summary. Pure state machine on a caller-supplied clock: it never reads
 * the time itself, so the web demo, the app and the tests drive it alike.
 * Each set is still a SetSession; this class only sequences them and adds
 * up their results.
 */
import type { ExerciseDef, Severity } from '@gfe/core';
import {
  isGraded,
  mergeMissed,
  totalMs,
  type BlindTime,
  type HoldStops,
  type Missed,
} from './coverage';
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
  /**
   * R21 (ADR-0034): the plan may ask for up to 5 minutes, and the rest can
   * be extended without limit while it runs. The bounds keep the stepper
   * sensible; they are not advice on how long to rest.
   */
  restSec: { min: 15, max: 300 },
} as const;

/** One tap of "nghỉ thêm", ms. */
export const REST_STEP_MS = 30_000;
/**
 * No tick for this long means that the page slept (a call, another app, a
 * locked screen): the workout waits for the person instead of running on.
 */
export const GAP_MS = 3000;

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

/**
 * A plan read back from storage, within PLAN_LIMITS. The exercise is not
 * known here, so what the plan leaves out stays out.
 */
export function clampPlan(p: WorkoutPlan): WorkoutPlan {
  const L = PLAN_LIMITS;
  return {
    sets: clamp(p.sets, L.sets.min, L.sets.max),
    reps: p.reps === null ? null : clamp(p.reps, L.reps.min, L.reps.max),
    holdSec:
      p.holdSec === null
        ? null
        : clamp(p.holdSec, L.holdSec.min, L.holdSec.max),
    restSec: clamp(p.restSec, L.restSec.min, L.restSec.max),
  };
}

/** How the set felt, in the person's own words. */
export type Effort = 'easy' | 'ok' | 'hard' | 'unsure';
export const EFFORTS: readonly Effort[] = ['easy', 'ok', 'hard', 'unsure'];

/** How a hold went besides the time on its clock (R23). */
export type HoldFacts = {
  /** Share of the hold seen well enough, 0..1 (null: not known). */
  seen: number | null;
  /** Time with a correction to make, ms. */
  faultMs: number;
  /** …one of them dangerous. */
  danger: boolean;
  /**
   * Time out of the position once the hold had begun, the pauses in the
   * middle of it included, ms.
   */
  outMs: number;
  /** Time the clock stood still, by reason (that one included), ms. */
  stops: HoldStops;
};

/** What one finished set left behind. */
export type SetResult = {
  counted: number;
  /**
   * Reps the screen had shown but the engine had not confirmed when the set
   * ended (ADR-0020): not counted, and said so.
   */
  unconfirmed: number;
  /** Reps seen well enough to comment on; 0 for a hand-logged set. */
  assessed: number;
  missed: Missed[];
  /** Assessed reps whose every check passed. */
  goodForm: number;
  /** `manual`: the person typed the number, nothing was measured. */
  source: 'camera' | 'manual';
  durationMs: number;
  heldMs: number | null;
  /** Null for reps, and for a set typed in that was held in one go. */
  hold: HoldFacts | null;
  /** Time the camera could not count or time, by reason, ms (R23). */
  blind: BlindTime;
  /** Time from one rep to the next, ms; null: a hold, or not measured. */
  repMs: number | null;
  mayMiss: number | null;
  avgTempo: { downMs: number; holdMs: number; upMs: number } | null;
  /** Tempo of every rep, to average over the whole workout. */
  tempos: Array<{ downMs: number; holdMs: number; upMs: number }>;
  correction: {
    text: string;
    id: string;
    severity: Severity | 'rom';
    count: number;
    /** Holds: the mean over the fault, and the text for another one. */
    mean?: { value: number; text: (value: number) => string };
  } | null;
  skipped: boolean;
};

/** A repetition was counted, or a position held for a second. */
export const didSomething = (r: {
  counted: number;
  heldMs: number | null;
}): boolean => r.counted > 0 || (r.heldMs ?? 0) >= 1000;

/**
 * A SetSession's final state → the set's result. `brokenMs`: time of the
 * pauses in the middle of a hold, which its own clock does not know of.
 */
export function setResult(
  state: SessionState,
  skipped = false,
  brokenMs = 0
): SetResult {
  const s: SetSummaryView | null = state.summary;
  const key = s?.mainCorrectionKey ?? null;
  return {
    counted: s?.confirmedReps ?? state.reps.confirmed,
    unconfirmed: s?.unconfirmedReps ?? 0,
    assessed:
      s?.assessedReps ?? state.repHistory.filter((r) => r.assessed).length,
    missed: s?.missed ?? [],
    source: 'camera',
    goodForm:
      s?.goodFormReps ?? state.repHistory.filter((r) => r.goodForm).length,
    durationMs: s?.durationMs ?? 0,
    // A hold cut off has no summary yet: the clock on the screen counts.
    heldMs: s?.heldMs ?? state.hold?.heldMs ?? null,
    hold: s?.hold
      ? { seen: s.heldSeen, ...s.hold, outMs: s.hold.outMs + brokenMs }
      : null,
    blind: s?.blind ?? {},
    repMs: s?.repMs ?? null,
    mayMiss: s?.mayMiss ?? null,
    avgTempo: s?.avgTempo ?? null,
    tempos: state.repHistory
      .map((r) => r.tempo)
      .filter((x): x is NonNullable<typeof x> => x !== null),
    correction:
      s?.mainCorrection && key ? { text: s.mainCorrection, ...key } : null,
    skipped,
  };
}

/**
 * A set typed in by the person (no camera). A hold longer than the longest
 * stretch without a pause (`stretchMs`) was not held in one go.
 */
export function manualResult(
  mode: 'rep' | 'hold',
  value: number,
  durationMs: number,
  paused: { ms: number; stretchMs: number } = { ms: 0, stretchMs: Infinity }
): SetResult {
  const broken =
    mode === 'hold' && value * 1000 >= paused.stretchMs + 1000 ? paused.ms : 0;
  return {
    counted: mode === 'rep' ? value : 0,
    unconfirmed: 0,
    assessed: 0,
    missed: [],
    goodForm: 0,
    source: 'manual',
    durationMs,
    heldMs: mode === 'hold' ? value * 1000 : null,
    hold: broken
      ? { seen: null, faultMs: 0, danger: false, outMs: broken, stops: {} }
      : null,
    blind: {},
    repMs: null,
    mayMiss: null,
    avgTempo: null,
    tempos: [],
    correction: null,
    skipped: false,
  };
}

export type SummarySet = {
  counted: number;
  assessed: number;
  goodForm: number;
  heldMs: number | null;
  hold: HoldFacts | null;
  blind: BlindTime;
  /** …all of it, ms. */
  blindMs: number;
  repMs: number | null;
  mayMiss: number | null;
  /** Reps with a fault the app only measures on trial. */
  unjudged: number;
  source: SetResult['source'];
  effort: Effort | null;
  /** Rest after this set: asked for and taken, ms (null: none followed). */
  restPlannedMs: number | null;
  restMs: number | null;
  /** Time paused during this set, ms. */
  pausedMs: number;
};

/** How the workout ended. */
export type WorkoutEnd = 'done' | 'early' | 'discomfort';

export type WorkoutSummary = {
  end: WorkoutEnd;
  sets: SummarySet[];
  counted: number;
  /** Shown on the screen, never confirmed, so not counted. */
  unconfirmed: number;
  assessed: number;
  missed: Missed[];
  /** False: this exercise is counted and measured, never judged. */
  graded: boolean;
  source: SetResult['source'];
  goodForm: number;
  heldMs: number | null;
  avgTempo: { downMs: number; holdMs: number; upMs: number } | null;
  /** The one correction that matters most over the workout (with a number). */
  correction: string | null;
  /** Holds: how long it lasted, over all the sets, seconds. */
  correctionSec: number | null;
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
  rest: {
    remainingMs: number;
    /** The planned rest with what was added to it. */
    totalMs: number;
    /** Rest taken so far. */
    elapsedMs: number;
    /** The time is up and the next set waits for the person's tap. */
    waiting: boolean;
  } | null;
  /** Paused: since when, why, and 3-2-1 once the person resumes. */
  pause: {
    reason: PauseReason;
    pausedMs: number;
    resuming: number | null;
  } | null;
  efforts: Array<Effort | null>;
  results: SetResult[];
  summary: WorkoutSummary | null;
};

/** `tap`: the person paused. `gap`: the page slept, so it paused itself. */
export type PauseReason = 'tap' | 'gap';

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
  mode: 'rep' | 'hold',
  extra: {
    end?: WorkoutEnd;
    graded?: boolean;
    efforts?: ReadonlyArray<Effort | null>;
    rests?: ReadonlyArray<{ plannedMs: number; ms: number }>;
    pausedMs?: readonly number[];
    /** Nothing done yet, e.g. pain before the first set: with a camera? */
    source?: SetResult['source'];
  } = {}
): WorkoutSummary {
  const tempos = results.flatMap((r) => r.tempos);
  const byId = new Map<
    string,
    {
      severity: Severity | 'rom';
      count: number;
      sets: number;
      text: string;
      /** Holds: value × time, to join the sets as their times are (R23). */
      sum: number;
    }
  >();
  for (const r of results) {
    const c = r.correction;
    if (!c) continue;
    const cur = byId.get(c.id);
    const count = (cur?.count ?? 0) + c.count;
    const sum = (cur?.sum ?? 0) + (c.mean?.value ?? 0) * c.count;
    byId.set(c.id, {
      severity: c.severity,
      count,
      sets: (cur?.sets ?? 0) + 1,
      // The latest set's text carries the latest measured number; a hold's
      // number is the mean over the seconds that are said with it.
      text: c.mean && count > 0 ? c.mean.text(sum / count) : c.text,
      sum,
    });
  }
  let best: { key: number; text: string; count: number } | null = null;
  for (const v of byId.values()) {
    const key = RANK[v.severity] * 1e6 + v.sets * 1e3 + v.count;
    if (!best || key > best.key) best = { key, text: v.text, count: v.count };
  }
  const avg = (k: 'downMs' | 'holdMs' | 'upMs') =>
    mean(tempos.map((x) => x[k]))!;
  return {
    end: extra.end ?? 'done',
    sets: results.map((r, i) => ({
      counted: r.counted,
      assessed: r.assessed,
      goodForm: r.goodForm,
      heldMs: r.heldMs,
      hold: r.hold,
      blind: r.blind,
      blindMs: totalMs(r.blind),
      repMs: r.repMs,
      mayMiss: r.mayMiss,
      unjudged: r.missed.reduce((a, m) => a + (m.aspect ? m.n : 0), 0),
      source: r.source,
      effort: extra.efforts?.[i] ?? null,
      restPlannedMs: extra.rests?.[i]?.plannedMs ?? null,
      restMs: extra.rests?.[i]?.ms ?? null,
      pausedMs: extra.pausedMs?.[i] ?? 0,
    })),
    counted: results.reduce((a, r) => a + r.counted, 0),
    unconfirmed: results.reduce((a, r) => a + r.unconfirmed, 0),
    assessed: results.reduce((a, r) => a + r.assessed, 0),
    missed: mergeMissed(results.map((r) => r.missed)),
    graded: extra.graded ?? true,
    source: results.some((r) => r.source === 'manual')
      ? 'manual'
      : results.length > 0
        ? 'camera'
        : (extra.source ?? 'camera'),
    goodForm: results.reduce((a, r) => a + r.goodForm, 0),
    heldMs:
      mode === 'hold' ? results.reduce((a, r) => a + (r.heldMs ?? 0), 0) : null,
    avgTempo: tempos.length
      ? { downMs: avg('downMs'), holdMs: avg('holdMs'), upMs: avg('upMs') }
      : null,
    correction: best?.text ?? null,
    correctionSec: mode === 'hold' ? (best?.count ?? null) : null,
    durationMs: results.reduce((a, r) => a + r.durationMs, 0),
  };
}

export type TickOptions = {
  /**
   * Somebody is there to start the next set (seen by the camera). False: the
   * rest ends in waiting for a tap, no set starts in front of an empty room.
   * Default true.
   */
  attended?: boolean;
};

export class Workout {
  readonly plan: WorkoutPlan;
  private readonly mode: 'rep' | 'hold';
  private readonly graded: boolean;
  private step: WorkoutStep = 'setup';
  private setIndex = 0;
  private stepT = 0;
  private t = 0;
  /** Time of the last tick, to notice that the page slept. */
  private lastTick: number | null = null;
  private lastCountdown: number | null = null;
  private results: SetResult[] = [];
  private efforts: Array<Effort | null> = [];
  private rests: Array<{ plannedMs: number; ms: number }> = [];
  private paused: number[] = [];
  /** Set clock at the start of each pause of this set, ms. */
  private cuts: number[] = [];
  /** Rest added by the person, ms. */
  private extraRest = 0;
  private waiting = false;
  private pauseAt: { t: number; reason: PauseReason } | null = null;
  private resumeAt: number | null = null;
  private end: WorkoutEnd = 'done';
  /** Built once per change, so that a screen can compare it by identity. */
  private summed: WorkoutSummary | null = null;

  constructor(
    def: ExerciseDef,
    plan?: Partial<WorkoutPlan>,
    /** `manual`: no camera, the person types the numbers. */
    private readonly source: SetResult['source'] = 'camera'
  ) {
    this.mode = def.mode === 'hold' ? 'hold' : 'rep';
    this.graded = isGraded(def);
    this.plan = plan ? normalizePlan(def, plan) : defaultPlan(def);
  }

  private enter(step: WorkoutStep, t: number, cues: FlowCue[]): void {
    if (this.step === 'rest')
      this.rests.push({
        plannedMs: this.plan.restSec * 1000,
        ms: Math.max(0, t - this.stepT),
      });
    this.step = step;
    this.stepT = t;
    this.t = t;
    this.lastTick = t;
    this.waiting = false;
    this.extraRest = 0;
    this.cuts = [];
    this.pauseAt = null;
    this.resumeAt = null;
    if (step === 'countdown') {
      this.lastCountdown = 3;
      cues.push({ kind: 'countdown', n: 3 });
    } else {
      this.lastCountdown = null;
    }
    if (step === 'rest') cues.push({ kind: 'restStart' });
    // "Well done" needs something that was done.
    if (step === 'summary' && this.results.some(didSomething))
      cues.push({ kind: 'workoutDone' });
  }

  /**
   * Moves on from the current step: setup → precheck → countdown → set.
   * In rest it skips the rest; in countdown it starts the set now. A set
   * ends only through finishSet (it needs the set's result).
   */
  next(t: number): FlowCue[] {
    const cues: FlowCue[] = [];
    if (this.pauseAt) return cues;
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
    this.record(t, result);
    if (this.setIndex >= this.plan.sets) this.enter('summary', t, cues);
    else this.enter('rest', t, cues);
    return cues;
  }

  private record(t: number, result: SetResult): void {
    if (this.pauseAt) this.addPaused(t - this.pauseAt.t);
    this.results.push(result);
    this.efforts.push(null);
    this.setIndex++;
  }

  // ---- Rest: as long as the person needs ----

  /** "Nghỉ thêm": more rest, also when the time is already up. */
  extendRest(t: number, ms: number = REST_STEP_MS): void {
    if (this.step === 'countdown') {
      // Not ready after all: back to the rest that just ended.
      const last = this.rests.pop();
      if (!last || this.setIndex === 0) {
        if (last) this.rests.push(last);
        return;
      }
      this.step = 'rest';
      this.stepT = this.stepT - last.ms;
      this.lastCountdown = null;
      this.pauseAt = null;
      this.resumeAt = null;
      this.extraRest = 0;
    }
    if (this.step !== 'rest') return;
    this.t = Math.max(this.t, t);
    const rested = this.t - this.stepT;
    const total = this.restTotal();
    // Added to what is left, or counted from now when nothing is left.
    this.extraRest += rested > total ? rested - total + ms : ms;
    this.waiting = false;
    this.lastTick = this.t;
  }

  private restTotal(): number {
    return this.plan.restSec * 1000 + this.extraRest;
  }

  /** How a finished set felt (asked after it, never required). */
  rate(setIndex: number, effort: Effort | null): void {
    if (setIndex < 0 || setIndex >= this.results.length) return;
    this.efforts[setIndex] = effort;
    this.summed = null;
  }

  // ---- Pause ----

  pause(t: number, reason: PauseReason = 'tap'): void {
    if (this.pauseAt) {
      // Pausing again while 3-2-1 runs: stay paused.
      this.resumeAt = null;
      return;
    }
    if (this.step !== 'set' && this.step !== 'countdown') return;
    this.t = Math.max(this.t, t);
    this.pauseAt = { t: this.t, reason };
    this.cuts.push(this.setElapsed(this.t));
    this.resumeAt = null;
  }

  /**
   * Goes on after a pause: a set counts 3-2-1 first, so that the person can
   * get back in place; a countdown simply starts again.
   */
  resume(t: number): FlowCue[] {
    const cues: FlowCue[] = [];
    if (!this.pauseAt || this.resumeAt !== null) return cues;
    this.t = Math.max(this.t, t);
    this.lastTick = this.t;
    if (this.step === 'countdown') {
      this.pauseAt = null;
      this.enter('countdown', this.t, cues);
      return cues;
    }
    this.resumeAt = this.t;
    this.lastCountdown = 3;
    cues.push({ kind: 'countdown', n: 3 });
    return cues;
  }

  private addPaused(ms: number): void {
    this.paused[this.setIndex] = (this.paused[this.setIndex] ?? 0) + ms;
  }

  // ---- Ending ----

  /**
   * Ends the workout now and keeps what was done: `early` by choice,
   * `discomfort` when something hurts. `current` is what the set in progress
   * already has; no rest follows it.
   */
  endNow(t: number, end: WorkoutEnd, current?: SetResult): FlowCue[] {
    if (this.step === 'summary' || this.step === 'stopped') {
      // Said on the summary: the workout still ends on that.
      if (end === 'discomfort') this.end = end;
      this.summed = null;
      return [];
    }
    if (current && this.step === 'set') this.record(t, current);
    this.end = end;
    // No "well done" cue: nobody finished anything here.
    this.enter('summary', Math.max(this.t, t), []);
    return [];
  }

  /** Stop: back to choosing an exercise; nothing more happens. */
  stop(t: number): void {
    this.step = 'stopped';
    this.t = t;
    this.pauseAt = null;
    this.resumeAt = null;
  }

  /** Advances the timers: countdown numbers and the rest clock. */
  tick(t: number, { attended = true }: TickOptions = {}): FlowCue[] {
    const cues: FlowCue[] = [];
    const slept = this.lastTick !== null && t - this.lastTick > GAP_MS;
    this.lastTick = Math.max(this.lastTick ?? t, t);
    if (this.pauseAt) {
      this.t = Math.max(this.t, t);
      if (this.resumeAt === null) return cues;
      if (slept) {
        this.resumeAt = null;
        return cues;
      }
      const n = 3 - Math.floor((this.t - this.resumeAt) / COUNTDOWN_STEP_MS);
      if (n <= 0) {
        const ms = this.resumeAt + 3 * COUNTDOWN_STEP_MS - this.pauseAt.t;
        this.addPaused(ms);
        this.stepT += ms;
        this.pauseAt = null;
        this.resumeAt = null;
        this.lastCountdown = null;
      } else if (n !== this.lastCountdown) {
        this.lastCountdown = n;
        cues.push({ kind: 'countdown', n });
      }
      return cues;
    }
    if (slept && (this.step === 'set' || this.step === 'countdown')) {
      // The page slept: pause at the last moment it was awake.
      this.pause(this.t, 'gap');
      this.t = Math.max(this.t, t);
      return cues;
    }
    this.t = Math.max(this.t, t);
    const dt = this.t - this.stepT;
    if (this.step === 'countdown') {
      const n = 3 - Math.floor(dt / COUNTDOWN_STEP_MS);
      if (n <= 0) {
        cues.push({ kind: 'go' });
        this.enter('set', this.stepT + 3 * COUNTDOWN_STEP_MS, cues);
        this.t = Math.max(this.t, t);
        this.lastTick = this.t;
      } else if (n !== this.lastCountdown) {
        this.lastCountdown = n;
        cues.push({ kind: 'countdown', n });
      }
    } else if (this.step === 'rest' && !this.waiting) {
      const total = this.restTotal();
      if (dt < total) return cues;
      if (slept || !attended) {
        this.waiting = true;
        cues.push({ kind: 'restOver' });
        return cues;
      }
      cues.push({ kind: 'restOver' });
      this.enter('countdown', this.stepT + total, cues);
      this.t = Math.max(this.t, t);
      this.lastTick = this.t;
    }
    return cues;
  }

  /** Time the current step began (the set's clock starts here). */
  stepStart(): number {
    return this.stepT;
  }

  /** Time paused so far in the current set, ms: its clock runs without it. */
  get pausedMs(): number {
    return this.step === 'set' ? (this.paused[this.setIndex] ?? 0) : 0;
  }

  /** How long the current set has run at `t`, pauses left out, ms. */
  setElapsed(t: number): number {
    if (this.step !== 'set') return 0;
    // `stepT` already moved on by the pauses that are over.
    return Math.max(0, Math.min(t, this.pauseAt?.t ?? t) - this.stepT);
  }

  /**
   * The set's own clock at `t`: without the time it was paused, a pause that
   * still runs included.
   */
  setClock(t: number): number {
    const at = this.step === 'set' && this.pauseAt ? this.pauseAt.t : t;
    return Math.min(t, at) - this.pausedMs;
  }

  /** The longest stretch of the current set without a pause, ms. */
  longestStretch(t: number): number {
    const at = [0, ...this.cuts, this.setElapsed(t)];
    return Math.max(...at.slice(1).map((x, i) => x - at[i]!));
  }

  get isPaused(): boolean {
    return this.pauseAt !== null;
  }

  state(): WorkoutState {
    const dt = this.t - this.stepT;
    const restMs = this.restTotal();
    const p = this.pauseAt;
    return {
      step: this.step,
      setIndex: Math.min(this.setIndex, this.plan.sets - 1),
      plan: this.plan,
      countdown:
        this.step === 'countdown' && !p
          ? Math.max(1, 3 - Math.floor(dt / COUNTDOWN_STEP_MS))
          : null,
      rest:
        this.step === 'rest'
          ? {
              remainingMs: Math.max(0, restMs - dt),
              totalMs: restMs,
              elapsedMs: dt,
              waiting: this.waiting,
            }
          : null,
      pause: p
        ? {
            reason: p.reason,
            pausedMs: this.t - p.t,
            resuming:
              this.resumeAt === null
                ? null
                : Math.max(
                    1,
                    3 - Math.floor((this.t - this.resumeAt) / COUNTDOWN_STEP_MS)
                  ),
          }
        : null,
      efforts: [...this.efforts],
      results: [...this.results],
      summary: this.step === 'summary' ? this.sum() : null,
    };
  }

  private sum(): WorkoutSummary {
    return (this.summed ??= summarizeWorkout(this.results, this.mode, {
      end: this.end,
      graded: this.graded,
      efforts: this.efforts,
      rests: this.rests,
      pausedMs: this.paused,
      source: this.source,
    }));
  }
}
