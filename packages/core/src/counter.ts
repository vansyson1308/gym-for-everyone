/**
 * Rep counter v2 (docs/adr/0004-rep-counter-v2.md): counts cycles of one 1-D
 * progress signal by relative amplitude with hysteresis, an absolute minimum
 * amplitude, and an "active set" gate against stray movements. Counting and
 * grading are separate: every counted cycle is a rep; its ROM, tempo and
 * faults decide whether it is `valid`, `partial` or `rejected`.
 */
import type { BodyUnits } from './bodyUnits';
import type {
  CounterSignal,
  HipDescent,
  RepCountAt,
  Severity,
} from './exercise';
import { repOutcome, romPercent, scoreRep, type RepRecord } from './metrics';
import { NoiseFloor } from './noise';

/** A rep ends once the signal has come back this share of its amplitude. */
export const RETURN_FRACTION = 0.65;
/** `countAt: peak` counts at this share of the reference amplitude. */
export const PEAK_FRACTION = 0.65;
/** `inZone` rest zone: excursion at most this share of the reference. */
export const REST_ZONE_FRACTION = 0.35;
/**
 * A set starts from the rest posture (R08): a cycle that rests more than this
 * share of the declared ROM (`rom.start` → `rom.target`) towards the target
 * can neither start nor confirm a set (e.g. rocking while seated for a
 * sit-up: 88–94%). Dev on every detector: 65–85% change nothing else, 50%
 * loses real set starts; 75 sits in the middle. Only for signals in absolute
 * units with a ROM.
 */
export const REST_START_MAX_PCT = 75;
/** Excursion below this share of the minimum amplitude is "at rest". */
const REST_BAND = 0.25;
/**
 * Two consecutive held cycles are alike when amplitude and duration ratios
 * are in [½, 2] (ADR-0004 §4, unchanged in R10: tightening it does not help,
 * QC-R09). Alike cycles form a chain; how alike they are is evidence.
 */
const SIMILAR_RATIO = 2;
/** Longest pause between two cycles of a chain (or 1 cycle's duration). */
const PAIR_GAP_MS = 2000;

/**
 * Set opening by accumulated evidence (R10, docs/adr/0010-set-evidence.md,
 * QC-R09 "Quyết định PM" mục 2). Every held cycle gets evidence in [0, 1],
 * the weighted mean of four terms; the held chain opens a set once the sum
 * reaches `threshold`. Constants are ROM fractions, ratios or ms, never
 * frame counts.
 */
export type EvidenceParams = {
  /** Depth = amplitude / ROM span: none at `depthFrom`, full at `depthFull`. */
  depthFrom: number;
  depthFull: number;
  /** A cycle beyond this many ROM spans is not the exercise: no evidence. */
  depthMax: number;
  /** Clarity = amplitude / in-session jitter (noise.ts): none → full. */
  snrFrom: number;
  snrFull: number;
  /** Clarity before the jitter is measured. */
  clarityUnknown: number;
  /** Duration: full up to `durFullMs`, none from `durZeroMs`. */
  durFullMs: number;
  durZeroMs: number;
  /**
   * Rhythm = the larger of the amplitude and duration ratios to the
   * previous cycle of the chain (≥ 1): full up to `rhythmFull`, none at
   * SIMILAR_RATIO. The first cycle of a chain takes the second's.
   */
  rhythmFull: number;
  /** Weights of depth, clarity, duration and rhythm. */
  weights: readonly [number, number, number, number];
  /** Evidence of the held chain that opens a set. */
  threshold: number;
};

/**
 * Values of ADR-0010. The ramps are set from the cycle diagnosis
 * (tools/fixtures/cycles.ts, mp-full, dev, σ 0 / 0.003 / 0.005), not per
 * clip:
 * - depth 0.3 → 0.8 ROM spans: the first 3 reps of the core sets have p10
 *   0.84 (p5 0.74); negative squat cycles have median 0.35;
 * - at most 3 ROM spans: positive reps reach at most 1.68, while lying down
 *   moves the shoulders 7.9-22 push-up spans;
 * - clarity 3 → 12: negative cycles at σ 0.005 have median 5.1 (squat) and
 *   6.2 (push-up); the first reps at σ 0 have p10 9.0;
 * - duration 4 s → 8 s: positive reps last at most 3.9 s, negative cycles up
 *   to 6.5 s;
 * - rhythm 1.25: reps 2 and 3 have amplitude ratio p90 1.24 to the rep
 *   before.
 * Weights [1, 2, 1, 1] (clarity doubled), threshold 2 and clarity 0.5
 * before the jitter is measured: chosen by the rule of tools/fixtures/
 * evidence.ts on every dev subject (mp-full + mediapipe, native rate, σ 0 /
 * 0.003 / 0.005); 13 of 14 leave-one-subject-out folds pick the same set
 * (ADR-0010 "Kết quả LOSO").
 */
export const EVIDENCE: EvidenceParams = {
  depthFrom: 0.3,
  depthFull: 0.8,
  depthMax: 3,
  snrFrom: 3,
  snrFull: 12,
  clarityUnknown: 0.5,
  durFullMs: 4000,
  durZeroMs: 8000,
  rhythmFull: 1.25,
  weights: [1, 2, 1, 1],
  threshold: 2,
};
/** A set ends after no rep for max(IDLE_MS, IDLE_FACTOR × last duration). */
const IDLE_MS = 4000;
const IDLE_FACTOR = 2.5;
/** Rest pose: still for this long, varying less than STILL_FRACTION × min. */
const STILL_MS = 500;
const STILL_FRACTION = 0.1;
/** Tempo "bottom": samples within this share of the amplitude of the peak. */
const BOTTOM_BAND = 0.08;
/**
 * Re-anchor (R09): the swing back and the new departure must each reach
 * this fraction of the reference amplitude (and the minimum amplitude). A
 * bounce at the bottom of a deep squat (28° on mp-full at 15 fps, against
 * reps of 95°) is not a rep; a full oscillation from a stale rest is.
 */
