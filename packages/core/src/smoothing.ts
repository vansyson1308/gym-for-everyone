import { LANDMARK_COUNT, type Landmark } from './pose';

/**
 * One Euro filter (Casiez, Roussel & Vogel, CHI 2012): a low-pass filter whose
 * cutoff rises with speed, so slow jitter is removed while fast motion keeps
 * little lag. Written from the paper's description.
 */
export type OneEuroParams = {
  /** Cutoff (Hz) at rest. Lower = smoother, more lag. */
  minCutoff: number;
  /** Speed coefficient. Higher = less lag on fast moves. */
  beta: number;
  /** Cutoff (Hz) for the derivative estimate. */
  dCutoff: number;
};

export const DEFAULT_ONE_EURO: OneEuroParams = {
  minCutoff: 1.5,
  beta: 0.8,
  dCutoff: 1.0,
};

function smoothingFactor(cutoff: number, dtSec: number): number {
  const r = 2 * Math.PI * cutoff * dtSec;
  return r / (r + 1);
}

export class OneEuroFilter {
  private prevValue: number | null = null;
  private prevDeriv = 0;
  private prevT = 0;

  constructor(private readonly params: OneEuroParams = DEFAULT_ONE_EURO) {}

  reset(): void {
    this.prevValue = null;
    this.prevDeriv = 0;
  }

  /** Filters `value` observed at time `tMs`. */
  filter(value: number, tMs: number): number {
    if (this.prevValue === null || tMs <= this.prevT) {
      this.prevValue = value;
      this.prevT = tMs;
      this.prevDeriv = 0;
      return value;
    }
    const dt = (tMs - this.prevT) / 1000;
    const rawDeriv = (value - this.prevValue) / dt;
    const aD = smoothingFactor(this.params.dCutoff, dt);
    const deriv = aD * rawDeriv + (1 - aD) * this.prevDeriv;
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(deriv);
    const a = smoothingFactor(cutoff, dt);
    const out = a * value + (1 - a) * this.prevValue;
    this.prevValue = out;
    this.prevDeriv = deriv;
    this.prevT = tMs;
    return out;
  }
}

export type LandmarkSmootherOptions = {
  params?: OneEuroParams;
  /** Joints below this visibility are passed through and reset their filter. */
  minVisibility?: number;
  /** A gap longer than this (ms) between frames resets every filter. */
  maxGapMs?: number;
};

/** Applies a One Euro filter to x and y of every landmark. */
export class LandmarkSmoother {
  private readonly fx: OneEuroFilter[];
  private readonly fy: OneEuroFilter[];
  private lastT: number | null = null;
  private readonly minVisibility: number;
  private readonly maxGapMs: number;

  constructor(options: LandmarkSmootherOptions = {}) {
    const params = options.params ?? DEFAULT_ONE_EURO;
    this.minVisibility = options.minVisibility ?? 0.1;
    this.maxGapMs = options.maxGapMs ?? 500;
    this.fx = Array.from(
      { length: LANDMARK_COUNT },
      () => new OneEuroFilter(params)
    );
    this.fy = Array.from(
      { length: LANDMARK_COUNT },
      () => new OneEuroFilter(params)
    );
  }

  reset(): void {
    this.fx.forEach((f) => f.reset());
    this.fy.forEach((f) => f.reset());
    this.lastT = null;
  }

  smooth(lm: readonly Landmark[], tMs: number): Landmark[] {
    if (this.lastT !== null && tMs - this.lastT > this.maxGapMs) this.reset();
    this.lastT = tMs;
    return lm.map((p, i) => {
      const fx = this.fx[i];
      const fy = this.fy[i];
      if (!fx || !fy) return p;
      if (p.v < this.minVisibility) {
        fx.reset();
        fy.reset();
        return p;
      }
      return { ...p, x: fx.filter(p.x, tMs), y: fy.filter(p.y, tMs) };
    });
  }
}
