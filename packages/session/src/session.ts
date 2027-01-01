/**
 * SetSession: the display state of one set (MS-1, ADR-0012).
 *
 * Input: the events and snapshot the exercise engine returns for each frame
 * (`ExerciseEngine.process` / `snapshot`), optionally the landmarks for real
 * units, and the set's target. Output: a plain object a screen only has to
 * draw. The session never changes what the engine counts: it reads events.
 */
import type {
  BodyArea,
  EngineEvent,
  EngineSnapshot,
  ExerciseDef,
  FormRule,
  Landmark,
  RepObservation,
  RepRecord,
  Severity,
} from '@gfe/core';
import {
  countUnseen,
  holdStop,
  MAX_FRAME_GAP_MS,
  ObservationTracker,
  SEVERITY_PENALTY,
  type HoldStop,
} from '@gfe/core';
import {
  bareCountLine,
  pickLine,
  renderLine,
  repContext,
  type CoachLine,
  type CoachLineDef,
  type CueMap,
  type LineContext,
  type SessionContent,
} from './coach';
import {
  BlindClock,
  groupMissed,
  HINT_AFTER_MS,
  HINT_MIN_MS,
  hintKind,
  hintText,
  isGraded,
  type BlindTime,
  type CoverageHint,
  type HoldStops,
  type Missed,
  type MissedReason,
} from './coverage';
import { fillSlots, formatNumber, formatSeconds, type Locale } from './format';
import { liftMs, slowdown, type Slowdown } from './slowdown';
import { RealUnits, trackedPoint } from './units';

/** Lowest frame rate the counter is validated for (G2/G6, ADR-0006). */
export const F_MIN = 7.5;
/** Frame rate is measured over this window, ms. */
export const FPS_WINDOW_MS = 2000;
/** Below F_MIN this long switches to timer mode, ms. */
export const LOW_FPS_MS = 2000;
/** A correction stays at least this long unless a safety one replaces it. */
export const CORRECTION_MIN_MS = 3000;
/** A form fault is "current" for this long after its event, ms. */
export const FAULT_FRESH_MS = 4000;
/** …in a hold, this long after it ended: it is told while it lasts (R23). */
export const HOLD_FAULT_FRESH_MS = 1000;
/** The measured number of a lasting fault is read again this often, ms. */
const FAULT_VALUE_MS = 1000;
/** No frame for this long is a page that slept, not a slow device, ms. */
const ASLEEP_MS = 3000;
/** Signal points kept for the trace, ms. */
export const SIGNAL_WINDOW_MS = 10_000;
/**
 * A shown number that is not confirmed yet is withdrawn after this long
 * without a sign of effort (ADR-0020 rule 5). 2800 ms: on the dev positive
 * clips a person reaches the middle of the next cycle at most 2200 ms after
 * a count and ends it at most 1867 ms later; plus one frame at the lowest
 * supported rate (133 ms) it stays under the 3 s of MVP criterion A6.
 */
export const HELD_PATIENCE_MS = 2800;
/** The neutral "counting again" note stays this long, ms (ADR-0020). */
export const WITHDRAW_NOTE_MS = 3000;

export type SessionOptions = {
  def: ExerciseDef;
  content: SessionContent;
  cues: CueMap;
  locale?: Locale;
  /** Rep target (default: the exercise's default reps; null = open set). */
  targetReps?: number | null;
  /** Hold target, ms (default: the exercise's default hold). */
  targetHoldMs?: number | null;
  /** Rest after the set, s (default: the exercise's default, else 60). */
  restSec?: number;
  /** The person's height for real units; null = % and seconds only. */
  heightCm?: number | null;
  /**
   * Show and speak the cycles the engine still holds (ADR-0020). Default
   * true: every current mode starts a set on the person's own action.
   * False: the shown number is the confirmed number.
   */
  showHeld?: boolean;
};

export type FrameUpdate = {
  t: number;
  /** A clock tick during camera transport silence, not a detection. */
  transportMissing?: boolean;
  events: readonly EngineEvent[];
  snapshot: EngineSnapshot;
  /** Raw landmarks of the frame (for real units), null when no person. */
  landmarks?: readonly Landmark[] | null;
  /** Frame width / height (default 9:16 portrait). */
  aspect?: number;
};

export type CheckItem = { id: string; label: string; ok: boolean };

/**
 * One line of a rep's score (docs/DESIGN.md §6.4): what the engine took off
 * and why, including faults it saw but does not voice (`shown: false`).
 */
export type Deduction = {
  id: string;
  label: string;
  points: number;
  severity: Severity | 'rom';
  shown: boolean;
};

/** Points the engine takes off per % of range below 100 (core metrics). */
export const ROM_POINTS_PER_PCT = 0.5;

export type RepView = {
  /** 1-based number among the confirmed reps of this set. */
  n: number;
  outcome: RepRecord['outcome'];
  score: number;
  romPct: number | null;
  durationMs: number;
  /** Lowering, bottom and lifting time, ms (null without 3 phases). */
  tempo: { downMs: number; holdMs: number; upMs: number } | null;
  liftMs: number;
  checks: CheckItem[];
  /**
   * The camera saw enough of the rep to comment on it (R21, ADR-0033). A rep
   * that was counted but not seen well enough is neither good nor bad.
   */
  assessed: boolean;
  /**
   * Why not: the body part not seen, the state of the picture, or a fault
   * the app measures but is not sure enough of to speak about (`unjudged`,
   * its rule): such a rep is not told to be wrong, nor called good (R23).
   */
  missing: BodyArea | null;
  reason: MissedReason;
  unjudged: string | null;
  /** Assessed, and every check passed (DESIGN §6.4). */
  goodForm: boolean;
  deductions: Deduction[];
  /** Real units (≈), null without height. */
  travelCm: number | null;
  liftSpeedCmS: number | null;
};

export type MovementPhase = 'top' | 'lowering' | 'bottom' | 'lifting' | 'hold';

export type Correction = {
  kind: 'safety' | 'form' | 'rom' | 'tempo';
  ruleId: string | null;
  severity: Severity;
  text: string;
  t: number;
};

export type SupportState = {
  /** Frames per second fed into the core, null until measurable. */
  fps: number | null;
  /** The count cannot be relied on now: a timer takes its place. */
  timerMode: boolean;
  reason: 'lowFps' | 'noisy' | null;
  /** Localized explanation when in timer mode. */
  message: string | null;
};