export const REANCHOR_FRACTION = 0.5;
/**
 * Effective minimum amplitude = max(content `minAmplitude`, NOISE_K × the
 * jitter range measured in the start posture), at most NOISE_ROM_LIMIT of
 * the ROM span (R09, QC-R08 "Bổ sung" mục 4; noise.ts). k = 1: the largest
 * candidate that costs no correct rep clip and no phantom rep on the dev
 * clips at their own rate, over the mediapipe, mp-full, mp-lite and mlkit
 * exports; 1.5 and above lose clips. Leave-one-subject-out picks 1 for 11 of
 * 12 subjects and 1.5 for one (tools/fixtures/noiseK.ts, docs/adr/0006:
 * "Chọn k"). The threshold is the content value or the jitter measured in
 * session, whichever is larger. R10 (ADR-0010) swept k ∈ {1, 0} with the
 * evidence gate: every score was the same for both, so k stays 1 (the
 * earlier, safer candidate).
 */
export const NOISE_K = 1;
/** The noise threshold may take at most this share of the ROM span. */
export const NOISE_ROM_LIMIT = 0.5;

/** The signal's noise as the counter uses it (null before any signal). */
export type CounterNoise = {
  /**
   * Typical peak-to-peak jitter measured in the start posture (noise.ts),
   * NaN until measured.
   */
  jitter: number;
  /** The minimum amplitude in use. */
  minAmplitude: number;
  /** NOISE_ROM_LIMIT × ROM span (Infinity without a ROM). */
  limit: number;
  /** The jitter is above the limit: reps cannot be told from noise. */
  tooNoisy: boolean;
};

export type CounterState = 'rest' | 'peak';

type Sample = { t: number; v: number };
/** Trunk rise of one frame: torso lengths (v) and image units (h). */
type RiseSample = { t: number; v: number; h: number };
/** Signal and mid-hip of one frame since the cycle left rest (ADR-0027). */
type PathSample = { t: number; v: number; hipY: number };
/** Hip level of the rest: mean over the last frames before leaving it. */
const REST_HIP_MS = 250;
/** Frames that count as the low part of a cycle: share of its amplitude. */
const LOW_PART = 0.5;

/** Body position the engine reports every frame (aspect-correct units). */
export type BodyPosition = {
  /** Mid-hip x and torso length (for `maxHipDrift`). */
  x: number;
  torso: number;
  /** Mid-hip and mid-shoulder y (image y grows downwards). */
  hipY?: number;
  shoulderY?: number;
};

/**
 * A change of the held chain, for a provisional count on screen (R11,
 * QC-R10 "Quyết định PM" mục 3): a cycle was held as a possible first rep
 * of a set (`pending`), or held cycles were dropped without being counted
 * (`cancel`). Held cycles that open a set come out as reps (REP_DONE).
 */
export type PendingChange =
  | { kind: 'pending'; startT: number; endT: number; held: number }
  | { kind: 'cancel'; dropped: number };

type Cycle = {
  record: RepRecord;
  amplitude: number;
  /** In-session jitter when the cycle ended (NaN before measured). */
  jitter: number;
  startT: number;
  endT: number;
  /** Rest-side value the cycle left from (in the signal's units). */
  restV: number;
  /** Signal key the cycle was measured on. */
  key: string | null;
  /**
   * Rest value ÷ the signal's start body unit (ADR-0011), NaN without a
   * declared start posture or before the unit is estimated.
   */
  startRatio: number;
  /** Body unit length used (image units), NaN when none. */
  startUnit: number;
  /** Largest downward travel of mid-hip / mid-shoulder since leaving rest. */
  hipDrop: number;
  shoulderDrop: number;
  /** Leg length (thigh + shin) estimate when the cycle ended, NaN before. */
  legUnit: number;
  /**
   * ADR-0021: the most upright the trunk was while the signal rested at the
   * top of this cycle: the largest rise of the shoulders over the hips, in
   * the person's torso lengths (NaN when it could not be measured).
   */
  topRise: number;
  /**
   * How far the hips came down in the low part of the cycle, as a share of
   * the leg shortening the signal reports there (ADR-0027); NaN when it
   * could not be measured.
   */
  hipShare: number;
  /** Answer to the questions of ADR-0027 (`leftUpright`, `hipsDescended`). */
  movedWell: boolean;
};

/** What a cycle that left a rest shows of its movement (ADR-0027). */
type Top = Pick<Cycle, 'hipDrop' | 'shoulderDrop' | 'topRise' | 'hipShare'>;

/**
 * One completed cycle as the set gate saw it (diagnosis, R10): what the
 * counter knew when it decided. Tools only; the app passes no observer.
 */
export type CycleTrace = {
  startT: number;
  endT: number;
  durationMs: number;
  /** Excursion reached, in the signal's units. */
  amplitude: number;
  /** |rom.target − rom.start| of the signal, null without a ROM. */
  romSpan: number | null;
  /** In-session jitter (noise.ts), NaN before it is measured. */
  jitter: number;
  /** Minimum amplitude in use. */
  minAmplitude: number;
  /** A set was open when the cycle ended (after the idle check). */
  setOpen: boolean;
  /** Held cycles and their evidence after this cycle (0 once open). */
  chainLength: number;
  evidence: number;
  /** This cycle opened the set. */
  opened: boolean;
  /** Signal key the cycle was measured on. */
  key: string | null;
  /** Rest value the cycle left from, in the signal's own unit. */
  restValue: number;
  /** See Cycle.startRatio / startUnit (ADR-0011). */
  startRatio: number;
  startUnit: number;
  /** The start posture check refused the cycle as set evidence. */
  startRefused: boolean;
  /** See Cycle.hipDrop / shoulderDrop / legUnit (R11 part B diagnosis). */
  hipDrop: number;
  shoulderDrop: number;
  legUnit: number;
  /** See Cycle.topRise (ADR-0021). */
  topRise: number;
  /** See Cycle.hipShare (ADR-0027). */
  hipShare: number;
};

