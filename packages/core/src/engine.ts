/**
 * ExerciseEngine: PoseFrame stream in, exercise events out. Pure TypeScript,
 * deterministic for a given frame sequence, so fixtures can replay it on Node.
 */
import type {
  AngleDef,
  CameraView,
  CounterSignal,
  ExerciseDef,
  RepCountAt,
  RomDef,
  Severity,
} from './exercise';
import { BodyUnits } from './bodyUnits';
import {
  RepCounter,
  type BodyPosition,
  type CycleTrace,
  type EvidenceParams,
} from './counter';
import { NOISE_SETTLE_MS } from './noise';
import { FaultTracker, RuleEvaluator } from './formRules';
import { distance } from './geometry';
import { isSideless, resolvePoint, type Side } from './joints';
import {
  AngleMeter,
  estimateView,
  measureAngleOnSide,
  SideSelector,
  type AngleValues,
} from './measures';
import {
  repOutcome,
  romPercent,
  RunningStd,
  scoreRep,
  summarize,
  type HoldStats,
  type RepRecord,
  type SetSummary,
} from './metrics';
import { classifyPhase, PhaseDebouncer, phaseUnknown } from './phases';
import type { Landmark, PoseFrame, PoseSource } from './pose';
import {
  ExerciseBlockedError,
  sourceSupport,
  type SourceSupport,
} from './sources';
import {
  PostureGate,
  startMinRise,
  TravelMonitor,
  trunkRise,
  type GateState,
} from './posture';
import { LandmarkSmoother, type OneEuroParams } from './smoothing';
import { ViewMonitor } from './view';

export type EngineEvent =
  | { type: 'POSE_LOST'; t: number }
  | { type: 'POSE_FOUND'; t: number }
  | { type: 'POSTURE_OK'; t: number }
  | { type: 'POSTURE_LOST'; t: number }
  | { type: 'PHASE'; t: number; phase: string }
  | { type: 'REP_DONE'; t: number; rep: RepRecord }
  /**
   * R11 (QC-R10 "Quyết định PM" mục 3): a cycle was held as a possible
   * rep of a set that is not open yet. `shown` = counted reps + held
   * cycles, the number a screen may show provisionally; the held cycles
   * come out as REP_DONE when the set opens, or REP_CANCELLED.
   */
  | {
      type: 'REP_PENDING';
      t: number;
      held: number;
      shown: number;
      startT: number;
      endT: number;
    }
  /** R11: held cycles were dropped without counting (`shown` drops back). */
  | { type: 'REP_CANCELLED'; t: number; dropped: number; shown: number }
  | {
      type: 'FORM_FAULT';
      t: number;
      ruleId: string;
      severity: Severity;
      cueConcept: string;
      value: number;
      /** False inside the rule cooldown: recorded, but do not speak/show. */
      announce: boolean;
    }
  /** The camera sees the person from the wrong side for this exercise. */
  | {
      type: 'VIEW_MISMATCH';
      t: number;
      expected: CameraView;
      detected: CameraView;
    }
  | { type: 'VIEW_OK'; t: number }
  /**
   * R09 (QC-R08 "Bổ sung" mục 4): the counter signal's jitter, measured
   * in the start posture, is above half the ROM span (R10: the jitter
   * itself, whatever k; ADR-0010), so reps cannot be told from noise on
   * this phone. Counting goes on at that limit; the app
   * switches to timer mode (runtime controller, R10). Once per signal.
   */
  | {
      type: 'SIGNAL_TOO_NOISY';
      t: number;
      measure: string;
      /** Peak-to-peak jitter measured in the start posture (noise.ts). */
      jitter: number;
      limit: number;
    }
  | { type: 'HOLD_START'; t: number }
  | { type: 'HOLD_BREAK'; t: number; heldMs: number }
  | { type: 'HOLD_TARGET'; t: number; heldMs: number };

export type EngineEventType = EngineEvent['type'];

export type EngineOptions = {
  /** One Euro parameters, or false to disable smoothing (default on). */
  smoothing?: OneEuroParams | false;
  /** Emits HOLD_TARGET when reached (default: def.defaults.holdSec). */
  targetHoldMs?: number;
  /** No usable pose for this long → POSE_LOST (default 500 ms). */
  poseLostAfterMs?: number;
  /** Posture failing this long abandons a rep in progress (default 3000). */
  abandonRepAfterMs?: number;
  /**
   * Pose source the frames will come from (R09, sources.ts). The exercise is
   * adapted to its joints (fallbacks, rules off); the constructor throws
   * ExerciseBlockedError when it cannot run there. Default `mediapipe` (all
   * 33 joints); a frame from a source that would change the exercise then
   * throws, so a caller can never run it silently wrong.
   */
  source?: PoseSource;
  /** Noise multiplier k of the counter (default NOISE_K; for evaluation). */
  noiseK?: number;
  /**
   * Counting allowed from the first frame (default true; ADR-0009). The
   * workout player builds the engine disarmed and calls `arm()` on the
   * coach's "go"; tools and the demo count from the start.
   */
  armed?: boolean;
  /** Set opening evidence of the counter (default EVIDENCE; evaluation). */
  evidence?: Partial<EvidenceParams>;
  /** Diagnosis only (tools): every cycle the counter's set gate sees. */
  onCycle?: (c: CycleTrace) => void;
  /**
   * Start pose of the counter (ADR-0021), for evaluation: the smallest
   * trunk rise at the top of a held cycle, or null to switch the check
   * off. Default: the posture family's (`startMinRise`).
   */
  startMinRise?: number | null;
};

export type EngineSnapshot = {
  t: number;
  pose: 'unknown' | 'ok' | 'lost';
  posture: GateState;
  phase: string | null;
  view: CameraView | null;
  /** Wrong camera view currently detected (see VIEW_MISMATCH), or null. */
  viewMismatch: CameraView | null;
  /**
   * That view turned up just after the clock of a hold ran: it is the body
   * that went out of position, not the phone (R24).
   */
  bodyMoved: boolean;
  angles: AngleValues;
  /** `partial` = counted but short of the ROM target (ADR-0004 §3). */
  reps: { total: number; valid: number; partial: number };
  lastRep: RepRecord | null;
  hold: { holding: boolean; heldMs: number; breaks: number };
  activeFaults: string[];
  /** Latest measured value of each active fault, by rule id. */
  faultValues?: Readonly<Record<string, number>>;
  /** Counting allowed (ADR-0009). */
  armed: boolean;
};

