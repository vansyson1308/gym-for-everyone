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
 *
 * A window of movement (MOVEMENT_QUAD_SHARE, ADR-0026) is not jitter: it
 * ends the measure, as the set starting does.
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
 * A start-posture window is movement, not jitter, when a smooth curve
 * explains it (ADR-0026): its quadratic residual range is at most this
 * share of its linear one (`detrendedRange`), and its range is at least the
 * signal's content minimum amplitude. The gate can settle during a rep
 * (a fast start, a fast tempo); such a window is a body moving, and as
 * jitter it would switch the set to timer mode. Jitter that large leaves a
 * residual after a smooth curve. ADR-0026 chose 0.25 on dev: windows of the
 * lost sets 0.14-0.20; a detector mistracking the first rep 0.58;
 * frame-to-frame jitter about 1.
 */
export const MOVEMENT_QUAD_SHARE = 0.25;

export class NoiseFloor {
  private ranges: number[] = [];
  private values: number[] = [];
  private run: Array<{ t: number; v: number }> = [];
  private moving = false;

  /**
   * `minMovement`: the signal's content minimum amplitude, in the floor's
   * unit (fraction of the level for `relative`). A window at least this
   * large that a smooth curve explains is movement (ADR-0026). Without it
   * every window is jitter.
   */
  constructor(
    private readonly relative: boolean,
    private readonly minMovement = Infinity
  ) {}

  /** Adds one eligible sample; consecutive samples form one stretch. */
  add(t: number, v: number): void {
    if (!Number.isFinite(v)) return;
    const prev = this.run.at(-1);
    if (prev && t <= prev.t) return;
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
      const range = detrendedRange(this.run);
      if (this.isMovement(range)) {
        this.moving = true;
        return;
      }
      this.ranges.push(range);
      if (this.ranges.length > MAX_RANGES) this.ranges.shift();
    }
  }

  private isMovement(range: number): boolean {
    if (!(range > 0) || !Number.isFinite(this.minMovement)) return false;
    const size = this.relative ? range / this.level : range;
    return (
      size >= this.minMovement &&
      quadraticRange(this.run) <= MOVEMENT_QUAD_SHARE * range
    );
  }

  /**
   * The current stretch held a window of movement (ADR-0026): the start
   * posture is over. Cleared by `break()`.
   */
  get sawMovement(): boolean {
    return this.moving;
  }

  /** Ends a stretch (a gap, the posture lost or the set started). */
  break(): void {
    this.run = [];
    this.moving = false;
  }

  get ready(): boolean {
    return this.ranges.length > 0;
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
    this.moving = false;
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

/**
 * Range of the residuals from the least-squares quadratic (ADR-0026): what
 * is left of a window once a smooth curve is removed. Jitter keeps most of
 * its linear residual range; a movement (a descent, a turn at the bottom)
 * keeps little.
 */
export function quadraticRange(
  pts: ReadonlyArray<{ t: number; v: number }>
): number {
  const n = pts.length;
  if (n < 4) return 0;
  const t0 = pts[0]!.t;
  const span = pts[n - 1]!.t - t0;
  if (!(span > 0)) return 0;
  // Normal equations of v = c0 + c1 x + c2 x², x in [0, 1].
  const s = [0, 0, 0, 0, 0];
  const y = [0, 0, 0];
  for (const p of pts) {
    const x = (p.t - t0) / span;
    let xk = 1;
    for (let k = 0; k < 5; k++) {
      s[k]! += xk;
      if (k < 3) y[k]! += p.v * xk;
      xk *= x;
    }
  }
  const a = [
    [s[0]!, s[1]!, s[2]!],
    [s[1]!, s[2]!, s[3]!],
    [s[2]!, s[3]!, s[4]!],
  ];
  const d = det3(a);
  if (!(Math.abs(d) > 1e-12)) return detrendedRange(pts);
  const c = [0, 1, 2].map(
    (i) => det3(a.map((row, j) => row.map((v, k) => (k === i ? y[j]! : v)))) / d
  );
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const x = (p.t - t0) / span;
    const r = p.v - (c[0]! + c[1]! * x + c[2]! * x * x);
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  return hi - lo;
}

function det3(m: number[][]): number {
  return (
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
    m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
    m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!)
  );
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