export type SetSummaryView = {
  confirmedReps: number;
  /** Engine outcome `valid` (not shown: see goodFormReps). */
  validReps: number;
  /** False: this exercise is counted and measured, never judged. */
  graded: boolean;
  /** Reps seen well enough to comment on (R21). */
  assessedReps: number;
  /** The other reps, by what was not seen; the largest group first. */
  missed: Missed[];
  /** Assessed reps whose every check passed (DESIGN §6.4). */
  goodFormReps: number;
  /** Holds: share of the hold seen well enough, 0..1 (null: not known). */
  heldSeen: number | null;
  /** Time the camera could not count or time, by reason, ms. */
  blind: BlindTime;
  /** Reps: time from one to the next in this set, ms (R24, `paceMs`). */
  repMs: number | null;
  /** …and how many the camera may have missed; null: none was counted. */
  mayMiss: number | null;
  /** Holds: how the time went besides `heldMs` (null for reps). */
  hold: {
    /** Time with a correction to make, ms. */
    faultMs: number;
    /** …one of them dangerous. */
    danger: boolean;
    /** Time out of the position once the hold had begun, ms. */
    outMs: number;
    /** Time the clock stood still, by reason (that one included), ms. */
    stops: HoldStops;
  } | null;
  durationMs: number;
  avgTempo: { downMs: number; holdMs: number; upMs: number } | null;
  avgLiftMs: number | null;
  avgScore: number | null;
  avgRomPct: number | null;
  heldMs: number | null;
  mainCorrection: string | null;
  /** What mainCorrection is about, to compare sets of a workout. */
  mainCorrectionKey: {
    id: string;
    severity: Severity | 'rom';
    count: number;
    /** Holds: the mean over the fault, and the text for another one. */
    mean?: { value: number; text: (value: number) => string };
  } | null;
  slowdown: Slowdown | null;
  timerMode: boolean;
  /**
   * Reps that were on the screen but not confirmed when the set ended
   * (ADR-0020 rule 7): not in `confirmedReps`.
   */
  unconfirmedReps: number;
};

export type SessionState = {
  status: 'ready' | 'counting' | 'done' | 'rest' | 'restOver';
  mode: 'rep' | 'hold';
  t: number;
  reps: {
    /** Reps the engine confirmed (summaries and targets use this). */
    confirmed: number;
    target: number | null;
    /** Confirmed reps to the target. */
    left: number | null;
    /**
     * The number on the screen and in the coach's count (ADR-0020):
     * confirmed reps plus the cycles still held. Never below `confirmed`.
     */
    shown: number;
    /** `shown - confirmed`: reps on the screen the engine has not confirmed. */
    held: number;
    /**
     * The shown number was taken back at `t` (from → to); set for
     * WITHDRAW_NOTE_MS so the screen can say so, in neutral words.
     */
    withdrawn: { t: number; from: number; to: number } | null;
  };
  hold: {
    heldMs: number;
    targetMs: number | null;
    holding: boolean;
    /** The set is on and the clock stands still. */
    stopped: boolean;
  } | null;
  phase: MovementPhase | null;
  lastRep: RepView | null;
  repHistory: RepView[];
  signal: {
    measure: string | null;
    /** Values with the ROM start/target the plot is scaled to. */
    points: Array<{ t: number; v: number }>;
    /** One mark per shown rep; `held`: not confirmed yet. */
    marks: Array<{ t: number; n: number; held?: boolean }>;
    pending: Array<{ startT: number; endT: number }>;
    rom: { start: number; target: number } | null;
  };
  slowdown: (Slowdown & { message: string | null }) | null;
  correction: Correction | null;
  /** What the camera cannot see now, and what to do; the last priority. */
  hint: CoverageHint | null;
  /** The line to show now (null: none, or its count was taken back). */
  coach: CoachLine | null;
  transcript: CoachLine[];
  support: SupportState;
  /** Elapsed time of the set (timer mode shows this), ms. */
  elapsedMs: number;
  posture: EngineSnapshot['posture'];
  pose: EngineSnapshot['pose'];
  summary: SetSummaryView | null;
  rest: { remainingMs: number; totalMs: number } | null;
};

/** Unit and limit of a rule, for "measured, aim for" text. */
function ruleLimit(
  rule: FormRule,
  value: number,
  locale: Locale
): { value: string; target: string } | null {
  const deg = (x: number) =>
    `${formatNumber(Math.abs(x), Number.isInteger(x) ? 0 : 1, locale)}°`;
  /** Never the same number on both sides: 12.3 is over 12, "12" is not. */
  const over = (x: number, max: number) => {
    const near = Math.round(Math.abs(x)) <= max;
    return deg(near ? Math.ceil(Math.abs(x) * 10) / 10 : Math.round(x));
  };
  const pct = (x: number) => `${formatNumber(x * 100, 0, locale)}%`;
  switch (rule.type) {
    case 'angleRange':
      if (rule.max !== undefined)
        return { value: over(value, rule.max), target: `≤ ${deg(rule.max)}` };
      if (rule.min !== undefined)
        return {
          value: deg(Math.round(value)),
          target: `≥ ${deg(rule.min)}`,
        };
      return null;
    case 'lineDeviation':
      return {
        value: over(value, rule.maxDeg),
        target: `≤ ${deg(rule.maxDeg)}`,
      };
    case 'symmetryDiff':
      return {
        value: over(value, rule.maxDiffDeg),
        target: `≤ ${deg(rule.maxDiffDeg)}`,
      };
    case 'velocity':
      return {
        value: `${formatNumber(Math.abs(value), 0, locale)}°/s`,
        target: `≤ ${formatNumber(rule.maxDegPerSec, 0, locale)}°/s`,
      };
    case 'relativeOffset':
      if (rule.min !== undefined)
        return { value: pct(value), target: `≥ ${pct(rule.min)}` };
      if (rule.max !== undefined)
        return { value: pct(value), target: `≤ ${pct(rule.max)}` };
      return null;
    case 'landmarkMissing':
      return null;
  }
}

const SEVERITY_RANK: Readonly<Record<Severity, number>> = {
  danger: 3,
  warn: 2,
  info: 1,
};

const mean = (xs: readonly number[]) =>
  xs.length === 0 ? null : xs.reduce((s, x) => s + x, 0) / xs.length;

