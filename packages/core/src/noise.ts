/**
 * In-session noise floor of a counter signal (R09, QC-R08 "Bổ sung" mục 4).
 *
 * Measured in the exercise's start posture only: after the posture gate has
 * been ok for NOISE_SETTLE_MS and before the first cycle leaves rest (the
 * counter decides when samples are eligible). Never while the person stands
 * through a countdown for a floor exercise: the gate is closed then.
 *
 * Jitter is read from second differences, which do not see slow drift: each
 * sample is compared with the straight line through its two neighbours (by
 * time, so uneven frame spacing is fine). For white noise of deviation σ that
 * residual has deviation σ·√(1 + w² + (1 − w)²) ≈ σ·√1.5 at even spacing;
 * σ is estimated robustly as 1.4826 · median(|residual|) / √1.5, so a
 * twitch in the start posture does not raise it. The estimate is of the
 * signal as the counter sees it (after the One Euro filter, at the real frame
 * rate), which is what the threshold must stand above. `scale: rest` signals
 * are divided by the median value (their unit is a fraction of rest).
 */

/** Gate ok this long before the start posture is measured. */
export const NOISE_SETTLE_MS = 1000;
/** Fewest residuals (frames − 2) for an estimate; fewer: content value. */
export const NOISE_MIN_SAMPLES = 8;
/** Shortest stretch of start posture (ms) for an estimate. */
export const NOISE_MIN_SPAN_MS = 500;
/** Residuals kept (the most recent), so the estimate follows the session. */
const MAX_RESIDUALS = 600;
const MAD_TO_SIGMA = 1.4826;

export class NoiseFloor {
  private residuals: number[] = [];
  private values: number[] = [];
  private run: Array<{ t: number; v: number }> = [];
  private spanMs = 0;

  constructor(private readonly relative: boolean) {}

  /** Adds one eligible sample; consecutive samples form one stretch. */
  add(t: number, v: number): void {
    if (!Number.isFinite(v)) return;
    const prev = this.run.at(-1);
    if (prev && t <= prev.t) return;
    this.run.push({ t, v });
    this.values.push(v);
    if (this.values.length > MAX_RESIDUALS) this.values.shift();
    if (this.run.length >= 2) this.spanMs += t - prev!.t;
    if (this.run.length >= 3) {
      const [a, b, c] = this.run.slice(-3) as [
        { t: number; v: number },
        { t: number; v: number },
        { t: number; v: number },
      ];
      const w = (b.t - a.t) / (c.t - a.t);
      this.residuals.push(Math.abs(b.v - (a.v + (c.v - a.v) * w)));
      if (this.residuals.length > MAX_RESIDUALS) this.residuals.shift();
      this.run.shift();
    }
  }

  /** Ends a stretch (a gap, the posture lost or the set started). */
  break(): void {
    this.run = [];
  }

  get ready(): boolean {
    return (
      this.residuals.length >= NOISE_MIN_SAMPLES &&
      this.spanMs >= NOISE_MIN_SPAN_MS
    );
  }

  /** σ of the signal's jitter, in the signal's units; NaN until ready. */
  get sigma(): number {
    if (!this.ready) return Number.NaN;
    const r = median(this.residuals);
    const s = (MAD_TO_SIGMA * r) / Math.sqrt(1.5);
    if (!this.relative) return s;
    const m = median(this.values);
    return m > 0 ? s / m : Number.NaN;
  }

  reset(): void {
    this.residuals = [];
    this.values = [];
    this.run = [];
    this.spanMs = 0;
  }
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