export type CounterOptions = {
  minRepMs: number;
  maxRepMs?: number;
  countAt?: RepCountAt;
  /** See CounterDef.maxHipDrift (torso lengths). */
  maxHipDrift?: number;
  /** Noise multiplier (default NOISE_K; evaluation sweeps it). */
  noiseK?: number;
  /** Counting allowed from the start (default true; ADR-0009). */
  armed?: boolean;
  /** Set opening evidence (default EVIDENCE; evaluation sweeps it). */
  evidence?: Partial<EvidenceParams>;
  /** Diagnosis only: called for every cycle the set gate decides on. */
  onCycle?: (c: CycleTrace) => void;
  /**
   * Start pose of the posture family (ADR-0021): a cycle is held as set
   * evidence only if, while the signal rested at its top, the shoulders
   * rose at least this many torso lengths over the hips. Undefined: the
   * family declares no start pose.
   */
  startMinRise?: number;
  /**
   * ADR-0027: a cycle that left a rest is held only if its trunk was this
   * upright there (torso lengths, posture.ts). Undefined: not asked.
   */
  uprightRise?: number;
  /** See CounterDef.hipDescent (ADR-0027). */
  hipDescent?: Pick<HipDescent, 'minShare' | 'minOfShoulders'>;
};

export class RepCounter {
  private signal: CounterSignal | null = null;
  private key: string | null = null;
  private st: CounterState = 'rest';
  /** Rest-side extreme since the last peak (rest value), and its cycle copy. */
  private r: number | null = null;
  private rStart = 0;
  /** Peak-side extreme of the current cycle. */
  private q = 0;
  /** Last time the signal was near rest: the start of the next cycle. */
  private leaveT = 0;
  private samples: Sample[] = [];
  private still: Sample[] = [];
  private stillSince: number | null = null;
  private extremeL: number | null = null;
  private extremeR: number | null = null;
  private faults = new Map<string, Severity>();
  /** First time this cycle reached PEAK_FRACTION of the reference. */
  private crossT: number | null = null;
  /** `peak` mode: the record already counted for this cycle. */
  private counted: RepRecord | null = null;
  /** Most restward value since the peak extreme (for re-anchoring). */
  private back: Sample | null = null;

  private activeSet = false;
  /**
   * Held chain (R10): consecutive alike cycles since the last break, not
   * counted yet. When their evidence opens the set they all count (rule f).
   */
  private chain: Cycle[] = [];
  /**
   * The last cycle of the chain a new cycle broke (not alike it). When the
   * set then opens it may still count as the set's first rep (QC-R07 rule a).
   */
  private held: Cycle | null = null;
  private readonly ev: EvidenceParams;
  /** Hip x and torso length now and when the cycle left rest. */
  private pos: BodyPosition | null = null;
  private posAtLeave: BodyPosition | null = null;
  /** Lowest mid-hip / mid-shoulder (largest y) since leaving rest. */
  private lowHip = Number.NaN;
  private lowShoulder = Number.NaN;
  /** Body units of the person (engine), for the start posture. */
  private body: BodyUnits | null = null;
  /**
   * ADR-0021: trunk rise of the frame being fed (torso lengths, NaN when
   * unknown), of the frames of this rest at the top, and the largest of
   * them, fixed when the cycle in progress left rest.
   */
  private rise = Number.NaN;
  private riseH = Number.NaN;
  private rises: RiseSample[] = [];
  private topRise = Number.NaN;
  /**
   * The same top in image units, and the body units' generation it was
   * read in: a cycle judged after the body units started again (the person
   * stepped back) re-reads its top in the new torso length (ADR-0011
   * addendum R15-A8).
   */
  private topRiseH = Number.NaN;
  private topGen = 0;
  /** Hip level of the current rest and the way since leaving it. */
  private restHips: Array<{ t: number; y: number }> = [];
  private path: PathSample[] = [];
  /** ADR-0027: this cycle began at a turning point of the one before. */
  private turned = false;
  /** ADR-0027: the answer of the latest cycle, for a turned one after it. */
  private movedWell = true;
  /** Held-chain changes not yet read by the engine (R11). */
  private pendingChanges: PendingChange[] = [];
  private lastEnd: number | null = null;
  private lastDur = 0;
  private amplitudes: number[] = [];
  private count = 0;
  /** Noise floor per signal key, measured in the start posture. */
  private floors = new Map<string, NoiseFloor>();
  /** The posture gate has been ok long enough to measure noise. */
  private settled = false;
  /**
   * The set began since the posture was taken (a rep counted, or the signal
   * went half the ROM span from rest): no more noise samples.
   */
  private moved = false;
  /**
   * ADR-0009: counting is allowed from this time on (null: disarmed). A
   * cycle that left rest before it never counts, nor serves as evidence.
   */
  private armedAt: number | null;

  constructor(private readonly opts: CounterOptions) {
    this.armedAt = opts.armed === false ? null : -Infinity;
    this.ev = { ...EVIDENCE, ...opts.evidence };
  }

  /**
   * Allows counting from time `t` (the coach's "go", ADR-0009). Cycles held
   * before it are dropped and a new set must open; the noise floor and the
   * signal stay.
   */
  arm(t: number): void {
    this.armedAt = t;
    this.closeSet();
  }

  /** Stops counting (end of the set): the open set and held cycles go. */
  disarm(): void {
    this.armedAt = null;
    this.closeSet();
  }

  get armed(): boolean {
    return this.armedAt !== null;
  }

  /** The cycle that left rest at `startT` may count. */
  private armedFor(startT: number): boolean {
    return this.armedAt !== null && startT >= this.armedAt;
  }

  private closeSet(): void {
    this.activeSet = false;
    this.dropChain();
    this.held = null;
  }

  /** Drops the held chain; its cycles were not reps (R11 `cancel`). */
  private dropChain(): void {
    if (this.chain.length) {
      this.pendingChanges.push({ kind: 'cancel', dropped: this.chain.length });
    }
    this.chain = [];
  }

  /** Held-chain changes since the last call (R11), oldest first. */
  drainPending(): PendingChange[] {
    const out = this.pendingChanges;
    this.pendingChanges = [];
    return out;
  }

  /** Cycles currently held as a possible set start (shown provisionally). */
  get heldCount(): number {
    return this.chain.length;
  }

  /** Body units the start posture is checked in (ADR-0011). */
  setBody(body: BodyUnits | null): void {
    this.body = body;
  }

  /** Called every frame by the engine (gate ok for NOISE_SETTLE_MS). */
  setSettled(on: boolean): void {
    this.settled = on;
  }

  private floor(): NoiseFloor | null {
    if (!this.signal || this.key === null) return null;
    let f = this.floors.get(this.key);
    if (!f) {
      // A window of movement at least the content minimum is not jitter
      // (ADR-0026).
      f = new NoiseFloor(
        this.signal.scale === 'rest',
        this.signal.minAmplitude
      );
      this.floors.set(this.key, f);
    }
    return f;
  }