export class SetSession {
  readonly def: ExerciseDef;
  private readonly content: SessionContent;
  private readonly cues: CueMap;
  private readonly locale: Locale;
  private readonly targetReps: number | null;
  private readonly targetHoldMs: number | null;
  private readonly restMs: number;
  private readonly rules: Map<string, FormRule>;
  /** Rules the screen may show (spoken rules, warn or danger). */
  private readonly shownRules: FormRule[];
  private readonly units: RealUnits;
  private readonly signalMeasure: string | null;
  /** What the camera saw; null until a caller hands over landmarks. */
  private seen: ObservationTracker | null = null;
  private live: RepObservation | null = null;
  private readonly graded: boolean;
  private hint: CoverageHint | null = null;
  /** Why the clock of a hold stood still, frame by frame, of late. */
  private stopReasons: CoverageHint[] = [];
  private hintSince: CoverageHint | null = null;

  private t = 0;
  private startT: number | null = null;
  private endT: number | null = null;
  private status: SessionState['status'] = 'ready';
  private confirmed: RepRecord[] = [];
  private views: RepView[] = [];
  /** The engine's own number: confirmed + held cycles (REP_PENDING). */
  private engineShown = 0;
  /** The number on the screen (ADR-0020), ≥ confirmed. */
  private shown = 0;
  /** Last sign of effort while an unconfirmed number is shown, ms. */
  private effortT = 0;
  /** Highest number spoken in this set (nothing is counted twice). */
  private spokenUpTo = 0;
  private withdrawn: { t: number; from: number; to: number } | null = null;
  private unconfirmedAtEnd = 0;
  private readonly showHeld: boolean;
  /** First phase of the rep sequence: the rest position. */
  private readonly restPhase: string | null;
  private pendingRanges: Array<{ startT: number; endT: number }> = [];
  private points: Array<{ t: number; v: number }> = [];
  private marks: Array<{ t: number; n: number }> = [];
  private lastSnapshot: EngineSnapshot | null = null;
  private correction: Correction | null = null;
  private recentFaults = new Map<
    string,
    {
      t: number;
      /** What the screen shows, and since when. */
      value: number;
      valueT: number;
      /** What was measured last. */
      now: number;
      severity: Severity;
    }
  >();
  private faultCounts = new Map<string, number>();
  /** Holds: time of each fault and its value summed over it (R23). */
  private readonly holdFaults = new Map<string, { ms: number; sum: number }>();
  private faultMs = 0;
  private holdDanger = false;
  private lastHeldMs = 0;
  /** When the clock of a hold last ran. */
  private lastRunT = 0;
  private forgivenMs = 0;
  private stops: HoldStops = {};
  /** The same before the hold first began: getting into position. */
  private entry: HoldStops = {};
  private outMs = 0;
  /** Time in which nothing could be counted or timed (R23). */
  private blind = new BlindClock();
  private stop: HoldStop | null = null;
  /** …and what the last frame alone says. */
  private stopNow: HoldStop | null = null;
  private lastFrameT: number | null = null;
  /** The depth of the last rep was in view, so it may be commented on. */
  private romSeen = true;
  private transcript: CoachLine[] = [];
  private slow: Slowdown | null = null;
  private frameTimes: number[] = [];
  private lowSince: number | null = null;
  private okSince: number | null = null;
  /** The last rate that was too low: what the message speaks of. */
  private lowFps = 0;
  private timerReason: SupportState['reason'] = null;
  private holdHalfSaid = false;
  private restStart: number | null = null;

  constructor(opts: SessionOptions) {
    this.def = opts.def;
    this.content = opts.content;
    this.cues = opts.cues;
    this.locale = opts.locale ?? 'vi';
    const d = opts.def.defaults;
    this.targetReps =
      opts.def.mode === 'rep'
        ? opts.targetReps === undefined
          ? (d.reps ?? null)
          : opts.targetReps
        : null;
    this.targetHoldMs =
      opts.def.mode === 'hold'
        ? opts.targetHoldMs === undefined
          ? d.holdSec !== undefined
            ? d.holdSec * 1000
            : null
          : opts.targetHoldMs
        : null;
    this.restMs = (opts.restSec ?? d.restSec ?? 60) * 1000;
    this.rules = new Map(opts.def.formRules.map((r) => [r.id, r]));
    this.shownRules = opts.def.formRules.filter(
      (r) => r.speak !== false && r.severity !== 'info'
    );
    this.units = new RealUnits(opts.heightCm ?? null, trackedPoint(opts.def));
    this.signalMeasure = opts.def.rom?.angle ?? null;
    this.showHeld = opts.showHeld ?? true;
    this.restPhase = opts.def.repSequence?.[0] ?? null;
    this.graded = isGraded(opts.def);
  }

  private cue(concept: string): string {
    return this.cues[concept]?.[this.locale] ?? concept;
  }

  private say(
    context: LineContext,
    t: number,
    slots: { n?: number; left?: number; cue?: string },
    rep: number | null
  ): void {
    this.sayDef(
      pickLine(this.content, context, rep ?? this.transcript.length),
      t,
      slots,
      rep
    );
  }

  private sayDef(
    def: CoachLineDef,
    t: number,
    slots: { n?: number; left?: number; cue?: string },
    rep: number | null
  ): void {
    this.transcript.push({
      id: def.id,
      text: renderLine(def, this.locale, slots),
      priority: def.priority,
      t,
      rep,
    });
  }

  /** Feeds one frame's engine output. Returns the new state. */
  update(u: FrameUpdate): SessionState {
    this.t = u.t;
    this.lastSnapshot = u.snapshot;
    if (
      this.status === 'done' ||
      this.status === 'rest' ||
      this.status === 'restOver'
    ) {
      return this.state();
    }
    if (u.snapshot.armed && this.startT === null) {
      this.startT = u.t;
      this.status = 'counting';
    }
    if (u.transportMissing) this.frameTimes = [];
    else this.trackFps(u.t);
    this.units.add(u.t, u.landmarks ?? null, u.aspect ?? 9 / 16);
    if (!u.transportMissing) this.trackSignal(u.t, u.snapshot);
    // Before the events: a rep of this frame asks what was seen of it.
    if (u.landmarks !== undefined) {
      this.seen ??= new ObservationTracker(this.def);
      this.seen.update(u.t, u.landmarks, u.snapshot, u.aspect ?? 9 / 16);
      this.live = this.seen.live();
    }

    let newReps = 0;
    let safetySaid = false;
    // ADR-0020: `raised` = an engine event of this frame may lift the shown
    // number; `effort` = the person is visibly still exercising.
    let raised = false;
    let effort = false;
    for (const e of u.events) {
      switch (e.type) {
        case 'REP_DONE':
          this.onRep(e.rep);
          newReps++;
          raised = true;
          effort = true;
          break;
        case 'REP_PENDING':
          this.engineShown = e.shown;
          this.pendingRanges.push({ startT: e.startT, endT: e.endT });
          raised = true;
          effort = true;
          break;
        case 'REP_CANCELLED':
          // The engine dropped its held cycles. The shown number is not
          // taken back here: only patience does that (ADR-0020 rule 4).
          this.engineShown = e.shown;
          this.pendingRanges = [];
          break;
        case 'PHASE':
          // Reached the middle of a next cycle (e.g. the bottom).
          if (this.restPhase !== null && e.phase !== this.restPhase)
            effort = true;
          break;
        case 'FORM_FAULT':
          // A hold tells its faults anew after the "go" (engine `arm`).
          if (this.def.mode === 'hold' && !u.snapshot.armed) break;
          if (this.onFault(e)) safetySaid = true;
          break;
        case 'SIGNAL_TOO_NOISY':
          this.enterTimer('noisy');
          break;
        case 'HOLD_TARGET':
          this.say('holdDone', e.t, {}, null);
          break;
        default:
          break;
      }
    }
    this.afterEvents(u.t, newReps, raised, effort, safetySaid);
    this.trackStop(u.snapshot, u.landmarks, u.aspect ?? 9 / 16);
    this.trackActiveFaults(u);
    if (this.def.mode === 'hold') this.checkHoldHalf(u.t, u.snapshot);
    this.updateCorrection(u.t);
    this.updateHint(u.t, u.snapshot);
    return this.state();
  }