/** Joints whose visibility decides whether a person is in view at all. */
const PRESENCE_JOINTS = [11, 12, 23, 24];

/** A fallback/primary counter signal must be preferred this long to switch. */
const SIGNAL_SWITCH_MS = 300;

/**
 * Frames kept for a decision taken late (R09): the posture gate accepts a
 * posture okAfterMs after it started to pass, and the camera view settles
 * about 1.5–2 s after it changed; the counter then reads the frames those
 * decisions were made on, so a first rep that started meanwhile is not cut.
 */
const REPLAY_MS = 3000;
/**
 * Counting waits until the camera view rests on a full window of evidence
 * (ViewMonitor.confirmed), or the gate has been ok this long when the view
 * stays undecided (oblique camera): a movement seen from a view the
 * exercise does not support is never counted before the mismatch is known.
 */
const VIEW_WAIT_MS = 2000;

/** One frame as the counter needs it again for a late decision. */
type CounterFrame = {
  t: number;
  lm: readonly Landmark[];
  aspect: number;
  angles: AngleValues;
};

/** Angles within this many degrees of the deepest point count as "bottom". */
const BOTTOM_BAND_DEG = 5;

/**
 * Mid-hip x, torso length and mid-hip / mid-shoulder y, aspect-correct (for
 * `counter.maxHipDrift` and the cycle drops).
 */
function hipPosition(
  lm: readonly Landmark[],
  aspect: number
): BodyPosition | null {
  const ls = lm[11];
  const rs = lm[12];
  const lh = lm[23];
  const rh = lm[24];
  if (!ls || !rs || !lh || !rh) return null;
  const x = ((lh.x + rh.x) / 2) * aspect;
  const hy = (lh.y + rh.y) / 2;
  const torso = Math.hypot(
    ((ls.x + rs.x) / 2) * aspect - x,
    (ls.y + rs.y) / 2 - hy
  );
  return torso > 0
    ? { x, torso, hipY: hy, shoulderY: (ls.y + rs.y) / 2 }
    : null;
}

/** Appends `f`, keeping REPLAY_MS of frames. */
function keep(buf: CounterFrame[], f: CounterFrame): void {
  buf.push(f);
  while (buf.length && f.t - buf[0]!.t > REPLAY_MS) buf.shift();
}

function personPresent(lm: readonly Landmark[]): boolean {
  return PRESENCE_JOINTS.some((i) => (lm[i]?.v ?? 0) >= 0.1);
}

class RepTracker {
  private idx = -1;
  private moveStart: number | null = null;
  private enterT: number[] = [];
  private leftBottom: number | null = null;
  private extreme: number | null = null;
  private extremeL: number | null = null;
  private extremeR: number | null = null;
  private faults = new Map<string, Severity>();
  private samples: Array<{ t: number; v: number }> = [];
  private count = 0;
  /** `peak` mode: the rep counted at the peak, finished at cycle end. */
  private counted: RepRecord | null = null;

  constructor(
    private readonly seq: readonly string[],
    private readonly minRepMs: number,
    private readonly maxRepMs: number | undefined,
    private readonly rom: RomDef | undefined,
    private readonly romAngle: AngleDef | undefined,
    private readonly minVis: number,
    private readonly countAt: RepCountAt = 'cycleEnd'
  ) {}

  get moving(): boolean {
    return this.idx >= 0 && this.moveStart !== null;
  }

  private resetRep(): void {
    this.moveStart = null;
    this.enterT = [];
    this.leftBottom = null;
    this.extreme = null;
    this.extremeL = null;
    this.extremeR = null;
    this.faults.clear();
    this.samples = [];
    this.counted = null;
  }

  abandon(): void {
    this.idx = -1;
    this.resetRep();
  }

  addFault(id: string, severity: Severity): void {
    if (this.moving) this.faults.set(id, severity);
  }

  private better(a: number | null, b: number): number {
    if (a === null) return b;
    const decreasing = this.rom!.target < this.rom!.start;
    return decreasing ? Math.min(a, b) : Math.max(a, b);
  }

  private trackRom(
    t: number,
    angles: AngleValues,
    lm: readonly Landmark[],
    aspect: number
  ) {
    if (!this.rom) return;
    const v = angles[this.rom.angle];
    if (v !== undefined && !Number.isNaN(v)) {
      this.extreme = this.better(this.extreme, v);
      this.samples.push({ t, v });
    }
    const def = this.romAngle;
    if (def && def.points.some((p) => isSideless(p))) {
      const l = measureAngleOnSide(def, lm, 'left', aspect, this.minVis);
      const r = measureAngleOnSide(def, lm, 'right', aspect, this.minVis);
      if (!Number.isNaN(l)) this.extremeL = this.better(this.extremeL, l);
      if (!Number.isNaN(r)) this.extremeR = this.better(this.extremeR, r);
    }
  }

  update(
    t: number,
    observed: string | null,
    accepted: string | null,
    angles: AngleValues,
    lm: readonly Landmark[],
    aspect: number
  ): RepRecord | null {
    const first = this.seq[0];
    if (this.idx === -1) {
      if (accepted !== null && accepted === first) {
        this.idx = 0;
        this.enterT = [t];
      }
      return null;
    }
    if (this.idx === 0) {
      if (observed === first) {
        if (this.moveStart !== null) this.resetRep();
        this.enterT = [t];
      } else if (this.moveStart === null) {
        this.moveStart = t;
      }
    }
    if (this.idx === 1) {
      if (observed === this.seq[1]) this.leftBottom = null;
      else if (this.leftBottom === null) this.leftBottom = t;
    }
    if (this.moveStart !== null) this.trackRom(t, angles, lm, aspect);

    if (accepted === null) return null;
    if (accepted === this.seq[this.idx + 1]) {
      this.idx += 1;
      this.enterT[this.idx] = t;
      if (this.idx === this.seq.length - 1) return this.complete(t);
      if (this.idx === 1 && this.countAt === 'peak') return this.countPeak(t);
      return null;
    }
    if (accepted === first) {
      this.idx = 0;
      this.resetRep();
      this.enterT = [t];
    }
    return null;
  }