  /** Current noise and threshold of the active signal. */
  get noise(): CounterNoise | null {
    const sig = this.signal;
    if (!sig) return null;
    const jitter = this.floor()?.jitter ?? Number.NaN;
    const limit = sig.rom
      ? NOISE_ROM_LIMIT * Math.abs(sig.rom.target - sig.rom.start)
      : Infinity;
    const kJitter = Number.isFinite(jitter)
      ? (this.opts.noiseK ?? NOISE_K) * jitter
      : 0;
    return {
      jitter,
      minAmplitude: Math.min(Math.max(sig.minAmplitude, kJitter), limit),
      limit,
      // R10: the jitter itself, not k × jitter. Whether k raises the
      // minimum amplitude is a separate choice (ADR-0010); k = 0 must not
      // turn the timer-mode switch off.
      tooNoisy: Number.isFinite(jitter) && jitter > limit,
    };
  }

  /** Minimum amplitude in use (content value until noise is measured). */
  private get minAmp(): number {
    return this.noise?.minAmplitude ?? Number.NaN;
  }

  get state(): CounterState {
    return this.st;
  }

  /** True once two similar cycles started a set (ADR-0004 §4). */
  get active(): boolean {
    return this.activeSet;
  }

  get signalKey(): string | null {
    return this.key;
  }

  /** End time of the last completed cycle, or null. */
  get lastCycleEnd(): number | null {
    return this.lastEnd;
  }

  /**
   * Uses `signal` from now on. A different key (view or fallback change)
   * abandons the cycle in progress; counted reps and the active set stay.
   */
  setSignal(signal: CounterSignal, key: string): void {
    if (key === this.key) return;
    this.signal = signal;
    this.key = key;
    this.restartCycle();
    this.r = null;
    this.amplitudes = [];
    // A held cycle's rest value is in the old signal's units.
    this.held = null;
  }

  /** Reference amplitude: median of the last 3 cycles, else the minimum. */
  get referenceAmplitude(): number {
    const sig = this.signal;
    if (!sig) return Number.NaN;
    const last = this.amplitudes.slice(-3).sort((a, b) => a - b);
    const min = this.minAmp;
    if (last.length === 0) return min;
    return Math.max(min, last[Math.floor(last.length / 2)]!);
  }

  /** Excursion of `v` from `rest` towards the peak, in the signal's scale. */
  private excursion(v: number, rest: number): number {
    const sig = this.signal!;
    const raw = sig.direction === 'decrease' ? rest - v : v - rest;
    if (sig.scale === 'rest') return rest > 0 ? raw / rest : Number.NaN;
    return raw;
  }

  /** Current excursion (from the rest value of the cycle when at peak). */
  private currentExcursion(v: number): number {
    if (this.r === null) return Number.NaN;
    return this.excursion(v, this.st === 'peak' ? this.rStart : this.r);
  }

  private lastValue: number | null = null;

  /**
   * Zone of the last value for `inZone` rules: `rest` or `peak` when clearly
   * inside, null in between or before any value.
   */
  zone(): CounterState | null {
    if (this.lastValue === null || !this.signal) return null;
    const e = this.currentExcursion(this.lastValue);
    if (Number.isNaN(e)) return null;
    const ref = this.referenceAmplitude;
    if (e >= PEAK_FRACTION * ref) return 'peak';
    if (e <= REST_ZONE_FRACTION * ref) return 'rest';
    return null;
  }

  /** Still in the rest pose for ≥ 0.5 s: a moment to take personal baselines. */
  get atRestStill(): boolean {
    return this.stillSince !== null;
  }

  /** Current body position, same units (for `maxHipDrift`, drops). */
  setPosition(p: BodyPosition | null): void {
    this.pos = p;
  }

  /**
   * Trunk rise of the frame about to be fed (ADR-0021): shoulders over hips
   * along the image vertical, in the person's torso lengths; NaN when it
   * cannot be measured. `height`: the same rise in image units, when the
   * caller knows it (NaN otherwise).
   */
  setTrunkRise(rise: number, height = Number.NaN): void {
    this.rise = rise;
    this.riseH = height;
  }

  /**
   * Keeps the current frame's trunk rise as part of this rest at the top.
   * A rest never reaches further back than a chain's pause may last.
   */
  private noteRise(t: number): void {
    if (Number.isFinite(this.rise) || Number.isFinite(this.riseH)) {
      this.rises.push({ t, v: this.rise, h: this.riseH });
    }
    while (this.rises.length && t - this.rises[0]!.t > PAIR_GAP_MS) {
      this.rises.shift();
    }
  }

  /**
   * Fixes the most upright trunk of this rest (NaN when none was measured),
   * in torso lengths and in image units, with the body units' generation.
   */
  private fixTop(): void {
    let rise = Number.NaN;
    let h = Number.NaN;
    for (const s of this.rises) {
      if (Number.isFinite(s.v) && !(s.v <= rise)) rise = s.v;
      if (Number.isFinite(s.h) && !(s.h <= h)) h = s.h;
    }
    this.topRise = rise;
    this.topRiseH = h;
    this.topGen = this.body?.generation ?? 0;
  }

  /** Keeps the hip level of the rest frame being fed. */
  private noteRestHip(t: number): void {
    this.path = [];
    const y = this.pos?.hipY;
    if (y !== undefined) this.restHips.push({ t, y });
    while (this.restHips.length && t - this.restHips[0]!.t > REST_HIP_MS) {
      this.restHips.shift();
    }
  }

  private notePath(t: number, v: number): void {
    this.path.push({ t, v, hipY: this.pos?.hipY ?? Number.NaN });
  }

  /** See Cycle.hipShare. `rest`: the rest value of the cycle ending at `t`. */
  private hipShareOf(rest: number, end: number): number {
    const unit = this.legShortening(rest, this.q);
    if (!(unit > 0) || !this.restHips.length) return Number.NaN;
    const level =
      this.restHips.reduce((s, x) => s + x.y, 0) / this.restHips.length;
    const low = LOW_PART * this.excursion(this.q, rest);
    let down = 0;
    let shorter = 0;
    for (const s of this.path) {
      if (s.t > end || Number.isNaN(s.hipY)) continue;
      if (!(this.excursion(s.v, rest) >= low)) continue;
      down += s.hipY - level;
      shorter += this.legShortening(rest, s.v);
    }
    return shorter > 0 ? down / shorter : Number.NaN;
  }