  /** Only a reason that lasts is worth a hint, and a hint must be readable. */
  private updateHint(t: number, snap: EngineSnapshot): void {
    const kind =
      (this.seen === null
        ? null
        : hintKind(snap, this.live, this.stop, this.stopNow)) ??
      (this.stop === 'posture' ? 'stopped' : this.stop);
    const text =
      kind &&
      hintText(
        kind,
        this.def.camera.view,
        this.content.coverage,
        this.locale,
        this.def.id,
        this.stop !== null
      );
    const now = kind !== null && text !== null ? { kind, text, t } : null;
    if (this.stop !== null && now && this.startT !== null) {
      this.updateStopHint(now);
      return;
    }
    // The clock runs again: what said that it stands still goes at once.
    if (this.stopReasons.length > 0) this.hint = null;
    this.stopReasons = [];
    if (now === null) this.hintSince = null;
    else if (this.hintSince?.text !== now.text) this.hintSince = now;
    const due =
      this.hintSince !== null &&
      t - this.hintSince.t >= HINT_AFTER_MS &&
      this.startT !== null;
    const cur = this.hint;
    if (due && cur?.text === this.hintSince!.text) return;
    if (cur && t - cur.t < HINT_MIN_MS) return;
    this.hint = due ? { ...this.hintSince!, t } : null;
  }

  /**
   * R24: a clock that stands still always says why, from the first frame on:
   * the engine has waited long enough before it stopped it. With two reasons
   * by turns (the feet hidden in some of the frames, the knees on the floor
   * in all) neither may last, so the more frequent one of late is said, and
   * stays long enough to be read as long as it is among them.
   */
  private updateStopHint(now: CoverageHint): void {
    const { t } = now;
    const cur = this.stopReasons.length > 0 ? this.hint : null;
    this.hintSince = null;
    this.stopReasons.push(now);
    while (this.stopReasons[0]!.t < t - HINT_MIN_MS) this.stopReasons.shift();
    if (!cur) {
      this.hint = now;
      return;
    }
    const lately = this.stopReasons.filter((x) => x.text === cur.text);
    const holds = t - (lately.at(-1)?.t ?? -Infinity) < HINT_AFTER_MS;
    if (holds && t - cur.t < HINT_MIN_MS) return;
    const n = new Map<string, number>();
    for (const { text } of this.stopReasons)
      n.set(text, (n.get(text) ?? 0) + 1);
    const most = this.stopReasons.reduce((a, b) =>
      n.get(b.text)! > n.get(a.text)! ? b : a
    );
    if (n.get(most.text)! > lately.length) this.hint = { ...most, t };
  }

  /**
   * R23: why the clock of a hold stands still in this frame (null: it runs,
   * or is not to run yet). While the engine makes up its mind, the last
   * reason stands.
   */
  private trackStop(
    snap: EngineSnapshot,
    lm: readonly Landmark[] | null | undefined,
    aspect: number
  ): void {
    if (this.def.mode !== 'hold' || !snap.armed || snap.hold.holding) {
      this.stop = null;
      this.stopNow = null;
      return;
    }
    this.stopNow =
      lm === undefined ? 'posture' : holdStop(this.def, lm, snap, aspect);
    if (this.stopNow === null) this.blind.seen();
    else this.stop = this.stopNow;
  }

  private dangerActive(snap: EngineSnapshot): boolean {
    return snap.activeFaults.some(
      (id) => this.rules.get(id)?.severity === 'danger'
    );
  }

  /**
   * R23: a fault is news when it starts, but the screen keeps its correction
   * for as long as it lasts (it used to go after FAULT_FRESH_MS), and a hold
   * adds up how long that was: it has no reps to count faults on.
   */
  private trackActiveFaults(u: FrameUpdate): void {
    const { t, snapshot: snap } = u;
    const step = this.lastFrameT === null ? 0 : t - this.lastFrameT;
    const dt = Math.min(step, MAX_FRAME_GAP_MS);
    this.lastFrameT = t;
    const hold = this.def.mode === 'hold' && snap.armed;
    let any = false;
    for (const id of snap.activeFaults) {
      const rule = this.rules.get(id);
      if (!rule || rule.speak === false || rule.severity === 'info') continue;
      any = true;
      const known = this.recentFaults.get(id);
      const value = snap.faultValues?.[id] ?? known?.value;
      if (value === undefined) continue;
      if (hold) {
        const f = this.holdFaults.get(id) ?? { ms: 0, sum: 0 };
        this.holdFaults.set(id, { ms: f.ms + dt, sum: f.sum + value * dt });
        // Read once a second: a number that changes 30 times cannot be read.
        const stale = !known || t - known.valueT >= FAULT_VALUE_MS;
        this.recentFaults.set(id, {
          t,
          value: stale ? value : known.value,
          valueT: stale ? t : known.valueT,
          now: value,
          severity: rule.severity,
        });
      } else if (known) known.t = t;
    }
    if (!hold) {
      if (this.def.mode === 'rep' && snap.armed) this.trackBlind(step, dt, u);
      return;
    }
    if (any) this.faultMs += dt;
    if (this.dangerActive(snap)) this.holdDanger = true;
    // Until the hold has begun, nobody has left it (R23): the time to get
    // down on the floor is no break, unless nothing ever followed it.
    const begun = snap.hold.heldMs > 0;
    const stood = (why: keyof HoldStops, ms: number) => {
      const to =
        begun || (why !== 'posture' && why !== 'person')
          ? this.stops
          : this.entry;
      if (ms > 0) to[why] = (to[why] ?? 0) + ms;
      if (why === 'posture') {
        if (begun) this.outMs += ms;
        this.blind.seen();
      } else if (to === this.stops) this.blind.add(why, ms, t);
    };
    // The engine forgives a short break; one that lasts began with it.
    const still = snap.hold.heldMs === this.lastHeldMs;
    this.lastHeldMs = snap.hold.heldMs;
    if (!still) this.lastRunT = t;
    if (this.stop !== null) stood(this.stop, dt + this.forgivenMs);
    this.forgivenMs =
      this.stop === null && still && snap.hold.holding
        ? this.forgivenMs + dt
        : 0;
    // The clock takes no more than this from one frame to the next. Longer
    // than ASLEEP_MS is a page that slept, not a slow one.
    if (this.stop !== 'person' && step < ASLEEP_MS) stood('slow', step - dt);
    if (this.stop === null) this.blind.seen();
  }