  /**
   * `peak` mode: count when the peak phase is reached. Only part of the cycle
   * has happened, and the time between leaving the rest zone and entering the
   * peak zone is short even in a clean fast rep (~300 ms for a 1.2 s squat), so
   * a quarter of `minRepMs` is used: it only filters phase flicker.
   */
  private countPeak(t: number): RepRecord | null {
    const start = this.moveStart ?? this.enterT[0] ?? t;
    // Too fast: not counted, and the cycle end adds nothing (counted = null).
    if (t - start < this.minRepMs / 4) return null;
    this.count += 1;
    this.counted = this.buildRecord(this.count, start, t);
    return this.counted;
  }

  private complete(t: number): RepRecord | null {
    const start = this.moveStart ?? this.enterT[0] ?? t;
    const duration = t - start;
    const restart = () => {
      this.resetRep();
      if (this.seq[this.seq.length - 1] === this.seq[0]) {
        this.idx = 0;
        this.enterT = [t];
      } else {
        this.idx = -1;
      }
    };
    if (this.countAt === 'peak') {
      // Already counted at the peak: complete that record with the way back
      // (duration, tempo, faults, ROM). No second REP_DONE.
      if (this.counted) {
        Object.assign(
          this.counted,
          this.buildRecord(this.counted.index, start, t, this.counted.countT)
        );
      }
      restart();
      return null;
    }
    if (duration < this.minRepMs) {
      restart();
      return null;
    }
    this.count += 1;
    const record = this.buildRecord(this.count, start, t);
    restart();
    return record;
  }

  private buildRecord(
    index: number,
    start: number,
    t: number,
    countT = t
  ): RepRecord {
    const duration = t - start;
    const rom = this.rom;
    const romPct =
      rom && this.extreme !== null
        ? Math.round(romPercent(rom.start, rom.target, this.extreme))
        : null;
    const sidePct = (x: number | null) =>
      rom && x !== null
        ? Math.round(romPercent(rom.start, rom.target, x))
        : null;
    const faults = [...this.faults.entries()].map(([ruleId, severity]) => ({
      ruleId,
      severity,
    }));
    const tempo = this.tempo(start, t);
    return {
      index,
      startT: start,
      endT: t,
      countT,
      durationMs: duration,
      outcome: repOutcome(faults, romPct, rom ? rom.minPct : null),
      formScore: scoreRep(faults, romPct),
      romPct,
      romAngle:
        this.extreme === null ? null : Math.round(this.extreme * 10) / 10,
      tempo,
      romLeftPct: sidePct(this.extremeL),
      romRightPct: sidePct(this.extremeR),
      faults,
      slow: this.maxRepMs !== undefined && duration > this.maxRepMs,
    };
  }

  /**
   * Lowering / bottom / lifting time. With a ROM angle the bottom is the time
   * spent within BOTTOM_BAND_DEG of the deepest angle; otherwise the
   * time in the middle phase of a 3-phase sequence.
   */
  private tempo(start: number, end: number): RepRecord['tempo'] {
    if (this.extreme !== null && this.samples.length > 0) {
      const near = this.samples.filter(
        (s) => Math.abs(s.v - this.extreme!) <= BOTTOM_BAND_DEG
      );
      const b0 = near[0]!.t;
      const b1 = near[near.length - 1]!.t;
      return { downMs: b0 - start, bottomMs: b1 - b0, upMs: end - b1 };
    }
    if (this.seq.length === 3 && this.enterT[1] !== undefined) {
      const down = this.enterT[1];
      const leave = this.leftBottom ?? down;
      return {
        downMs: down - start,
        bottomMs: leave - down,
        upMs: end - leave,
      };
    }
    return null;
  }

  reset(): void {
    this.abandon();
    this.count = 0;
  }
}

/** A hold is broken after this long out of position, ms. */
const holdGraceMs = (def: ExerciseDef) => def.hold?.graceMs ?? 700;

/**
 * R24: of the frames of the last HOLD_SIGHT_MS at least this share must tell
 * whether the person is in position; below it the clock stops, however short
 * each gap is. In the 28 real prone clips of the dev set the app's detector
 * shows every joint a plank needs in 59 % of the worst such window
 * (tools/fixtures/holdSight.ts), so this leaves room below what was seen.
 */
export const HOLD_MIN_SIGHT = 1 / 3;
/**
 * …and to go on it takes this share, which is also what every verdict on a
 * hold asks for (packages/session `holdTrouble`). With one limit for both the
 * clock went on and off all the time close to it.
 */
export const HOLD_BACK_SIGHT = 0.5;
export const HOLD_SIGHT_MS = 3000;
/**
 * R24: hips that sink out of a hold are told of also when the picture then
 * looks like a wrong view, for this long after the clock last ran: the grace
 * of the hold, the view settling and the time the rule asks for, 4.2 s
 * together. Later on, it is somebody who stretches or rests on the floor.
 */
export const HOLD_DANGER_MS = 5000;

class HoldTracker {
  holding = false;
  heldMs = 0;
  breaks = 0;
  private outSince: number | null = null;
  private lastT: number | null = null;
  /** Time since the last counted frame that nobody could measure, ms. */
  private unseenMs: number | null = null;
  /**
   * When the clock last ran; not of a posture only passed through on the way
   * to another one, which is held for less than the grace.
   */
  private ranT: number | null = null;
  private since = 0;
  /** The last HOLD_SIGHT_MS, and whether each frame told anything. */
  private sight: Array<{ t: number; told: boolean }> = [];
  /** The first frame of the gap that is going on. */
  private darkSince: number | null = null;
  /** Too little was seen, and not enough since. */
  private poor = false;
  private targetHit = false;
  private readonly hipStd = new RunningStd();
  private readonly shoulderStd = new RunningStd();

  constructor(
    private readonly graceMs: number,
    private readonly targetMs: number | undefined
  ) {}