  /**
   * How much shorter hip to ankle got between two signal values, in the
   * hips' own units: read directly from a distance signal, or from the knee
   * angle with thigh and shin about equally long (half the leg each).
   */
  private legShortening(from: number, to: number): number {
    const sig = this.signal!;
    if (sig.scale === 'rest') return from - to;
    const leg = this.body?.length('leg') ?? Number.NaN;
    const half = (deg: number) => Math.sin((deg * Math.PI) / 360);
    return leg * (half(from) - half(to));
  }

  /**
   * The top's rise as the cycle is judged: in the torso length of now when
   * the body units started again since it was read (NaN, so not checked,
   * until the new torso length is known).
   */
  private topRiseNow(): number {
    const body = this.body;
    if (!body || body.generation === this.topGen) return this.topRise;
    const torso = body.length('torso');
    return torso > 0 ? this.topRiseH / torso : Number.NaN;
  }

  /** The cycle starts again from here: lowest points restart. */
  private markLeave(): void {
    this.posAtLeave = this.pos;
    this.lowHip = this.pos?.hipY ?? Number.NaN;
    this.lowShoulder = this.pos?.shoulderY ?? Number.NaN;
  }

  private trackLow(): void {
    const p = this.pos;
    if (!p) return;
    if (p.hipY !== undefined && !(p.hipY <= this.lowHip)) this.lowHip = p.hipY;
    if (p.shoulderY !== undefined && !(p.shoulderY <= this.lowShoulder)) {
      this.lowShoulder = p.shoulderY;
    }
  }

  addFaults(faults: Iterable<[string, Severity]>): void {
    if (this.st !== 'peak') return;
    for (const [id, sev] of faults) this.faults.set(id, sev);
  }

  /**
   * Feeds one value of the active signal (and, for sideless joint angles, the
   * same measure per side). Returns the reps counted on this frame, in order
   * (up to two when a set starts).
   */
  update(
    t: number,
    v: number,
    sides?: { left: number; right: number }
  ): RepRecord[] {
    const sig = this.signal;
    if (!sig || Number.isNaN(v)) return [];
    this.lastValue = v;
    this.sampleNoise(t, v);
    if (this.r === null) {
      this.r = v;
      this.leaveT = t;
      this.markLeave();
      this.samples = [{ t, v }];
      this.rises = [];
      this.noteRise(t);
      return [];
    }
    this.trackLow();
    const out =
      this.st === 'rest'
        ? this.updateRest(t, v, sides)
        : this.updatePeak(t, v, sides);
    if (out.length) this.markMoved();
    return out;
  }

  /**
   * Start posture samples for the noise floor (noise.ts). Jitter larger
   * than the content value leaves rest at once, so before the floor is
   * measured leaving rest does not end the measure; the set beginning does
   * (a rep counted, or half the ROM span from the start posture's level).
   * Once the floor is measured, leaving rest past the threshold it set ends
   * it, so slow movement never dilutes the jitter. Without a ROM the first
   * departure from rest ends it. A window that is movement (a smooth curve
   * at least the content minimum, ADR-0026) ends it too and is not jitter:
   * the gate may settle during a rep.
   */
  private sampleNoise(t: number, v: number): void {
    const floor = this.floor();
    if (!floor) return;
    if (this.settled && !this.moved && this.r !== null) {
      // Distance from the start posture's median level: the rest value of
      // the counter follows the noise's extremes.
      const rom = this.signal!.rom;
      const level = Number.isNaN(floor.level) ? this.r : floor.level;
      const far = rom
        ? this.excursion(v, level) >=
          NOISE_ROM_LIMIT * Math.abs(rom.target - rom.start)
        : this.st !== 'rest';
      // Once measured, leaving rest past the threshold it set is movement.
      if (far || (floor.ready && this.st !== 'rest')) this.markMoved();
    }
    if (this.settled && !this.moved) {
      floor.add(t, v);
      // ADR-0026: a window of movement means the set began.
      if (floor.sawMovement) this.markMoved();
    } else floor.break();
  }

  private markMoved(): void {
    this.moved = true;
    this.floor()?.break();
  }

  private restward(a: number, b: number): boolean {
    return this.signal!.direction === 'decrease' ? a > b : a < b;
  }

  private updateRest(
    t: number,
    v: number,
    sides?: { left: number; right: number }
  ): RepRecord[] {
    const min = this.minAmp;
    this.noteRise(t);
    if (this.restward(v, this.r!)) this.r = v;
    const e = this.excursion(v, this.r!);
    if (Number.isNaN(e)) return [];
    if (e <= REST_BAND * min) {
      this.leaveT = t;
      this.markLeave();
      this.samples = [{ t, v }];
      this.noteRestHip(t);
      this.expireChain();
    } else {
      this.samples.push({ t, v });
      this.notePath(t, v);
    }
    this.trackStill(t, v, e);
    if (e < min) return [];
    this.fixTop();
    this.st = 'peak';
    this.rStart = this.r!;
    this.q = v;
    this.stillSince = null;
    this.still = [];
    this.trackSides(sides);
    return this.updatePeak(t, v, sides, true);
  }

  private trackStill(t: number, v: number, e: number): void {
    const sig = this.signal!;
    const min = this.minAmp;
    if (e > REST_BAND * min) {
      this.still = [];
      this.stillSince = null;
      return;
    }
    this.still.push({ t, v });
    while (this.still.length && t - this.still[0]!.t > STILL_MS) {
      this.still.shift();
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of this.still) {
      lo = Math.min(lo, s.v);
      hi = Math.max(hi, s.v);
    }
    const spread =
      sig.scale === 'rest' && this.r! > 0 ? (hi - lo) / this.r! : hi - lo;
    const spans = t - this.still[0]!.t >= STILL_MS * 0.9;
    if (spans && spread < STILL_FRACTION * min) {
      this.stillSince ??= t;
    } else {
      this.stillSince = null;
    }
  }

  private trackSides(sides?: { left: number; right: number }): void {
    if (!sides) return;
    const better = (a: number | null, b: number) =>
      Number.isNaN(b) ? a : a === null || !this.restward(b, a) ? b : a;
    this.extremeL = better(this.extremeL, sides.left);
    this.extremeR = better(this.extremeR, sides.right);
  }