  /**
   * R23: time of a set of reps in which the count could not be relied on,
   * by reason. A count that falls short because of the camera is not the
   * person's, so the summary and the advice have to know.
   */
  private trackBlind(step: number, dt: number, u: FrameUpdate): void {
    const { snapshot: snap, landmarks: lm } = u;
    let why: keyof BlindTime | null = null;
    if (u.transportMissing) why = 'person';
    else if (this.timerReason === 'noisy') why = 'noisy';
    // Also before the timer takes over: it waits to be sure.
    else if (this.timerReason !== null || this.lowSince !== null) why = 'slow';
    else if (snap.pose === 'lost') why = 'person';
    else if (snap.viewMismatch !== null) why = 'view';
    else if (lm) why = countUnseen(this.def, lm, snap, u.aspect ?? 9 / 16);
    if (why !== 'person' && step < ASLEEP_MS)
      this.blind.add('slow', step - dt, u.t - dt);
    if (why !== null) this.blind.add(why, dt, u.t);
    else this.blind.seen();
  }

  private trackFps(t: number): void {
    this.frameTimes.push(t);
    while (
      this.frameTimes.length > 0 &&
      this.frameTimes[0]! < t - FPS_WINDOW_MS
    ) {
      this.frameTimes.shift();
    }
    const fps = this.fps();
    if (fps !== null && fps < F_MIN && this.status === 'counting') {
      this.okSince = null;
      this.lowFps = fps;
      this.lowSince ??= t;
      if (t - this.lowSince >= LOW_FPS_MS) this.enterTimer('lowFps');
    } else {
      this.lowSince = null;
      // Fast enough again for as long as it took to give up counting: the
      // count is back, and the summary says how long it was away (R23).
      this.okSince ??= t;
      if (this.timerReason === 'lowFps' && t - this.okSince >= LOW_FPS_MS)
        this.timerReason = null;
    }
  }

  private fps(): number | null {
    const n = this.frameTimes.length;
    if (n < 2) return null;
    const span = this.frameTimes[n - 1]! - this.frameTimes[0]!;
    if (span < FPS_WINDOW_MS * 0.75) return null;
    return ((n - 1) * 1000) / span;
  }

  private enterTimer(reason: 'lowFps' | 'noisy'): void {
    // Too shaky is for good, so it takes the place of too slow.
    if (this.def.mode !== 'rep' || this.timerReason === 'noisy') return;
    this.timerReason = reason;
  }

  private trackSignal(t: number, snap: EngineSnapshot): void {
    if (!this.signalMeasure) return;
    const v = snap.angles[this.signalMeasure];
    if (v === undefined || v === null || !Number.isFinite(v)) return;
    this.points.push({ t, v });
    const cut = t - SIGNAL_WINDOW_MS;
    let drop = 0;
    while (drop < this.points.length && this.points[drop]!.t < cut) drop++;
    if (drop > 0) this.points = this.points.slice(drop);
    this.marks = this.marks.filter((m) => m.t >= cut);
    this.pendingRanges = this.pendingRanges.filter((p) => p.endT >= cut);
  }

  private onRep(rep: RepRecord): void {
    this.confirmed.push(rep);
    const n = this.confirmed.length;
    if (this.engineShown < n) this.engineShown = n;
    this.pendingRanges = this.pendingRanges.filter((p) => p.endT > rep.endT);
    this.marks.push({ t: rep.countT, n });
    // Callers without landmarks (event-only) are taken at their word.
    const seen = this.seen?.observe(rep.startT, rep.endT) ?? null;
    const seenWell = this.graded && (seen?.assessable ?? true);
    // A fault that is recorded but never told: its rule is not proven, so
    // the rep is neither corrected for it nor counted as good form.
    const told = (id: string) => this.shownRules.some((r) => r.id === id);
    const unjudged =
      seenWell && !rep.faults.some((f) => told(f.ruleId))
        ? (rep.faults[0]?.ruleId ?? null)
        : null;
    const assessed = seenWell && unjudged === null;
    this.romSeen =
      seen?.aspects.every((a) => a.id !== 'rom' || a.state === 'observable') ??
      true;
    // The summary corrects only what it says it could judge; something
    // dangerous is never left out.
    for (const f of rep.faults) {
      if (!assessed && f.severity !== 'danger') continue;
      this.faultCounts.set(f.ruleId, (this.faultCounts.get(f.ruleId) ?? 0) + 1);
    }
    const lift = liftMs(rep);
    const travel = this.units.travelCm(rep.startT, rep.endT);
    const faulted = new Set(rep.faults.map((f) => f.ruleId));
    const checks: CheckItem[] = [];
    if (this.def.rom && rep.romPct !== null) {
      checks.push({
        id: 'rom',
        label:
          this.locale === 'vi'
            ? `Đủ độ sâu (≥ ${this.def.rom.minPct}%)`
            : `Full range (≥ ${this.def.rom.minPct}%)`,
        ok: rep.romPct >= this.def.rom.minPct,
      });
    }
    for (const r of this.shownRules) {
      checks.push({
        id: r.id,
        label: this.cue(r.cueConcept),
        ok: !faulted.has(r.id),
      });
    }
    const deductions: Deduction[] = [];
    for (const f of rep.faults) {
      const points = SEVERITY_PENALTY[f.severity];
      if (points === 0) continue;
      const rule = this.rules.get(f.ruleId);
      deductions.push({
        id: f.ruleId,
        label: rule ? this.cue(rule.cueConcept) : f.ruleId,
        points,
        severity: f.severity,
        shown: this.shownRules.some((r) => r.id === f.ruleId),
      });
    }
    if (rep.romPct !== null && rep.romPct < 100) {
      deductions.push({
        id: 'rom',
        label:
          this.locale === 'vi'
            ? `Độ sâu ${formatNumber(rep.romPct, 0, this.locale)}% mức chuẩn`
            : `Depth ${formatNumber(rep.romPct, 0, this.locale)}% of standard`,
        points: (100 - rep.romPct) * ROM_POINTS_PER_PCT,
        severity: 'rom',
        shown: true,
      });
    }
    this.views.push({
      n,
      outcome: rep.outcome,
      score: rep.formScore,
      romPct: rep.romPct,
      durationMs: rep.durationMs,
      tempo: rep.tempo
        ? {
            downMs: rep.tempo.downMs,
            holdMs: rep.tempo.bottomMs,
            upMs: rep.tempo.upMs,
          }
        : null,
      liftMs: lift,
      checks,
      assessed,
      missing: seen?.missing ?? null,
      reason: unjudged === null ? (seen?.reason ?? 'observable') : 'unjudged',
      unjudged,
      goodForm: assessed && checks.every((c) => c.ok),
      deductions,
      travelCm: travel,
      liftSpeedCmS: travel === null ? null : travel / (lift / 1000),
    });
  }