  /**
   * `inPosition`: null when this frame does not tell. Such a gap counts once
   * the person is seen in position again before the hold would have broken
   * (R23): a foot that flickers in single pictures used to cost half of the
   * time. Frames in which the position was seen to be wrong never count, nor
   * do gaps while too few frames tell anything at all (HOLD_MIN_SIGHT).
   */
  update(
    t: number,
    inPosition: boolean | null,
    lm: readonly Landmark[],
    aspect: number,
    transportMissing = false
  ): EngineEvent[] {
    const events: EngineEvent[] = [];
    const dt = this.lastT === null ? 0 : Math.min(t - this.lastT, 250);
    this.lastT = t;
    const share = this.sees(t, inPosition !== null);
    if (inPosition) {
      this.outSince = null;
      if (!this.holding && !this.poor) {
        this.holding = true;
        this.since = t;
        events.push({ type: 'HOLD_START', t });
      }
      if (this.holding && this.unseenMs !== null)
        if (this.unseenMs === 0 || share >= HOLD_MIN_SIGHT)
          this.heldMs += this.unseenMs + dt;
      this.unseenMs = 0;
      if (this.holding && t - this.since >= this.graceMs) this.ranT = t;
      this.trackStability(lm, aspect);
      if (
        this.targetMs !== undefined &&
        !this.targetHit &&
        this.heldMs >= this.targetMs
      ) {
        this.targetHit = true;
        events.push({ type: 'HOLD_TARGET', t, heldMs: this.heldMs });
      }
    } else {
      this.unseenMs =
        !transportMissing && inPosition === null && this.unseenMs !== null
          ? this.unseenMs + dt
          : null;
      if (this.holding) {
        if (this.outSince === null) this.outSince = t;
        if (
          transportMissing ||
          t - this.outSince >= this.graceMs ||
          this.poor
        ) {
          this.holding = false;
          this.unseenMs = null;
          this.breaks += 1;
          events.push({ type: 'HOLD_BREAK', t, heldMs: this.heldMs });
        }
      }
    }
    return events;
  }

  /**
   * The share of the last frames that told anything; sets `poor`. A gap that
   * is long enough to end the hold by itself does not count against what is
   * seen after it; every shorter one does.
   */
  private sees(t: number, told: boolean): number {
    if (told) this.darkSince = null;
    else this.darkSince ??= t;
    if (this.darkSince !== null && t - this.darkSince >= this.graceMs) {
      this.sight = [];
      this.poor = false;
    }
    if (told || this.sight.length > 0) this.sight.push({ t, told });
    // One frame from before the window stays: it shows that it is full.
    while (this.sight.length > 1 && this.sight[1]!.t <= t - HOLD_SIGHT_MS)
      this.sight.shift();
    const n = this.sight.length;
    const share = n ? this.sight.filter((x) => x.told).length / n : 1;
    if (share >= HOLD_BACK_SIGHT) this.poor = false;
    else if (n > 0 && this.sight[0]!.t <= t - HOLD_SIGHT_MS)
      this.poor ||= share < HOLD_MIN_SIGHT;
    return share;
  }

  /** The clock ran a moment ago: what is wrong now came of the hold. */
  ranLately(t: number): boolean {
    return this.ranT !== null && t - this.ranT <= HOLD_DANGER_MS;
  }

  private trackStability(lm: readonly Landmark[], aspect: number): void {
    const hip = resolvePoint(lm, 'mid_hip', 'left', aspect);
    const sh = resolvePoint(lm, 'mid_shoulder', 'left', aspect);
    if (!hip || !sh || hip.v < 0.3 || sh.v < 0.3) return;
    const torso = distance(hip, sh);
    if (torso === 0) return;
    this.hipStd.push(hip.y / torso);
    this.shoulderStd.push(sh.y / torso);
  }

  stats(): HoldStats {
    const n = this.hipStd.count;
    const stability =
      n < 5
        ? null
        : Math.round(
            Math.max(
              0,
              Math.min(
                100,
                100 - 500 * ((this.hipStd.std + this.shoulderStd.std) / 2)
              )
            )
          );
    return { heldMs: Math.round(this.heldMs), breaks: this.breaks, stability };
  }

  reset(): void {
    this.holding = false;
    this.heldMs = 0;
    this.breaks = 0;
    this.outSince = null;
    this.lastT = null;
    this.unseenMs = null;
    this.ranT = null;
    this.sight = [];
    this.darkSince = null;
    this.poor = false;
    this.targetHit = false;
    this.hipStd.reset();
    this.shoulderStd.reset();
  }
}

export class ExerciseEngine {
  readonly def: ExerciseDef;
  /** What the exercise can measure on the engine's source. */
  readonly support: SourceSupport;
  private readonly source: PoseSource;
  private sourceChecked = new Set<PoseSource>();
  private readonly smoother: LandmarkSmoother | null;
  private readonly meter: AngleMeter;
  private readonly gate: PostureGate;
  private readonly travel: TravelMonitor | null;
  private readonly gateSide = new SideSelector('best');
  private readonly debouncer: PhaseDebouncer;
  private readonly rules: RuleEvaluator;
  private readonly faults: FaultTracker;
  private readonly reps: RepTracker;
  private readonly counter: RepCounter | null;
  /** The person's segment lengths (R11, ADR-0011). */
  private readonly body: BodyUnits;
  /** Counter v2 signal switch hysteresis (ADR-0004 §1). */
  private signalCandidate: { key: string; since: number } | null = null;
  private counterPhase: string | null = null;
  private readonly hold: HoldTracker;
  private readonly viewMonitor: ViewMonitor;
  private bodyMoved = false;
  private readonly angleDefs: Map<string, AngleDef>;
  private readonly poseLostAfterMs: number;
  private readonly abandonRepAfterMs: number;
  /** Outside `counter.peakLimits` this long drops the cycle (R06). */
  private readonly peakLimitMs: number;
  private outsideSince: number | null = null;
  /** When the posture gate last turned ok (null while it is not ok). */
  private gateOkSince: number | null = null;
  /** Frames passing the posture check while the gate is not yet ok. */
  private pendingGate: CounterFrame[] = [];
  /** Frames from a supported view while a mismatch is still settled. */
  private blockedRun: CounterFrame[] = [];
  /** Frames the counter read, for a late signal switch. */
  private recent: CounterFrame[] = [];
  private noisyKeys = new Set<string>();

