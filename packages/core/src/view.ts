/**
 * Camera view check: compares the per-frame view estimate (shoulder width vs
 * torso length, `estimateView`) with the view the exercise needs
 * (`ExerciseDef.camera.view`). A side exercise filmed from the front (or the
 * reverse) usually never passes the posture gate, so without this check the
 * app would just stay silent and count nothing.
 */
import type { CameraView } from './exercise';

export type ViewMonitorOptions = {
  /** Sliding window over which the estimate is judged (default 2000 ms). */
  windowMs?: number;
  /** Fraction of decided frames that must agree to switch (default 0.8). */
  agreement?: number;
  /** Decided frames needed in the window before judging (default 10). */
  minFrames?: number;
};

export type ViewChange =
  { type: 'mismatch'; detected: CameraView } | { type: 'ok' } | null;

export class ViewMonitor {
  private samples: Array<{ t: number; view: CameraView }> = [];
  private mismatched: CameraView | null = null;
  private readonly windowMs: number;
  private readonly agreement: number;
  private readonly minFrames: number;

  constructor(
    readonly expected: CameraView,
    options: ViewMonitorOptions = {}
  ) {
    this.windowMs = options.windowMs ?? 2000;
    this.agreement = options.agreement ?? 0.8;
    this.minFrames = options.minFrames ?? 10;
  }

  /** The wrong view currently detected, or null. */
  get mismatch(): CameraView | null {
    return this.mismatched;
  }

  /**
   * Feeds one frame's estimate (null = undecided, e.g. an oblique camera or
   * hidden shoulders: such frames never trigger a change).
   */
  update(t: number, view: CameraView | null): ViewChange {
    if (view !== null) this.samples.push({ t, view });
    while (this.samples.length && t - this.samples[0]!.t > this.windowMs) {
      this.samples.shift();
    }
    const n = this.samples.length;
    if (n < this.minFrames) return null;
    // The window must really span most of windowMs (not a burst of frames).
    if (t - this.samples[0]!.t < this.windowMs * 0.75) return null;
    const wrong = this.samples.filter((s) => s.view !== this.expected).length;
    if (this.mismatched === null && wrong / n >= this.agreement) {
      this.mismatched = this.samples[n - 1]!.view;
      return { type: 'mismatch', detected: this.mismatched };
    }
    if (this.mismatched !== null && (n - wrong) / n >= this.agreement) {
      this.mismatched = null;
      return { type: 'ok' };
    }
    return null;
  }

  reset(): void {
    this.samples = [];
    this.mismatched = null;
  }
}