  /**
   * The shown number, its count line and the slowdown after this frame's
   * events (ADR-0020 rules 1–6).
   */
  private afterEvents(
    t: number,
    newReps: number,
    raised: boolean,
    effort: boolean,
    safetySaid: boolean
  ): void {
    let slowingStarted = false;
    if (newReps > 0) {
      const was = this.slow?.active ?? false;
      this.slow = slowdown(this.confirmed);
      slowingStarted = !was && (this.slow?.active ?? false);
    }
    const n = this.confirmed.length;
    const before = this.shown;
    // Rule 1: up with the engine, never below the confirmed count.
    if (this.shown < n) this.shown = n;
    if (this.showHeld && raised && this.engineShown > this.shown)
      this.shown = this.engineShown;
    const increased = this.shown > before;
    if (increased || effort) this.effortT = t;
    // Counting again: the "taken back" note has done its job.
    if (increased) this.withdrawn = null;
    // Rule 5: an unconfirmed number with no sign of effort is taken back.
    if (!increased && this.shown > n && t - this.effortT >= HELD_PATIENCE_MS) {
      // ADR-0028: a number the person heard is corrected aloud, once per
      // withdrawal, in the words of the screen's note. A safety line of the
      // same frame takes its place.
      const heard = this.spokenUpTo > n;
      this.withdrawn = { t, from: this.shown, to: n };
      this.shown = n;
      this.spokenUpTo = Math.min(this.spokenUpTo, n);
      if (heard && !safetySaid) this.say('recount', t, {}, null);
      return;
    }
    // Rules 2–3: one count line when the shown number goes up, the newest
    // number only, never a number already spoken. A safety line of the same
    // frame takes its place.
    if (!increased || safetySaid || this.shown <= this.spokenUpTo) return;
    // The screen has said that the count cannot be relied on now.
    if (this.timerReason !== null) return;
    const d = this.shown;
    this.spokenUpTo = d;
    if (d > n) {
      // Still held: the number alone ("Một.").
      this.sayDef(bareCountLine(this.content), t, { n: d }, d);
      return;
    }
    const target = this.targetReps;
    const context = repContext(n, target, slowingStarted);
    const left = target === null ? undefined : Math.max(0, target - n);
    this.say(context, t, { n, left }, n);
  }

  /** Records a fault; says a safety line for danger. True if said. */
  private onFault(e: Extract<EngineEvent, { type: 'FORM_FAULT' }>): boolean {
    const rule = this.rules.get(e.ruleId);
    if (!rule || !e.announce || rule.speak === false) return false;
    this.recentFaults.set(e.ruleId, {
      t: e.t,
      value: e.value,
      valueT: e.t,
      now: e.value,
      severity: e.severity,
    });
    if (e.severity === 'danger') {
      this.say('safety', e.t, { cue: this.cue(e.cueConcept) }, null);
      return true;
    }
    return false;
  }

  private checkHoldHalf(t: number, snap: EngineSnapshot): void {
    if (this.holdHalfSaid || this.targetHoldMs === null) return;
    if (snap.hold.heldMs >= this.targetHoldMs / 2) {
      this.holdHalfSaid = true;
      this.say('holdHalf', t, {}, null);
    }
  }

  /** The one correction to show now: safety first, then form, ROM, tempo. */
  private candidate(t: number): Correction | null {
    let best: {
      id: string;
      f: { t: number; value: number; now: number; severity: Severity };
    } | null = null;
    const hold = this.def.mode === 'hold';
    const fresh = hold ? HOLD_FAULT_FRESH_MS : FAULT_FRESH_MS;
    const onScreen = this.correction?.ruleId;
    for (const [id, f] of this.recentFaults) {
      if (t - f.t > fresh || f.severity === 'info') continue;
      // A hold: a fault that is already over is not put up anew, when the
      // card of a greater one makes room (R23).
      if (hold && f.t !== t && id !== onScreen) continue;
      if (
        !best ||
        SEVERITY_RANK[f.severity] > SEVERITY_RANK[best.f.severity] ||
        (f.severity === best.f.severity && f.t > best.f.t)
      ) {
        best = { id, f };
      }
    }
    if (best) {
      const rule = this.rules.get(best.id)!;
      return {
        kind: best.f.severity === 'danger' ? 'safety' : 'form',
        // A new card starts with what is measured now.
        ruleId: best.id,
        severity: best.f.severity,
        text: this.faultText(
          rule,
          hold && best.id !== onScreen ? best.f.now : best.f.value
        ),
        t,
      };
    }
    const last = this.confirmed[this.confirmed.length - 1];
    if (!last) return null;
    const rom = this.def.rom;
    if (
      rom &&
      this.romSeen &&
      last.romPct !== null &&
      last.romPct < rom.minPct
    ) {
      return {
        kind: 'rom',
        ruleId: null,
        severity: 'warn',
        text: fillSlots(this.content.corrections.rom[this.locale], {
          value: `${formatNumber(last.romPct, 0, this.locale)}%`,
          target: `${rom.minPct}%`,
        }),
        t,
      };
    }
    if (last.durationMs < this.def.tempo.minRepMs) {
      return {
        kind: 'tempo',
        ruleId: null,
        severity: 'warn',
        text: fillSlots(this.content.corrections.tooFast[this.locale], {
          value: this.seconds(last.durationMs),
          target: this.seconds(this.def.tempo.minRepMs),
        }),
        t,
      };
    }
    return null;
  }