  private records: RepRecord[] = [];
  private holdFaults: Array<{ ruleId: string; severity: Severity }> = [];
  private pose: EngineSnapshot['pose'] = 'unknown';
  private missingSince: number | null = null;
  private view: CameraView | null = null;
  private angles: AngleValues = {};
  private lastT = 0;
  /** ADR-0009: reps/holds count from this time on; null while disarmed. */
  private armedAt: number | null;
  private readonly initiallyArmed: boolean;

  constructor(authored: ExerciseDef, options: EngineOptions = {}) {
    this.source = options.source ?? 'mediapipe';
    this.support = sourceSupport(authored, this.source);
    if (!this.support.def) throw new ExerciseBlockedError(this.support);
    const def = this.support.def;
    this.def = def;
    this.sourceChecked.add(this.source);
    const minVis = def.postureGate.minVisibility;
    this.smoother =
      options.smoothing === false
        ? null
        : new LandmarkSmoother({
            params: options.smoothing,
            minVisibility: Math.min(0.1, minVis),
          });
    this.meter = new AngleMeter(def.angles, minVis, options.smoothing);
    this.gate = new PostureGate(def.postureGate, def.mode === 'hold');
    this.travel =
      def.postureGate.family === 'standingUpright' ? new TravelMonitor() : null;
    this.debouncer = new PhaseDebouncer(def.tempo.minPhaseMs ?? 100);
    this.rules = new RuleEvaluator(def.formRules);
    this.angleDefs = new Map(def.angles.map((a) => [a.id, a]));
    this.faults = new FaultTracker(
      def.formRules,
      this.angleDefs,
      undefined,
      def.mode === 'hold' ? holdGraceMs(def) : 0
    );
    this.reps = new RepTracker(
      def.repSequence,
      def.tempo.minRepMs,
      def.tempo.maxRepMs,
      def.rom,
      def.rom ? this.angleDefs.get(def.rom.angle) : undefined,
      minVis,
      def.countAt
    );
    const target =
      options.targetHoldMs ??
      (def.defaults.holdSec !== undefined
        ? def.defaults.holdSec * 1000
        : undefined);
    this.hold = new HoldTracker(holdGraceMs(def), target);
    this.viewMonitor = new ViewMonitor(def.camera.view, {
      altViews: def.camera.altViews,
    });
    this.counter =
      def.mode === 'rep' && def.counter
        ? new RepCounter({
            minRepMs: def.tempo.minRepMs,
            maxRepMs: def.tempo.maxRepMs,
            countAt: def.countAt,
            maxHipDrift: def.counter.maxHipDrift,
            noiseK: options.noiseK,
            armed: options.armed,
            evidence: options.evidence,
            onCycle: options.onCycle,
            startMinRise:
              (options.startMinRise === undefined
                ? startMinRise(def.postureGate.family)
                : options.startMinRise) ?? undefined,
          })
        : null;
    this.body = new BodyUnits(minVis);
    this.counter?.setBody(this.body);
    this.initiallyArmed = options.armed !== false;
    this.armedAt = this.initiallyArmed ? -Infinity : null;
    this.poseLostAfterMs = options.poseLostAfterMs ?? 500;
    this.abandonRepAfterMs = options.abandonRepAfterMs ?? 3000;
    this.peakLimitMs = def.postureGate.okAfterMs ?? 300;
  }

  /**
   * Feeds one frame. Pass `null` (with its timestamp) when the detector found
   * no person. Returns the events produced by this frame, in order.
   */
  /** A frame from another source is fine only if nothing would change. */
  private checkSource(src: PoseSource): void {
    const other = sourceSupport(this.def, src);
    if (other.status !== 'ok') {
      throw new Error(
        `ExerciseEngine(${this.def.id}) was built for ${this.source} but got a ${src} frame, which would change the exercise (${other.status}); pass options.source`
      );
    }
    this.sourceChecked.add(src);
  }