  private updatePeak(
    t: number,
    v: number,
    sides?: { left: number; right: number },
    entering = false
  ): RepRecord[] {
    const out: RepRecord[] = [];
    if (!entering) {
      this.samples.push({ t, v });
      this.notePath(t, v);
      if (!this.restward(v, this.q)) {
        this.q = v;
        this.back = null;
      } else if (this.back === null || this.restward(v, this.back.v)) {
        this.back = { t, v };
      }
      this.trackSides(sides);
    }
    const reached = this.excursion(this.q, this.rStart);
    if (this.crossT === null && reached >= PEAK_FRACTION * this.refForCycle()) {
      this.crossT = t;
      const early = this.countAtPeak(t);
      if (early) out.push(early);
    }
    const amp = Math.abs(this.rStart - this.q);
    if (Math.abs(v - this.q) >= RETURN_FRACTION * amp && amp > 0) {
      out.push(...this.complete(t, v));
      return out;
    }
    // Re-anchor (ADR-0004 §2): the signal came back by at least the minimum
    // amplitude without reaching 65% of the way to a stale rest value (e.g.
    // lying with straight legs before bending the knees for sit-ups), then
    // set off again by at least the minimum. That was a full oscillation:
    // close the cycle where it turned, and start the next one there.
    const b = this.back;
    const min = Math.max(this.minAmp, REANCHOR_FRACTION * this.refForCycle());
    if (
      b !== null &&
      this.excursion(this.q, b.v) >= min &&
      this.excursion(v, b.v) >= min
    ) {
      out.push(...this.complete(b.t, b.v, b.v));
      this.samples = this.samples.filter((x) => x.t >= b.t);
      out.push(...this.updateRest(t, v, sides));
    }
    return out;
  }

  /** Reference fixed for the whole cycle (amplitudes change at its end). */
  private refForCycle(): number {
    return this.referenceAmplitude;
  }

  private refreshActive(startT: number): void {
    if (!this.activeSet || this.lastEnd === null) return;
    const idle = Math.max(IDLE_MS, IDLE_FACTOR * this.lastDur);
    if (startT - this.lastEnd > idle) this.closeSet();
  }

  /** `countAt: peak` inside an active set: count when the peak is reached. */
  private countAtPeak(t: number): RepRecord | null {
    if (this.opts.countAt !== 'peak') return null;
    if (!this.armedFor(this.leaveT)) return null;
    this.refreshActive(this.leaveT);
    if (!this.activeSet) return null;
    // Only part of the cycle has happened: a quarter of minRepMs only
    // filters flicker (as in the R03 counter).
    if (t - this.leaveT < this.opts.minRepMs / 4) return null;
    this.count += 1;
    this.counted = this.buildRecord(this.count, this.leaveT, t, t);
    return this.counted;
  }

  /**
   * Ends the cycle at time `t` with value `v`. `anchor`: the turning point
   * of a re-anchored cycle, whose amplitude is then measured from it.
   */
  private complete(t: number, v: number, anchor?: number): RepRecord[] {
    const start = this.leaveT;
    const dur = t - start;
    const amplitude = this.excursion(this.q, anchor ?? this.rStart);
    const counted = this.counted;
    const out: RepRecord[] = [];
    const restV = anchor ?? this.rStart;
    const leave = this.posAtLeave;
    const top: Top = {
      hipDrop: this.lowHip - (leave?.hipY ?? Number.NaN),
      shoulderDrop: this.lowShoulder - (leave?.shoulderY ?? Number.NaN),
      topRise: this.topRiseNow(),
      hipShare: this.hipShareOf(restV, t),
    };
    // ADR-0027: a turned cycle has no top of its own; it goes on with the
    // movement of the cycle before it and shares that one's answer.
    if (!this.turned) {
      this.movedWell = this.leftUpright(top) && this.hipsDescended(top);
    }
    if (counted) {
      // Already counted at the peak: complete that record, no second rep.
      Object.assign(
        counted,
        this.buildRecord(counted.index, start, t, counted.countT)
      );
      this.noteCycle(t, dur, amplitude);
    } else if (this.drifted()) {
      // A step, not a rep: it also breaks the held chain (ADR-0004 §8).
      this.dropChain();
      this.held = null;
    } else if (dur >= this.opts.minRepMs) {
      const countT = this.opts.countAt === 'peak' ? (this.crossT ?? t) : t;
      const startDef = this.signal!.start;
      const startUnit =
        startDef && this.body ? this.body.length(startDef.unit) : Number.NaN;
      const cycle: Cycle = {
        record: this.buildRecord(0, start, t, countT),
        amplitude,
        jitter: this.floor()?.jitter ?? Number.NaN,
        startT: start,
        endT: t,
        restV,
        key: this.key,
        startRatio: startUnit > 0 ? restV / startUnit : Number.NaN,
        startUnit,
        legUnit: this.body?.length('leg') ?? Number.NaN,
        ...top,
        movedWell: this.movedWell,
      };
      out.push(...this.gate(cycle));
      this.noteCycle(t, dur, amplitude);
    }
    const kept = this.samples;
    this.restartCycle();
    if (anchor === undefined) this.noteRestHip(t);
    else this.turned = true;
    this.r = v;
    this.leaveT = t;
    this.markLeave();
    // The next rest starts on this frame; a re-anchored cycle ended on an
    // earlier one, and the frame now being fed is noted by updateRest.
    if (anchor === undefined) this.noteRise(t);
    this.samples = anchor === undefined ? [{ t, v }] : kept;
    return out;
  }

  /**
   * Start posture in body units (ADR-0011): the rest value over the
   * person's body unit lies in the declared bounds. Unknown (no estimate
   * yet) passes: the signal's own joints are visible, so the unit's joints
   * almost always are; the case is reported by the tools.
   */
  private startOk(c: Cycle): boolean {
    const s = this.signal!.start;
    if (s && Number.isFinite(c.startRatio)) {
      if (s.min !== undefined && c.startRatio < s.min) return false;
      if (s.max !== undefined && c.startRatio > s.max) return false;
    }
    // ADR-0021: the top of the cycle showed the family's start pose. Not
    // measured (NaN) passes, as above.
    const rise = this.opts.startMinRise;
    if (rise !== undefined && c.topRise < rise) return false;
    return c.movedWell;
  }