  private faultText(rule: FormRule, value: number): string {
    const cue = this.cue(rule.cueConcept);
    const lim = ruleLimit(rule, value, this.locale);
    if (!lim) return cue;
    return fillSlots(this.content.corrections.fault[this.locale], {
      cue,
      value: lim.value,
      target: lim.target,
    });
  }

  private seconds(ms: number): string {
    return `${formatSeconds(ms, this.locale)} ${this.locale === 'vi' ? 'giây' : 's'}`;
  }

  private updateCorrection(t: number): void {
    const next = this.candidate(t);
    const cur = this.correction;
    if (!next) {
      if (cur && t - cur.t >= CORRECTION_MIN_MS) this.correction = null;
      return;
    }
    if (!cur) {
      this.correction = next;
      return;
    }
    const sameIssue = cur.kind === next.kind && cur.ruleId === next.ruleId;
    if (sameIssue) {
      // Same issue: keep its start time, refresh the measured value.
      this.correction = { ...next, t: cur.t };
      return;
    }
    const safetyNow = next.kind === 'safety' && cur.kind !== 'safety';
    if (safetyNow || t - cur.t >= CORRECTION_MIN_MS) this.correction = next;
  }

  /** Ends the set at `t` (the summary appears) and starts the rest timer. */
  finish(t: number = this.t): SessionState {
    if (this.status === 'done' || this.status === 'rest') return this.state();
    this.t = t;
    this.endT = t;
    this.status = 'rest';
    this.restStart = t;
    // Rule 7: the summary is the confirmed count; what was shown beyond it
    // is reported apart.
    this.unconfirmedAtEnd = Math.max(0, this.shown - this.confirmed.length);
    this.shown = this.confirmed.length;
    this.withdrawn = null;
    return this.state();
  }

  /** Advances the clock without a frame (rest timer). */
  tick(t: number): SessionState {
    this.t = t;
    if (
      this.status === 'rest' &&
      this.restStart !== null &&
      t - this.restStart >= this.restMs
    ) {
      this.status = 'restOver';
    }
    return this.state();
  }

  private mainCorrection(): {
    text: string;
    key: NonNullable<SetSummaryView['mainCorrectionKey']>;
  } | null {
    let bestId: string | null = null;
    let bestKey = -1;
    // Holds count in seconds.
    const counts =
      this.def.mode === 'hold'
        ? new Map(
            [...this.holdFaults]
              .filter(([, f]) => f.ms > 0)
              .map(([id, f]) => [id, Math.max(1, Math.round(f.ms / 1000))])
          )
        : this.faultCounts;
    for (const [id, count] of counts) {
      const rule = this.rules.get(id);
      if (!rule || rule.speak === false || rule.severity === 'info') continue;
      const key = SEVERITY_RANK[rule.severity] * 1000 + count;
      if (key > bestKey) {
        bestKey = key;
        bestId = id;
      }
    }
    if (bestId) {
      const rule = this.rules.get(bestId)!;
      const held = this.holdFaults.get(bestId);
      // A hold: the mean over the fault, not what was read as it ended.
      const value = held
        ? held.sum / held.ms
        : this.recentFaults.get(bestId)?.value;
      return {
        text:
          value === undefined
            ? this.cue(rule.cueConcept)
            : this.faultText(rule, value),
        key: {
          id: bestId,
          severity: rule.severity,
          count: counts.get(bestId) ?? 0,
          ...(held && value !== undefined
            ? { mean: { value, text: (v) => this.faultText(rule, v) } }
            : {}),
        },
      };
    }
    const rom = this.def.rom;
    if (rom) {
      const judged = this.views.filter((v) => v.assessed);
      const short = judged.filter(
        (v) => v.romPct !== null && v.romPct < rom.minPct
      );
      if (short.length > 0 && short.length * 2 >= judged.length) {
        const avg = mean(short.map((r) => r.romPct!))!;
        return {
          text: fillSlots(this.content.corrections.rom[this.locale], {
            value: `${formatNumber(avg, 0, this.locale)}%`,
            target: `${rom.minPct}%`,
          }),
          key: { id: 'rom', severity: 'rom', count: short.length },
        };
      }
    }
    return null;
  }

  /** The least seen thing decides: a hold is judged on all of them. */
  private heldSeen(): number | null {
    if (this.def.mode !== 'hold' || !this.seen || this.startT === null)
      return null;
    const here = this.seen
      .observe(this.startT, this.endT ?? this.t)
      .aspects.filter((a) => a.here);
    return here.length ? Math.min(...here.map((a) => a.share)) : 0;
  }

  /**
   * R24: how long one rep takes this person now, the breath between two of
   * them included and the time without sight left out: the middle one of all
   * of them, the shorter of two. Nothing counted: the shortest that a rep
   * may be.
   */
  private paceMs(reps: readonly RepRecord[]): number {
    const each = reps
      .map(({ startT, endT }, i) => {
        const from = i > 0 ? reps[i - 1]!.endT : startT;
        return endT - from - this.blind.within({ from, to: endT });
      })
      .sort((a, b) => a - b);
    const mid = each[Math.floor((each.length - 1) / 2)] ?? 0;
    return Math.round(Math.max(mid, this.def.tempo.minRepMs));
  }

