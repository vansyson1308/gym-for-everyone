/**
 * In-session noise floor of a counter signal (R09, QC-R08 "Bổ sung" mục 4).
 *
 * Measured in the exercise's start posture only: after the posture gate has
 * been ok for NOISE_SETTLE_MS and before the first cycle leaves rest (the
 * counter decides when samples are eligible). Never while the person stands
 * through a countdown for a floor exercise: the gate is closed then.
 *
 * The floor is the typical peak-to-peak jitter of the signal as the counter
 * sees it (after the One Euro filter, at the real frame rate): the range of
 * every NOISE_WINDOW_MS window of start posture, once the window's
 * least-squares line is removed (slow drift is not jitter), and the median
 * of those ranges (a twitch in the start posture does not raise it). It is
 * in the unit the threshold is in, an excursion of the signal, so the factor
 * k carries over between detectors whose noise is white or correlated
 * frame to frame. (The first R09 estimator read σ from second differences;
 * the filter makes jitter smooth, so σ from second differences is small on
 * real detectors and large on white noise for the same excursion, and k
 * chosen on real clips was 10 times too large for white noise: ADR-0006
 * "Chọn k".) `scale: rest` signals are divided by the median value (their
 * unit is a fraction of rest).
 */

/** Gate ok this long before the start posture is measured. */
export const NOISE_SETTLE_MS = 1000;
/**
 * Window of one jitter range (ms): about half a fast rep, and the shortest
 * stretch of start posture for an estimate.
 */
export const NOISE_WINDOW_MS = 500;
/** Shortest stretch of start posture (ms) for an estimate. */
export const NOISE_MIN_SPAN_MS = NOISE_WINDOW_MS;
/** Fewest samples in a window for its range to count. */
export const NOISE_MIN_SAMPLES = 4;
/** Ranges kept (the most recent), so the estimate follows the session. */
const MAX_RANGES = 600;
const MAX_VALUES = 600;

/**
 * ADR-0024: start posture (ms, every stretch together) the floor must have
 * measured before the counter uses it (too noisy, minimum amplitude).
 * 0 = as soon as one window is measured (filled in at the round's selection).
 */
export const NOISE_READY_MS = 0;

export class NoiseFloor {
  private ranges: number[] = [];
  private values: number[] = [];
  private run: Array<{ t: number; v: number }> = [];
  private measured = 0;

  constructor(private readonly relative: boolean) {}

  /** Adds one eligible sample; consecutive samples form one stretch. */
  add(t: number, v: number): void {
    if (!Number.isFinite(v)) return;
    const prev = this.run.at(-1);
    if (prev && t <= prev.t) return;
    if (prev) this.measured += t - prev.t;
    this.run.push({ t, v });
    this.values.push(v);
    if (this.values.length > MAX_VALUES) this.values.shift();
    while (this.run.length > 1 && t - this.run[1]!.t >= NOISE_WINDOW_MS) {
      this.run.shift();
    }
    if (
      t - this.run[0]!.t >= NOISE_WINDOW_MS * 0.9 &&
      this.run.length >= NOISE_MIN_SAMPLES
    ) {
      this.ranges.push(detrendedRange(this.run));
      if (this.ranges.length > MAX_RANGES) this.ranges.shift();
    }
  }

  /** Ends a stretch (a gap, the posture lost or the set started). */
  break(): void {
    this.run = [];
  }

  get ready(): boolean {
    return this.ranges.length > 0;
  }

  /** Start posture measured so far (ms, every stretch together). */
  get measuredMs(): number {
    return this.measured;
  }

  /**
   * Typical peak-to-peak jitter of a NOISE_WINDOW_MS window, in the
   * signal's units (fraction of the rest value for `scale: rest`); NaN
   * until ready.
   */
  get jitter(): number {
    if (!this.ready) return Number.NaN;
    const r = median(this.ranges);
    if (!this.relative) return r;
    const m = median(this.values);
    return m > 0 ? r / m : Number.NaN;
  }

  /** Median value of the start posture (its level), NaN before a sample. */
  get level(): number {
    return this.values.length ? median(this.values) : Number.NaN;
  }

  reset(): void {
    this.ranges = [];
    this.values = [];
    this.run = [];
    this.measured = 0;
  }
}

/** Range of the residuals from the least-squares line (drift removed). */
export function detrendedRange(
  pts: ReadonlyArray<{ t: number; v: number }>
): number {
  const n = pts.length;
  let mt = 0;
  let mv = 0;
  for (const p of pts) {
    mt += p.t / n;
    mv += p.v / n;
  }
  let stv = 0;
  let stt = 0;
  for (const p of pts) {
    stv += (p.t - mt) * (p.v - mv);
    stt += (p.t - mt) ** 2;
  }
  const b = stt > 0 ? stv / stt : 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const r = p.v - mv - b * (p.t - mt);
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  return hi - lo;
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