  /** ADR-0027: the trunk was upright at the rest. Not measured passes. */
  private leftUpright(c: Top): boolean {
    const upright = this.opts.uprightRise;
    return upright === undefined || !(c.topRise < upright);
  }

  /**
   * ADR-0027: the hips came down about as far as the signal says the legs
   * got shorter (not a knee lift or a step), and took part in the drop of
   * the shoulders (not a bend to the floor). Not measured passes.
   */
  private hipsDescended(c: Top): boolean {
    const d = this.opts.hipDescent;
    if (!d) return true;
    if (c.hipShare < d.minShare) return false;
    return !(
      c.shoulderDrop > 0 && c.hipDrop < d.minOfShoulders * c.shoulderDrop
    );
  }

  /**
   * The held chain can no longer grow: the next cycle cannot start before
   * `leaveT`, already further from the chain's last cycle than a pair may
   * be apart. Dropping it now changes no count (the same gap test would
   * refuse it) and tells the screen at once (R11 `cancel`).
   */
  private expireChain(): void {
    const p = this.chain.at(-1);
    if (!p || this.activeSet) return;
    if (this.leaveT - p.endT > Math.max(PAIR_GAP_MS, p.endT - p.startT)) {
      this.dropChain();
    }
  }

  /** True when `rest` is on the start side of the declared ROM. */
  private startsAtRest(rest: number): boolean {
    const sig = this.signal!;
    if (!sig.rom || sig.scale === 'rest') return true;
    return (
      romPercent(sig.rom.start, sig.rom.target, rest) <= REST_START_MAX_PCT
    );
  }

  private drifted(): boolean {
    const max = this.opts.maxHipDrift;
    if (max === undefined || this.pos === null || this.posAtLeave === null) {
      return false;
    }
    const torso = (this.pos.torso + this.posAtLeave.torso) / 2;
    return Math.abs(this.pos.x - this.posAtLeave.x) > max * torso;
  }

  private noteCycle(t: number, dur: number, amplitude: number): void {
    this.lastEnd = t;
    this.lastDur = dur;
    this.amplitudes.push(amplitude);
    if (this.amplitudes.length > 3) this.amplitudes.shift();
  }

  /** Active-set gate (ADR-0004 §4; R10: accumulated evidence, ADR-0010). */
  private gate(c: Cycle): RepRecord[] {
    if (!this.armedFor(c.startT)) {
      // Before the "go" (ADR-0009): not a rep, and no evidence for a set.
      this.closeSet();
      return [];
    }
    this.refreshActive(c.startT);
    if (this.activeSet) {
      this.trace(c, false);
      return [this.emit(c)];
    }
    // A set starts from the rest posture: a cycle at the far end of the ROM
    // can neither start nor join a chain (R08). Inside a set, re-anchored
    // cycles may rest part-way (arms not fully down between raises).
    // R11 (ADR-0011): nor can a cycle whose rest is not the exercise's
    // start posture in the person's own body units (lying on the back
    // reads as push-up "rest" with the shoulders a fifth of an arm up).
    const okStart = this.startOk(c);
    if (!this.startsAtRest(c.restV) || !okStart) {
      this.dropChain();
      this.held = null;
      this.trace(c, false, !okStart);
      return [];
    }
    const p = this.chain.at(-1);
    if (
      p &&
      alike(p, c) &&
      this.leftFromRest(p, c) &&
      c.startT - p.endT <= Math.max(PAIR_GAP_MS, p.endT - p.startT)
    ) {
      this.chain.push(c);
    } else {
      this.dropChain();
      this.held = p ?? null;
      this.chain = [c];
    }
    if (this.chain.length < 2 || this.chainEvidence() < this.ev.threshold) {
      this.trace(c, false);
      this.pendingChanges.push({
        kind: 'pending',
        startT: c.startT,
        endT: c.endT,
        held: this.chain.length,
      });
      return [];
    }
    this.trace(c, true);
    const chain = this.chain;
    this.activeSet = true;
    const first = this.held && this.countsAsFirst(this.held, chain[0]!);
    this.chain = [];
    this.held = null;
    return [...(first ? [first] : []), ...chain].map((x) => this.emit(x));
  }

  /** Evidence of one held cycle (ADR-0010), in [0, 1]. */
  private cycleEvidence(c: Cycle, rhythm: number): number {
    const e = this.ev;
    const rom = this.signal?.rom;
    const span = rom ? Math.abs(rom.target - rom.start) : 0;
    let depth = 1;
    if (span > 0) {
      const frac = c.amplitude / span;
      if (frac > e.depthMax) return 0;
      depth = ramp(frac, e.depthFrom, e.depthFull);
    }
    const clarity =
      Number.isFinite(c.jitter) && c.jitter > 0
        ? ramp(c.amplitude / c.jitter, e.snrFrom, e.snrFull)
        : e.clarityUnknown;
    const dur = 1 - ramp(c.endT - c.startT, e.durFullMs, e.durZeroMs);
    const [wd, wc, wt, wr] = e.weights;
    const w = wd + wc + wt + wr;
    return w > 0 ? (wd * depth + wc * clarity + wt * dur + wr * rhythm) / w : 0;
  }

  /**
   * Sum of the held chain's evidence. Rhythm compares each cycle with the
   * one before it; the first cycle takes the second's.
   */
  private chainEvidence(): number {
    const ch = this.chain;
    if (ch.length < 2) return 0;
    let sum = 0;
    for (let i = 0; i < ch.length; i++) {
      const a = ch[Math.max(0, i - 1)]!;
      const b = ch[Math.max(1, i)]!;
      const rhythm =
        1 - ramp(likeness(a, b), this.ev.rhythmFull, SIMILAR_RATIO);
      sum += this.cycleEvidence(ch[i]!, rhythm);
    }
    return sum;
  }