  private summary(): SetSummaryView {
    const reps = this.confirmed;
    const rounded = <T extends HoldStops | BlindTime>(x: T) =>
      Object.fromEntries(
        Object.entries(x).map(([k, ms]) => [k, Math.round(ms)])
      ) as T;
    // Never held at all: then all that kept the clock from running counts.
    const never = (this.lastSnapshot?.hold.heldMs ?? 0) === 0;
    const stops = rounded(
      never ? { ...this.stops, ...this.entry } : this.stops
    );
    const { posture, ...unseen } = stops;
    const tempos = this.views.map((v) => v.tempo).filter((x) => x !== null);
    const first = reps[0];
    const last = reps[reps.length - 1];
    const pace = this.def.mode === 'rep' ? this.paceMs(reps) : null;
    const durationMs =
      first && last
        ? last.endT - first.startT
        : this.startT !== null
          ? (this.endT ?? this.t) - this.startT
          : 0;
    return {
      confirmedReps: reps.length,
      validReps: reps.filter((r) => r.outcome === 'valid').length,
      graded: this.graded,
      assessedReps: this.views.filter((v) => v.assessed).length,
      missed: this.graded ? groupMissed(this.views) : [],
      goodFormReps: this.views.filter((v) => v.goodForm).length,
      heldSeen: this.heldSeen(),
      blind:
        this.def.mode === 'hold' && never
          ? unseen
          : rounded(this.blind.total(last?.endT ?? this.lastRunT)),
      repMs: pace,
      mayMiss:
        pace !== null && reps.length > 0 && this.startT !== null
          ? this.blind.mayMiss(
              reps,
              { from: this.startT, to: this.endT ?? this.t },
              pace
            )
          : null,
      hold:
        this.def.mode === 'hold'
          ? {
              faultMs: Math.round(this.faultMs),
              danger: this.holdDanger,
              outMs: never ? (posture ?? 0) : Math.round(this.outMs),
              stops,
            }
          : null,
      durationMs,
      avgTempo:
        tempos.length === 0
          ? null
          : {
              downMs: mean(tempos.map((x) => x.downMs))!,
              holdMs: mean(tempos.map((x) => x.holdMs))!,
              upMs: mean(tempos.map((x) => x.upMs))!,
            },
      avgLiftMs: mean(this.views.map((v) => v.liftMs)),
      // A score of reps nobody could judge would be an invented one.
      avgScore: this.graded
        ? mean(this.views.filter((v) => v.assessed).map((v) => v.score))
        : null,
      avgRomPct: mean(reps.map((r) => r.romPct).filter((x) => x !== null)),
      heldMs:
        this.def.mode === 'hold' ? (this.lastSnapshot?.hold.heldMs ?? 0) : null,
      ...(() => {
        const m = this.mainCorrection();
        return {
          mainCorrection: m?.text ?? null,
          mainCorrectionKey: m?.key ?? null,
        };
      })(),
      slowdown: this.slow,
      timerMode: this.timerReason !== null,
      unconfirmedReps: this.unconfirmedAtEnd,
    };
  }

  private phase(): MovementPhase | null {
    if (this.def.mode === 'hold')
      return this.lastSnapshot?.hold.holding ? 'hold' : null;
    const rom = this.def.rom;
    const n = this.points.length;
    if (!rom || n === 0) return null;
    const span = rom.start - rom.target;
    const p = (v: number) => (rom.start - v) / span;
    const cur = this.points[n - 1]!;
    const k = p(cur.v);
    if (k < 0.2) return 'top';
    if (k > 0.8) return 'bottom';
    let j = n - 1;
    while (j > 0 && cur.t - this.points[j]!.t < 150) j--;
    const dk = k - p(this.points[j]!.v);
    return dk >= 0 ? 'lowering' : 'lifting';
  }

  /**
   * The line on the coach strip: the last one, unless it counts a number
   * that was taken back since (ADR-0020 rule 5; the transcript keeps it).
   */
  private currentLine(shown: number): CoachLine | null {
    const last = this.transcript[this.transcript.length - 1] ?? null;
    if (last && last.rep !== null && last.rep > shown) return null;
    // A hold has no next rep to take the place of a warning that is over.
    if (
      last?.priority === 'safety' &&
      this.def.mode === 'hold' &&
      this.t - last.t >= CORRECTION_MIN_MS &&
      !(this.lastSnapshot && this.dangerActive(this.lastSnapshot))
    )
      return null;
    return last;
  }

  state(): SessionState {
    const snap = this.lastSnapshot;
    const n = this.confirmed.length;
    const target = this.targetReps;
    const timer = this.timerReason !== null;
    let message: string | null = null;
    if (this.timerReason === 'lowFps') {
      message = fillSlots(this.content.notices.lowFps[this.locale], {
        fps: formatNumber(this.lowFps, 1, this.locale),
        min: formatNumber(F_MIN, 1, this.locale),
      });
    } else if (this.timerReason === 'noisy') {
      message = this.content.notices.noisy[this.locale];
    }
    const slow = this.slow
      ? {
          ...this.slow,
          message: this.slow.active
            ? fillSlots(this.content.notices.slowing[this.locale], {
                current: this.seconds(this.slow.currentLiftMs),
                baseline: this.seconds(this.slow.baselineLiftMs),
              })
            : null,
        }
      : null;
    const ended =
      this.status === 'rest' ||
      this.status === 'restOver' ||
      this.status === 'done';
    const shown = ended ? n : Math.max(n, this.shown);
    const held = shown - n;
    const w = this.withdrawn;
    // Held reps on the trace: the last `held` cycles the engine still keeps.
    const k = Math.min(held, this.pendingRanges.length);
    const heldMarks =
      k === 0
        ? []
        : this.pendingRanges
            .slice(-k)
            .map((p, i) => ({ t: p.endT, n: n + i + 1, held: true }));
    return {
      status: this.status,
      mode: this.def.mode,
      t: this.t,
      reps: {
        confirmed: n,
        target,
        left: target === null ? null : Math.max(0, target - n),
        shown,
        held,
        withdrawn:
          !ended && w !== null && this.t - w.t < WITHDRAW_NOTE_MS ? w : null,
      },
      hold:
        this.def.mode === 'hold'
          ? {
              heldMs: snap?.hold.heldMs ?? 0,
              targetMs: this.targetHoldMs,
              holding: snap?.hold.holding ?? false,
              stopped: this.stop !== null,
            }
          : null,
      phase: ended ? null : this.phase(),
      lastRep: this.views[this.views.length - 1] ?? null,
      repHistory: [...this.views],
      signal: {
        measure: this.signalMeasure,
        points: [...this.points],
        marks: [...this.marks, ...heldMarks],
        pending: [...this.pendingRanges],
        rom: this.def.rom
          ? { start: this.def.rom.start, target: this.def.rom.target }
          : null,
      },
      slowdown: slow,
      correction: ended ? null : this.correction,
      hint: ended ? null : this.hint,
      coach: this.currentLine(shown),
      transcript: [...this.transcript],
      support: {
        fps: this.fps(),
        timerMode: timer,
        reason: this.timerReason,
        message,
      },
      elapsedMs: this.startT === null ? 0 : (this.endT ?? this.t) - this.startT,
      posture: snap?.posture ?? 'unknown',
      pose: snap?.pose ?? 'unknown',
      summary: ended ? this.summary() : null,
      rest:
        this.restStart !== null
          ? {
              remainingMs: Math.max(0, this.restMs - (this.t - this.restStart)),
              totalMs: this.restMs,
            }
          : null,
    };
  }
}