  /** transportMissing marks a confirmed camera delivery interruption.
   * Unlike intermittent landmark loss, its gap cannot be credited. */
  process(
    frame: PoseFrame | null,
    tIfMissing?: number,
    transportMissing = false
  ): EngineEvent[] {
    if (frame && !this.sourceChecked.has(frame.src))
      this.checkSource(frame.src);
    const t = frame ? frame.t : (tIfMissing ?? this.lastT);
    this.lastT = t;
    const events: EngineEvent[] = [];

    if (!frame || !personPresent(frame.lm)) {
      if (this.missingSince === null) this.missingSince = t;
      if (
        this.pose !== 'lost' &&
        t - this.missingSince >= this.poseLostAfterMs
      ) {
        this.pose = 'lost';
        // Whoever was away may have moved the phone.
        this.bodyMoved = false;
        events.push({ type: 'POSE_LOST', t });
      }
      if (this.gate.update(false, t) === 'lost') {
        events.push({ type: 'POSTURE_LOST', t });
      }
      this.onPostureFail(t, events, true, transportMissing);
      return events;
    }
    this.missingSince = null;
    if (this.pose !== 'ok') {
      if (this.pose === 'lost') events.push({ type: 'POSE_FOUND', t });
      this.pose = 'ok';
    }

    const aspect =
      frame.width > 0 && frame.height > 0 ? frame.width / frame.height : 1;
    const lm = this.smoother ? this.smoother.smooth(frame.lm, t) : frame.lm;
    const minVis = this.def.postureGate.minVisibility;
    if (this.counter) this.body.add(t, lm, aspect);
    this.angles = this.meter.measure(lm, aspect, t, frame.lm);
    const rawView = estimateView(lm, aspect, minVis);
    this.view = rawView ?? this.view;
    // Checked before the posture gate: a wrong view often keeps it closed.
    const viewChange = this.viewMonitor.update(t, rawView);
    if (viewChange?.type === 'mismatch') {
      events.push({
        type: 'VIEW_MISMATCH',
        t,
        expected: this.def.camera.view,
        detected: viewChange.detected,
      });
      this.bodyMoved = this.hold.ranLately(t);
    } else if (viewChange?.type === 'ok') {
      events.push({ type: 'VIEW_OK', t });
    }

    const required = this.def.postureGate.required ?? ['shoulder', 'hip'];
    const side: Side = this.gateSide.select(lm, required);
    // Walking is not an exercise done in place (R06): treat it as out of the
    // starting posture, so nothing is counted while the person travels.
    const travelling = this.travel?.update(t, lm, aspect) ?? false;
    const pass = this.gate.check(lm, side, aspect) && !travelling;
    const change = this.gate.update(pass, t);
    if (change === 'ok') events.push({ type: 'POSTURE_OK', t });
    if (change === 'lost') events.push({ type: 'POSTURE_LOST', t });
    const here: CounterFrame = { t, lm, aspect, angles: { ...this.angles } };
    if (this.gate.state !== 'ok') {
      this.gateOkSince = null;
      if (pass && this.counter) keep(this.pendingGate, here);
      else this.pendingGate = [];
      if (!pass) this.blockedRun = [];
      this.onPostureFail(t, events);
      return events;
    }
    if (change === 'ok') this.gateOkSince = t;
    // Walking ends the set at once (no posture-loss delay): a pending first
    // rep or a cycle in progress was a step, not a rep (ADR-0004 §8).
    if (travelling) {
      this.abandonCounter(events);
      return events;
    }
    // ADR-0004 §8 (R06): filmed from a view the exercise does not support,
    // nothing is counted or graded; the coach asks to turn the phone.
    if (this.viewMonitor.mismatch !== null) {
      this.onViewBlocked(t, lm, aspect, events);
      // The view settles about 1.5 s after the phone was turned: frames
      // already seen from a supported view (or undecided) since the last
      // frame from the wrong one are counted once it settles, so a rep
      // started right after turning the phone is not cut (R09).
      if (
        this.counter &&
        (rawView === null || this.viewMonitor.accepts(rawView))
      ) {
        keep(this.blockedRun, here);
      } else {
        this.blockedRun = [];
      }
      return events;
    }
    if (this.blockedRun.length) {
      this.pendingGate = this.blockedRun;
      this.blockedRun = [];
    }

    if (this.counter) {
      const viewReady =
        this.viewMonitor.confirmed ||
        (this.gateOkSince !== null && t - this.gateOkSince >= VIEW_WAIT_MS);
      if (!viewReady) {
        keep(this.pendingGate, here);
        return events;
      }
      // The gate has accepted the posture and the view is known: count from
      // where the posture started to pass, as a rep begun during those
      // delays is a real rep.
      const earlier = this.pendingGate;
      this.pendingGate = [];
      for (const f of earlier) this.processCounter(f, events, t, false);
      this.processCounter(here, events, t, true);
      return events;
    }

    const observed = classifyPhase(this.def.phases, this.angles);
    const accepted = this.debouncer.update(observed, t);
    if (accepted !== null) events.push({ type: 'PHASE', t, phase: accepted });

    this.judge(t, lm, aspect, observed, events);

    if (this.def.mode === 'rep') {
      for (const id of this.faults.activeIds) {
        const rule = this.def.formRules.find((r) => r.id === id);
        if (rule) this.reps.addFault(id, rule.severity);
      }
      const rep = this.reps.update(
        t,
        observed,
        accepted,
        this.angles,
        lm,
        aspect
      );
      // ADR-0009: a rep that started before the "go" is not counted.
      if (rep && this.armedAt !== null && rep.startT >= this.armedAt) {
        rep.index = this.records.length + 1;
        this.records.push(rep);
        events.push({ type: 'REP_DONE', t, rep });
      }
    } else {
      const danger = this.dangerNow();
      // Raw phase, not the debounced one: "between phases" must count as out
      // of position for holds; the hold grace period absorbs flicker.
      // ADR-0009: the hold is timed only once armed.
      const hold = this.def.phases.find((p) => p.id === 'hold');
      const inPosition =
        danger || this.armedAt === null
          ? false
          : observed === 'hold'
            ? true
            : hold && phaseUnknown(hold, this.angles)
              ? null
              : false;
      events.push(...this.hold.update(t, inPosition, lm, aspect));
    }
    return events;
  }

  /** Reads the form rules on this frame; `only`: those of one severity. */
  private judge(
    t: number,
    lm: readonly Landmark[],
    aspect: number,
    observedPhase: string | null,
    events: EngineEvent[],
    only?: Severity
  ): void {
    const readings = this.rules.evaluate({
      t,
      lm,
      aspect,
      angles: this.angles,
      angleDefs: this.angleDefs,
      phase: this.debouncer.current,
      observedPhase,
      view: this.view,
      minVisibility: this.def.postureGate.minVisibility,
    });
    if (only)
      for (const r of this.def.formRules)
        if (r.severity !== only) readings.delete(r.id);
    for (const onset of this.faults.update(readings, t)) {
      events.push({ type: 'FORM_FAULT', t, ...onset });
      if (this.def.mode === 'hold' && this.hold.holding) {
        this.holdFaults.push({
          ruleId: onset.ruleId,
          severity: onset.severity,
        });
      }
    }
  }

