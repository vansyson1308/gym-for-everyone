/**
 * Rep counter v2 (docs/adr/0004-rep-counter-v2.md): counts cycles of one 1-D
 * progress signal by relative amplitude with hysteresis, an absolute minimum
 * amplitude, and an "active set" gate against stray movements. Counting and
 * grading are separate: every counted cycle is a rep; its ROM, tempo and
 * faults decide whether it is `valid`, `partial` or `rejected`.
 */
import type { CounterSignal, RepCountAt, Severity } from './exercise';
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
/** Two cycles are alike when amplitude and duration ratios are in [½, 2]. */
const SIMILAR_RATIO = 2;
/** Longest pause between the two cycles that start a set (or 1 cycle). */
const PAIR_GAP_MS = 2000;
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
 * session, whichever is larger.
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
  /** k × jitter is above the limit: reps cannot be told from noise. */
  tooNoisy: boolean;
};

export type CounterState = 'rest' | 'peak';

type Sample = { t: number; v: number };

type Cycle = {
  record: RepRecord;
  amplitude: number;
  startT: number;
  endT: number;
  /** Rest-side value the cycle left from (in the signal's units). */
  restV: number;
  /** Signal key the cycle was measured on. */
  key: string | null;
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
  private pending: Cycle | null = null;
  /**
   * The cycle the pending one replaced (not alike it). When the set is then
   * confirmed it may still count as the set's first rep (QC-R07 rule a).
   */
  private held: Cycle | null = null;
  /** Hip x and torso length now and when the cycle left rest. */
  private pos: { x: number; torso: number } | null = null;
  private posAtLeave: { x: number; torso: number } | null = null;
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
    this.pending = null;
    this.held = null;
  }

  /** Called every frame by the engine (gate ok for NOISE_SETTLE_MS). */
  setSettled(on: boolean): void {
    this.settled = on;
  }

  private floor(): NoiseFloor | null {
    if (!this.signal || this.key === null) return null;
    let f = this.floors.get(this.key);
    if (!f) {
      f = new NoiseFloor(this.signal.scale === 'rest');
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
      tooNoisy: kJitter > limit,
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

  /** Current hip x and torso length, same units (for `maxHipDrift`). */
  setPosition(p: { x: number; torso: number } | null): void {
    this.pos = p;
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
      this.posAtLeave = this.pos;
      this.samples = [{ t, v }];
      return [];
    }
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
   * departure from rest ends it.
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
    if (this.settled && !this.moved) floor.add(t, v);
    else floor.break();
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
    if (this.restward(v, this.r!)) this.r = v;
    const e = this.excursion(v, this.r!);
    if (Number.isNaN(e)) return [];
    if (e <= REST_BAND * min) {
      this.leaveT = t;
      this.posAtLeave = this.pos;
      this.samples = [{ t, v }];
    } else {
      this.samples.push({ t, v });
    }
    this.trackStill(t, v, e);
    if (e < min) return [];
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
    if (startT - this.lastEnd > idle) {
      this.activeSet = false;
      this.pending = null;
      this.held = null;
    }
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
    if (counted) {
      // Already counted at the peak: complete that record, no second rep.
      Object.assign(
        counted,
        this.buildRecord(counted.index, start, t, counted.countT)
      );
      this.noteCycle(t, dur, amplitude);
    } else if (this.drifted()) {
      // A step, not a rep: it also breaks a pending pair (ADR-0004 §8).
      this.pending = null;
      this.held = null;
    } else if (dur >= this.opts.minRepMs) {
      const countT = this.opts.countAt === 'peak' ? (this.crossT ?? t) : t;
      const cycle: Cycle = {
        record: this.buildRecord(0, start, t, countT),
        amplitude,
        startT: start,
        endT: t,
        restV: anchor ?? this.rStart,
        key: this.key,
      };
      out.push(...this.gate(cycle));
      this.noteCycle(t, dur, amplitude);
    }
    const kept = this.samples;
    this.restartCycle();
    this.r = v;
    this.leaveT = t;
    this.posAtLeave = this.pos;
    this.samples = anchor === undefined ? [{ t, v }] : kept;
    return out;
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

  /** Active-set gate (ADR-0004 §4). */
  private gate(c: Cycle): RepRecord[] {
    if (!this.armedFor(c.startT)) {
      // Before the "go" (ADR-0009): not a rep, and no evidence for a set.
      this.closeSet();
      return [];
    }
    this.refreshActive(c.startT);
    if (this.activeSet) return [this.emit(c)];
    // A set starts from the rest posture: a cycle at the far end of the ROM
    // can neither start nor confirm one (R08). Inside a set, re-anchored
    // cycles may rest part-way (arms not fully down between raises).
    if (!this.startsAtRest(c.restV)) {
      this.pending = null;
      this.held = null;
      return [];
    }
    const p = this.pending;
    if (
      p &&
      alike(p, c) &&
      this.leftFromRest(p, c) &&
      c.startT - p.endT <= Math.max(PAIR_GAP_MS, p.endT - p.startT)
    ) {
      this.activeSet = true;
      this.pending = null;
      const first = this.held && this.countsAsFirst(this.held, p);
      this.held = null;
      return first
        ? [this.emit(first), this.emit(p), this.emit(c)]
        : [this.emit(p), this.emit(c)];
    }
    this.held = p;
    this.pending = c;
    return [];
  }

  /**
   * QC-R07 rule (a): once two alike cycles confirm the set, the cycle held
   * just before them still counts, even if it is not alike them (the first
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
    return sameSignal && fromRest && h.amplitude >= min && near ? h : null;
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
  }

  /** Posture lost for long: drop the cycle, the pending cycle and the set. */
  abandon(): void {
    this.restartCycle();
    // The person takes the start posture again: it may be measured again.
    this.moved = false;
    this.floors.forEach((f) => f.break());
    this.r = null;
    this.lastValue = null;
    this.activeSet = false;
    this.pending = null;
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
  }
}

function within(ratio: number): boolean {
  return ratio >= 1 / SIMILAR_RATIO && ratio <= SIMILAR_RATIO;
}

function alike(a: Cycle, b: Cycle): boolean {
  const da = a.endT - a.startT;
  const db = b.endT - b.startT;
  if (a.amplitude <= 0 || da <= 0) return false;
  return within(b.amplitude / a.amplitude) && within(db / da);
}