  private trace(c: Cycle, opened: boolean, startRefused = false): void {
    const cb = this.opts.onCycle;
    if (!cb) return;
    const rom = this.signal?.rom;
    cb({
      startT: c.startT,
      endT: c.endT,
      durationMs: c.endT - c.startT,
      amplitude: c.amplitude,
      romSpan: rom ? Math.abs(rom.target - rom.start) : null,
      jitter: c.jitter,
      minAmplitude: this.minAmp,
      setOpen: this.activeSet && !opened,
      chainLength: opened ? 0 : this.chain.length,
      evidence: opened ? 0 : this.chainEvidence(),
      opened,
      key: c.key,
      restValue: c.restV,
      startRatio: c.startRatio,
      startUnit: c.startUnit,
      startRefused,
      hipDrop: c.hipDrop,
      shoulderDrop: c.shoulderDrop,
      legUnit: c.legUnit,
      topRise: c.topRise,
      hipShare: c.hipShare,
    });
  }

  /**
   * QC-R07 rule (a): once the held chain opens the set, the cycle held
   * just before it still counts, even if it is not alike them (the first
   * rep after the countdown is often shallower), when it
   * - left from the rest level of the set: its rest value is no further
   *   towards the peak than REST_ZONE_FRACTION of the set's amplitude from
   *   where the confirming cycle left (a clip or a set that starts halfway
   *   down does not count);
   * - reached `minAmplitude` and
   * - ended no longer before the set than a pair may be apart, on the same
   *   signal (view) as the set.
   * Its ROM decides `valid` or `partial` as for any rep. Likeness only
   * confirms the set; it never drops this first rep.
   */
  private countsAsFirst(h: Cycle, p: Cycle): Cycle | null {
    const min = this.minAmp;
    const fromRest = this.leftFromRest(h, p);
    const near = p.startT - h.endT <= Math.max(PAIR_GAP_MS, h.endT - h.startT);
    const sameSignal = h.key === p.key && h.key === this.key;
    const ok = sameSignal && fromRest && h.amplitude >= min && near;
    return ok && this.startOk(h) ? h : null;
  }

  /**
   * Cycle `a` left from the rest level of cycle `b`: its rest value is no
   * further towards the peak than REST_ZONE_FRACTION of `b`'s amplitude.
   * Required of the held cycle (rule a) and, since R09, of the first cycle
   * of the confirming pair: when the counter starts mid-descent (a window
   * or a gate replay that begins part-way down), that half cycle is not a
   * rep, however alike its size.
   */
  private leftFromRest(a: Cycle, b: Cycle): boolean {
    return this.excursion(a.restV, b.restV) <= REST_ZONE_FRACTION * b.amplitude;
  }

  private emit(c: Cycle): RepRecord {
    this.count += 1;
    c.record.index = this.count;
    return c.record;
  }

  private buildRecord(
    index: number,
    start: number,
    t: number,
    countT: number
  ): RepRecord {
    const sig = this.signal!;
    const rom = sig.rom;
    const reachedOf = (x: number) =>
      sig.scale === 'rest' ? x / this.rStart : x;
    const pct = (x: number | null) =>
      rom && x !== null && Number.isFinite(reachedOf(x))
        ? Math.round(romPercent(rom.start, rom.target, reachedOf(x)))
        : null;
    const romPct = pct(this.q);
    const faults = [...this.faults.entries()].map(([ruleId, severity]) => ({
      ruleId,
      severity,
    }));
    const duration = t - start;
    const reached = reachedOf(this.q);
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
        sig.scale === 'rest'
          ? Math.round(reached * 100) / 100
          : Math.round(reached * 10) / 10,
      tempo: this.tempo(start, t),
      romLeftPct: sig.scale === 'rest' ? null : pct(this.extremeL),
      romRightPct: sig.scale === 'rest' ? null : pct(this.extremeR),
      faults,
      slow: this.opts.maxRepMs !== undefined && duration > this.opts.maxRepMs,
    };
  }

  private tempo(start: number, end: number): RepRecord['tempo'] {
    const amp = Math.abs(this.rStart - this.q);
    const near = this.samples.filter(
      (s) => Math.abs(s.v - this.q) <= BOTTOM_BAND * amp
    );
    if (near.length === 0) return null;
    const b0 = near[0]!.t;
    const b1 = near[near.length - 1]!.t;
    return {
      downMs: Math.max(0, b0 - start),
      bottomMs: b1 - b0,
      upMs: Math.max(0, end - b1),
    };
  }

  private restartCycle(): void {
    this.st = 'rest';
    this.samples = [];
    this.still = [];
    this.stillSince = null;
    this.extremeL = null;
    this.extremeR = null;
    this.faults.clear();
    this.crossT = null;
    this.counted = null;
    this.back = null;
    this.rises = [];
    this.restHips = [];
    this.path = [];
    this.turned = false;
  }

  /** Posture lost for long: drop the cycle, the held chain and the set. */
  abandon(): void {
    this.restartCycle();
    // The person takes the start posture again: it may be measured again.
    this.moved = false;
    this.floors.forEach((f) => f.break());
    this.r = null;
    this.lastValue = null;
    this.activeSet = false;
    this.dropChain();
    this.held = null;
  }

  reset(): void {
    this.abandon();
    this.signal = null;
    this.key = null;
    this.lastEnd = null;
    this.lastDur = 0;
    this.amplitudes = [];
    this.count = 0;
    this.floors.clear();
    this.settled = false;
    this.armedAt = this.opts.armed === false ? null : -Infinity;
    this.pendingChanges = [];
  }
}

function within(ratio: number): boolean {
  return ratio >= 1 / SIMILAR_RATIO && ratio <= SIMILAR_RATIO;
}

/** Larger of the amplitude and duration ratios of two cycles (≥ 1). */
function likeness(a: Cycle, b: Cycle): number {
  const r = (x: number, y: number) =>
    x > 0 && y > 0 ? Math.max(x / y, y / x) : Infinity;
  return Math.max(
    r(a.amplitude, b.amplitude),
    r(a.endT - a.startT, b.endT - b.startT)
  );
}

/** 0 at or below `from`, 1 at or above `full`, linear between. */
function ramp(x: number, from: number, full: number): number {
  if (!(full > from)) return x >= full ? 1 : 0;
  return Math.min(1, Math.max(0, (x - from) / (full - from)));
}

function alike(a: Cycle, b: Cycle): boolean {
  const da = a.endT - a.startT;
  const db = b.endT - b.startT;
  if (a.amplitude <= 0 || da <= 0) return false;
  return within(b.amplitude / a.amplitude) && within(db / da);
}