  /**
   * Picks the counter signal for the settled camera view (ADR-0004 §1): the
   * first measurable one in the list. Switching to another signal needs it
   * to be the preferred one for SIGNAL_SWITCH_MS, so one missing frame does
   * not abandon a cycle. Returns null when the frame must be skipped.
   */
  private selectSignal(
    t: number,
    angles: AngleValues
  ): { sig: CounterSignal; v: number; switched: boolean } | null {
    const counter = this.counter!;
    const before = counter.signalKey;
    const set = (sig: CounterSignal, key: string) => {
      counter.setSignal(sig, key);
      return before !== null && before !== key;
    };
    const signals = this.def.counter!.signals;
    const view = this.viewMonitor.current;
    // No signal for the view the camera sees: do not count (R06).
    const listView = view;
    const list = signals[listView] ?? [];
    const keyOf = (i: number) => `${listView}:${i}`;
    const value = (s: CounterSignal) => angles[s.measure] ?? Number.NaN;
    const first = list.findIndex((s) => !Number.isNaN(value(s)));
    if (first === -1) return null;
    const activeIdx = list.findIndex((_, i) => keyOf(i) === counter.signalKey);
    if (activeIdx === -1 || activeIdx === first) {
      this.signalCandidate = null;
      const switched =
        activeIdx === -1 ? set(list[first]!, keyOf(first)) : false;
      const sig = list[first]!;
      return { sig, v: value(sig), switched };
    }
    const key = keyOf(first);
    if (this.signalCandidate?.key !== key) {
      this.signalCandidate = { key, since: t };
    }
    if (t - this.signalCandidate.since >= SIGNAL_SWITCH_MS) {
      this.signalCandidate = null;
      const switched = set(list[first]!, key);
      return { sig: list[first]!, v: value(list[first]!), switched };
    }
    const sig = list[activeIdx]!;
    const v = value(sig);
    return Number.isNaN(v) ? null : { sig, v, switched: false };
  }

  /**
   * Counter step for one frame. `live`: the current frame (form rules run);
   * otherwise a frame read again for a late decision (counter only). Events
   * carry `emitT`, the time they are emitted.
   */
  private processCounter(
    f: CounterFrame,
    events: EngineEvent[],
    emitT: number,
    live: boolean
  ): void {
    const counter = this.counter!;
    const { t, lm, aspect, angles } = f;
    const selected = this.selectSignal(t, angles);
    const [restPhase, peakPhase] = this.def.repSequence;
    const phaseOf = (s: 'rest' | 'peak' | null) =>
      s === 'rest' ? restPhase! : s === 'peak' ? peakPhase! : null;

    if (live) {
      const readings = this.rules.evaluate({
        t,
        lm,
        aspect,
        angles,
        angleDefs: this.angleDefs,
        phase: selected ? phaseOf(counter.state) : this.counterPhase,
        observedPhase: selected ? phaseOf(counter.zone()) : null,
        view: this.view,
        minVisibility: this.def.postureGate.minVisibility,
        atRest: selected !== null && counter.atRestStill,
      });
      for (const onset of this.faults.update(readings, t)) {
        events.push({ type: 'FORM_FAULT', t, ...onset });
      }
    }
    if (!selected) return;
    if (selected.switched) {
      // The camera view settled late (R09): the cycle in progress was cut.
      // Read the frames since the last counted cycle again on the new
      // signal, so the rep that started meanwhile is counted.
      const from = counter.lastCycleEnd ?? -Infinity;
      const again = this.recent.filter((x) => x.t > from && x.t < t);
      this.outsideSince = null;
      for (const x of again) {
        const v = x.angles[selected.sig.measure] ?? Number.NaN;
        if (!Number.isNaN(v)) {
          this.feedCounter(x, selected.sig, v, events, emitT);
        }
      }
    }
    keep(this.recent, f);
    if (live) {
      counter.addFaults(
        [...this.faults.activeIds].map((id): [string, Severity] => [
          id,
          this.def.formRules.find((r) => r.id === id)!.severity,
        ])
      );
    }
    this.feedCounter(f, selected.sig, selected.v, events, emitT);
  }

  private feedCounter(
    f: CounterFrame,
    sig: CounterSignal,
    v: number,
    events: EngineEvent[],
    emitT: number
  ): void {
    const counter = this.counter!;
    // A rep never leaves `peakLimits` (R06, ADR-0004 §8): outside them for
    // as long as it takes to accept a posture, the cycle was another
    // movement (bending over to pick something up during a squat set).
    const outside = (this.def.counter?.peakLimits ?? []).some((c) => {
      const a = f.angles[c.angle];
      if (a === undefined || Number.isNaN(a)) return false;
      return (
        (c.min !== undefined && a < c.min) || (c.max !== undefined && a > c.max)
      );
    });
    if (!outside) this.outsideSince = null;
    else this.outsideSince ??= f.t;
    if (
      this.outsideSince !== null &&
      f.t - this.outsideSince >= this.peakLimitMs
    ) {
      this.abandonCounter(events);
      return;
    }
    counter.setSettled(
      this.gateOkSince !== null && f.t - this.gateOkSince >= NOISE_SETTLE_MS
    );
    counter.setPosition(hipPosition(f.lm, f.aspect));
    const rise = this.trunkRiseOf(f);
    counter.setTrunkRise(rise.torsos, rise.height);
    const reps = counter.update(f.t, v, this.sideValues(sig, f.lm, f.aspect));
    const [restPhase, peakPhase] = this.def.repSequence;
    const phase = counter.state === 'rest' ? restPhase! : peakPhase!;
    if (phase !== this.counterPhase) {
      this.counterPhase = phase;
      events.push({ type: 'PHASE', t: emitT, phase });
    }
    this.drainPending(events, emitT);
    for (const rep of reps) {
      this.records.push(rep);
      events.push({ type: 'REP_DONE', t: emitT, rep });
    }
    const noise = counter.noise;
    const key = counter.signalKey;
    if (noise?.tooNoisy && key !== null && !this.noisyKeys.has(key)) {
      this.noisyKeys.add(key);
      events.push({
        type: 'SIGNAL_TOO_NOISY',
        t: emitT,
        measure: sig.measure,
        jitter: noise.jitter,
        limit: noise.limit,
      });
    }
  }

  /**
   * Trunk rise of a frame (ADR-0021) in image units, and in the person's
   * torso lengths (NaN until the torso length is estimated); both NaN when
   * the trunk is not seen.
   */
  private trunkRiseOf(f: CounterFrame): { torsos: number; height: number } {
    const minVis = this.def.postureGate.minVisibility;
    const height = trunkRise(f.lm, minVis, f.aspect);
    const torso = this.body.length('torso');
    return { torsos: torso > 0 ? height / torso : Number.NaN, height };
  }

