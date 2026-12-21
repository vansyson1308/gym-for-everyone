/**
 * Stance (weight-bearing) leg of single-leg tasks (ADR-0025, R16 second
 * pass). The stance foot is planted on its support, so its ankle barely moves
 * in the image while the free foot follows the hip, drops to the floor or is
 * held up. The stance leg is therefore the leg whose ankle moves least.
 *
 * - `StanceTracker`: causal, frame by frame (count signal `stance_ankle`):
 *   vertical range of each ankle over the last STANCE_WINDOW_MS; decided
 *   when the ranges differ by more than STANCE_MARGIN leg lengths, then kept
 *   until the other ankle is clearly the stiller one.
 * - `repStance`: per rep, from the ankle ranges over the whole rep.
 *
 * Step-down (R16 third pass): the free foot never rises above the stance
 * foot, so the stance ankle is the higher ankle in each frame (`high_ankle`),
 * chosen by position so that swapped left/right labels do not matter.
 * `HighAnkleFilter` picks it from the raw frame and smooths the picked point.
 */
import { higherAnkle, resolvePoint, type Point, type Side } from './joints';
import type { Landmark } from './pose';
import {
  DEFAULT_ONE_EURO,
  OneEuroFilter,
  type OneEuroParams,
} from './smoothing';

/** Trailing window of the causal stance tracker, ms. */
export const STANCE_WINDOW_MS = 1000;
/** Ankle ranges must differ by more than this share of the leg length. */
export const STANCE_MARGIN = 0.05;
/** A rep's stance needs both ankles seen in at least this share of frames. */
export const STANCE_MIN_SEEN = 0.5;

/** Vertical range (max − min) of the finite values in [a, b]; NaN if none. */
export function verticalRange(
  y: ArrayLike<number>,
  a: number,
  b: number
): number {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let i = a; i <= b; i++) {
    const v = y[i]!;
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi >= lo ? hi - lo : Number.NaN;
}

/**
 * Decision of the stance side from the two ankle ranges: the stiller ankle
 * when the ranges differ by more than `margin`, else `current` (null when
 * undecided). A decided side changes only when the other ankle is stiller by
 * more than `margin`.
 */
export function decideStance(
  rangeLeft: number,
  rangeRight: number,
  margin: number,
  current: Side | null
): Side | null {
  if (!Number.isFinite(rangeLeft) || !Number.isFinite(rangeRight)) {
    return current;
  }
  if (!(margin > 0)) return current;
  if (rangeLeft + margin < rangeRight) return 'left';
  if (rangeRight + margin < rangeLeft) return 'right';
  return current;
}

type Sample = { t: number; l: number; r: number };

/** Causal stance tracker for the `stance_ankle` point (count signal). */
export class StanceTracker {
  private readonly samples: Sample[] = [];
  private legLength = 0;
  private side: Side | null = null;

  constructor(
    private readonly minVis: number,
    private readonly windowMs = STANCE_WINDOW_MS,
    private readonly margin = STANCE_MARGIN
  ) {}

  /** Adds a frame and returns the stance side (null while undecided). */
  update(lm: readonly Landmark[], aspect: number, t: number): Side | null {
    const ankleY = (side: Side) => {
      const p = resolvePoint(lm, `${side}_ankle`, side, aspect);
      return p && p.v >= this.minVis ? p.y : Number.NaN;
    };
    for (const side of ['left', 'right'] as const) {
      const hip = resolvePoint(lm, `${side}_hip`, side, aspect);
      const ankle = resolvePoint(lm, `${side}_ankle`, side, aspect);
      if (hip && ankle && hip.v >= this.minVis && ankle.v >= this.minVis) {
        const d = Math.hypot(ankle.x - hip.x, ankle.y - hip.y);
        if (d > this.legLength) this.legLength = d;
      }
    }
    this.samples.push({ t, l: ankleY('left'), r: ankleY('right') });
    while (this.samples.length > 0 && this.samples[0]!.t < t - this.windowMs) {
      this.samples.shift();
    }
    const ys = (k: 'l' | 'r') => this.samples.map((s) => s[k]);
    const l = ys('l');
    const r = ys('r');
    this.side = decideStance(
      verticalRange(l, 0, l.length - 1),
      verticalRange(r, 0, r.length - 1),
      this.margin * this.legLength,
      this.side
    );
    return this.side;
  }

  get current(): Side | null {
    return this.side;
  }

  reset(): void {
    this.samples.length = 0;
    this.legLength = 0;
    this.side = null;
  }
}

/**
 * Stance side of one rep (frames a..b): the ankle with the smaller vertical
 * range, when the ranges differ by more than `margin` (leg-length units
 * already applied) and both ankles are seen in at least STANCE_MIN_SEEN of
 * the frames. Null otherwise.
 */
export function repStance(
  ankleLeftY: ArrayLike<number>,
  ankleRightY: ArrayLike<number>,
  a: number,
  b: number,
  margin: number
): Side | null {
  const n = b - a + 1;
  if (n <= 0) return null;
  let seenL = 0;
  let seenR = 0;
  for (let i = a; i <= b; i++) {
    if (Number.isFinite(ankleLeftY[i]!)) seenL++;
    if (Number.isFinite(ankleRightY[i]!)) seenR++;
  }
  if (seenL < STANCE_MIN_SEEN * n || seenR < STANCE_MIN_SEEN * n) return null;
  return decideStance(
    verticalRange(ankleLeftY, a, b),
    verticalRange(ankleRightY, a, b),
    margin,
    null
  );
}

/** Gap (ms) after which the high-ankle filter starts over (engine smoother). */
export const HIGH_ANKLE_MAX_GAP_MS = 500;

/**
 * `high_ankle` for the engine: the higher ankle of the RAW frame (before the
 * engine's per-label smoothing, which blends the two ankles when their
 * labels swap), seen only when both ankles are seen, then smoothed with a
 * One Euro filter of the engine's parameters (none when smoothing is off).
 * The filter starts over after a missing point or a gap longer than
 * HIGH_ANKLE_MAX_GAP_MS.
 */
export class HighAnkleFilter {
  private readonly fx: OneEuroFilter | null;
  private readonly fy: OneEuroFilter | null;
  private lastT: number | null = null;

  constructor(
    private readonly minVis: number,
    params: OneEuroParams | false = DEFAULT_ONE_EURO
  ) {
    this.fx = params === false ? null : new OneEuroFilter(params);
    this.fy = params === false ? null : new OneEuroFilter(params);
  }

  update(raw: readonly Landmark[], aspect: number, t: number): Point | null {
    if (this.lastT !== null && t - this.lastT > HIGH_ANKLE_MAX_GAP_MS) {
      this.restart();
    }
    this.lastT = t;
    // Filtered in normalized coordinates like the engine's smoother.
    const p = higherAnkle(raw, 1);
    if (!p || !(p.v >= this.minVis) || !Number.isFinite(p.x + p.y)) {
      this.restart();
      return null;
    }
    const x = this.fx ? this.fx.filter(p.x, t) : p.x;
    const y = this.fy ? this.fy.filter(p.y, t) : p.y;
    return { x: x * aspect, y, v: p.v };
  }

  private restart(): void {
    this.fx?.reset();
    this.fy?.reset();
  }

  reset(): void {
    this.restart();
    this.lastT = null;
  }
}
