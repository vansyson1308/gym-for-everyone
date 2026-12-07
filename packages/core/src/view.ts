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
  /** Other views that are also fine for the exercise (ADR-0004 §1). */
  altViews?: readonly CameraView[];
};

export type ViewChange =
  { type: 'mismatch'; detected: CameraView } | { type: 'ok' } | null;

export class ViewMonitor {
  private samples: Array<{ t: number; view: CameraView }> = [];
  private settled: CameraView;
  private full = false;
  private readonly windowMs: number;
  private readonly agreement: number;
  private readonly minFrames: number;
  private readonly accepted: ReadonlySet<CameraView>;

  constructor(
    readonly expected: CameraView,
    options: ViewMonitorOptions = {}
  ) {
    this.windowMs = options.windowMs ?? 2000;
    this.agreement = options.agreement ?? 0.8;
    this.minFrames = options.minFrames ?? 10;
    this.accepted = new Set([expected, ...(options.altViews ?? [])]);
    this.settled = expected;
  }

  /**
   * The settled view: the last view seen in ≥ `agreement` of a full window.
   * Starts as the expected view.
   */
  get current(): CameraView {
    return this.settled;
  }

  /**
   * True once a full window has been seen, so `current` rests on evidence
   * and not only on the expected view (R09: counting waits for it).
   */
  get confirmed(): boolean {
    return this.full;
  }

  /** True when `view` is one the exercise supports. */
  accepts(view: CameraView): boolean {
    return this.accepted.has(view);
  }

  /** The wrong view currently detected, or null. */
  get mismatch(): CameraView | null {
    return this.accepted.has(this.settled) ? null : this.settled;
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
    this.full = true;
    const latest = this.samples[n - 1]!.view;
    if (latest === this.settled) return null;
    const agree = this.samples.filter((s) => s.view === latest).length;
    if (agree / n < this.agreement) return null;
    const wasOk = this.accepted.has(this.settled);
    this.settled = latest;
    const isOk = this.accepted.has(latest);
    if (wasOk && !isOk) return { type: 'mismatch', detected: latest };
    if (!wasOk && isOk) return { type: 'ok' };
    return null;
  }

  reset(): void {
    this.samples = [];
    this.settled = this.expected;
    this.full = false;
  }
}
