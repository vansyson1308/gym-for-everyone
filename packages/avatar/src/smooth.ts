/**
 * One-Euro smoothing for drawing only (docs/DESIGN.md §6.3): the engine keeps
 * the raw landmarks. Returns new arrays; never mutates its input.
 */
import type { LandmarkLike } from './types';

export type SmootherOptions = {
  /** Cut-off at rest, Hz. Lower = steadier. */
  minCutoff?: number;
  /** How fast the cut-off rises with speed. */
  beta?: number;
  /** A gap longer than this (ms) restarts the filter. */
  resetAfterMs?: number;
};

const alpha = (cutoff: number, dtS: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dtS);
};

type Channel = { x: number; dx: number };

export class AvatarSmoother {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly resetAfterMs: number;
  private lastT: number | null = null;
  private state: Channel[] = [];

  constructor(opts: SmootherOptions = {}) {
    this.minCutoff = opts.minCutoff ?? 1.5;
    this.beta = opts.beta ?? 0.4;
    this.resetAfterMs = opts.resetAfterMs ?? 500;
  }

  reset(): void {
    this.lastT = null;
    this.state = [];
  }

  smooth<L extends LandmarkLike>(landmarks: readonly L[], tMs: number): L[] {
    const dt = this.lastT === null ? 0 : tMs - this.lastT;
    if (this.lastT === null || dt <= 0 || dt > this.resetAfterMs) {
      this.lastT = tMs;
      this.state = [];
      for (const l of landmarks) {
        this.state.push({ x: l.x, dx: 0 }, { x: l.y, dx: 0 });
      }
      return landmarks.map((l) => ({ ...l }));
    }
    this.lastT = tMs;
    const dtS = dt / 1000;
    const out: L[] = [];
    landmarks.forEach((l, i) => {
      const step = (c: Channel, value: number): number => {
        if (!Number.isFinite(value) || !Number.isFinite(c.x)) {
          c.x = value;
          c.dx = 0;
          return value;
        }
        const rawDx = (value - c.x) / dtS;
        c.dx = c.dx + alpha(1, dtS) * (rawDx - c.dx);
        const cutoff = this.minCutoff + this.beta * Math.abs(c.dx);
        c.x = c.x + alpha(cutoff, dtS) * (value - c.x);
        return c.x;
      };
      let cx = this.state[i * 2];
      let cy = this.state[i * 2 + 1];
      if (!cx || !cy) {
        this.state[i * 2] = cx = { x: l.x, dx: 0 };
        this.state[i * 2 + 1] = cy = { x: l.y, dx: 0 };
      }
      out.push({ ...l, x: step(cx, l.x), y: step(cy, l.y) });
    });
    return out;
  }
}
