/**
 * Single-frame spikes of the counting signal (docs/adr/0022-count-signal-spike.md).
 *
 * The engine feeds the rep counter one fed frame late. When the next value
 * arrives, the held value is compared with both neighbours: if it stands out
 * from each of them, in the same direction, by more than the limit, it is
 * replaced by the median of the three samples (the nearer neighbour).
 */

/**
 * Limit = SPIKE_FRACTION × the minimum amplitude in use (ADR-0022). A smooth
 * rep of amplitude A sampled every h puts its extreme sample at most
 * (A/2)(1 − cos(2πh/T)) above its neighbours: at most A/2 once the rep spans
 * four frame intervals (T ≥ 4h), which every rep the counter accepts
 * (minRepMs ≥ 400 ms) does from 10 fps up. A rep at the minimum amplitude is
 * therefore never changed; a lone sample that leaves both neighbours by more
 * than half of it is not a rep.
 */
export const SPIKE_FRACTION = 0.5;

/** True when `b` leaves both `a` and `c` in the same direction by > limit. */
export function isSpike(
  a: number,
  b: number,
  c: number,
  limit: number
): boolean {
  if (!(limit >= 0) || !Number.isFinite(limit)) return false;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return false;
  }
  const da = b - a;
  const dc = b - c;
  if (da * dc <= 0) return false;
  return Math.min(Math.abs(da), Math.abs(dc)) > limit;
}

/**
 * The value to use for `b` given its neighbours: the median of the three
 * samples when `b` is a spike, `b` itself otherwise.
 */
export function despike(
  a: number,
  b: number,
  c: number,
  limit: number
): number {
  if (!isSpike(a, b, c, limit)) return b;
  // b is above (or below) both: the median is the neighbour nearer to b.
  return Math.abs(b - a) < Math.abs(b - c) ? a : c;
}