  /**
   * Held-chain changes of the counter as REP_PENDING / REP_CANCELLED
   * (R11). Without `events` (arm/disarm reset the screen) they are dropped.
   */
  private drainPending(events: EngineEvent[] | null, t: number): void {
    const changes = this.counter?.drainPending() ?? [];
    if (!events) return;
    const counted = this.records.length;
    for (const c of changes) {
      if (c.kind === 'pending') {
        events.push({
          type: 'REP_PENDING',
          t,
          held: c.held,
          shown: counted + c.held,
          startT: c.startT,
          endT: c.endT,
        });
      } else {
        events.push({
          type: 'REP_CANCELLED',
          t,
          dropped: c.dropped,
          // A drop empties the held chain.
          shown: counted,
        });
      }
    }
  }

  /** Drops the cycle, the pending cycle and the frames kept for replay. */
  private abandonCounter(events: EngineEvent[] | null = null): void {
    this.counter?.abandon();
    this.drainPending(events, this.lastT);
    this.recent = [];
    this.pendingGate = [];
  }

  /** Per-side values of a sideless joint/tilt signal (for side ROM). */
  private sideValues(
    sig: CounterSignal,
    lm: readonly Landmark[],
    aspect: number
  ): { left: number; right: number } | undefined {
    const def = this.angleDefs.get(sig.measure);
    if (!def || sig.scale === 'rest') return undefined;
    if (!def.points.some((p) => isSideless(p))) return undefined;
    const minVis = this.def.postureGate.minVisibility;
    return {
      left: measureAngleOnSide(def, lm, 'left', aspect, minVis),
      right: measureAngleOnSide(def, lm, 'right', aspect, minVis),
    };
  }

  /** Wrong camera view: drop the rep in progress, stop holds and faults. */
  private onViewBlocked(
    t: number,
    lm: readonly Landmark[],
    aspect: number,
    events: EngineEvent[]
  ): void {
    if (this.def.mode === 'hold') {
      // Hips that sink during a hold bring the shoulders apart and the trunk
      // together in the picture, which is what a camera in front would show
      // (R24, ADR-0033). So a danger is still told once a hold has begun.
      if (this.hold.ranLately(t) || this.dangerNow())
        this.judge(t, lm, aspect, this.debouncer.current, events, 'danger');
      else this.faults.clearActive();
      events.push(...this.hold.update(t, false, [], 1));
      return;
    }
    this.faults.clearActive();
    this.reps.abandon();
    this.abandonCounter(events);
    this.debouncer.reset();
  }

  private dangerNow(): boolean {
    return [...this.faults.activeIds].some(
      (id) => this.def.formRules.find((r) => r.id === id)?.severity === 'danger'
    );
  }

  /** `unseen`: nobody was found in this frame, which says nothing else. */
  private onPostureFail(
    t: number,
    events: EngineEvent[],
    unseen = false,
    transportMissing = false
  ): void {
    if (this.def.mode === 'hold' && unseen) this.faults.update(new Map(), t);
    else this.faults.clearActive();
    if (this.def.mode === 'hold') {
      const unknown = unseen && this.armedAt !== null;
      events.push(
        ...this.hold.update(t, unknown ? null : false, [], 1, transportMissing)
      );
    } else if (
      transportMissing ||
      this.gate.failingFor(t) >= this.abandonRepAfterMs
    ) {
      this.reps.abandon();
      this.abandonCounter(events);
      this.debouncer.reset();
    }
  }

  /**
   * ADR-0009: allows counting from time `t` (default: the last frame's
   * time), on the coach's "go". Posture, view and noise measured before stay;
   * a cycle or hold begun before `t` does not count, and a set opens anew.
   */
  arm(t: number = this.lastT): void {
    this.armedAt = t;
    this.counter?.arm(t);
    // R23: a fault of a hold that was there before the "go" is news to the
    // set: without this it was never reported, a dangerous one never spoken.
    if (this.def.mode === 'hold') this.faults.reset();
    // Held cycles from before the "go" are dropped; the screen starts anew.
    this.drainPending(null, t);
  }

  /** ADR-0009: stops counting (end of a set or rest); counted reps stay. */
  disarm(): void {
    this.armedAt = null;
    this.counter?.disarm();
    this.drainPending(null, this.lastT);
  }

  get armed(): boolean {
    return this.armedAt !== null;
  }

  snapshot(): EngineSnapshot {
    const last = this.records[this.records.length - 1] ?? null;
    return {
      t: this.lastT,
      pose: this.pose,
      posture: this.gate.state,
      phase: this.counter ? this.counterPhase : this.debouncer.current,
      view: this.view,
      viewMismatch: this.viewMonitor.mismatch,
      bodyMoved: this.bodyMoved && this.viewMonitor.mismatch !== null,
      angles: { ...this.angles },
      reps: {
        total: this.records.length,
        valid: this.records.filter((r) => r.outcome === 'valid').length,
        partial: this.records.filter((r) => r.outcome === 'partial').length,
      },
      lastRep: last,
      hold: {
        holding: this.hold.holding,
        heldMs: Math.round(this.hold.heldMs),
        breaks: this.hold.breaks,
      },
      activeFaults: [...this.faults.activeIds],
      faultValues: Object.fromEntries(this.faults.activeValues),
      armed: this.armedAt !== null,
    };
  }

  get repRecords(): readonly RepRecord[] {
    return this.records;
  }

  summary(): SetSummary {
    return summarize(
      this.def.mode,
      this.records,
      this.def.mode === 'hold' ? this.hold.stats() : null,
      this.holdFaults
    );
  }

  reset(): void {
    this.smoother?.reset();
    this.meter.reset();
    this.gate.reset();
    this.travel?.reset();
    this.outsideSince = null;
    this.gateOkSince = null;
    this.pendingGate = [];
    this.blockedRun = [];
    this.recent = [];
    this.noisyKeys.clear();
    this.gateSide.reset();
    this.debouncer.reset();
    this.rules.reset();
    this.faults.reset();
    this.reps.reset();
    this.counter?.reset();
    this.body.reset();
    this.signalCandidate = null;
    this.counterPhase = null;
    this.hold.reset();
    this.viewMonitor.reset();
    this.bodyMoved = false;
    this.records = [];
    this.holdFaults = [];
    this.pose = 'unknown';
    this.missingSince = null;
    this.view = null;
    this.angles = {};
    this.lastT = 0;
    this.armedAt = this.initiallyArmed ? -Infinity : null;
  }
}
