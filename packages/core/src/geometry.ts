/** 2D geometry helpers. Points are in an aspect-correct image space (y down). */

export type Vec2 = { x: number; y: number };

const RAD_TO_DEG = 180 / Math.PI;

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Vec2, b: Vec2): Vec2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Interior angle ABC at vertex B in degrees (0..180). NaN if degenerate. */
export function jointAngle(a: Vec2, b: Vec2, c: Vec2): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const magA = Math.hypot(bax, bay);
  const magC = Math.hypot(bcx, bcy);
  if (magA === 0 || magC === 0) return Number.NaN;
  const cos = (bax * bcx + bay * bcy) / (magA * magC);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * RAD_TO_DEG;
}

/**
 * Angle of segment a→b against a reference axis, in degrees (0..90).
 * `vertical`: 0 = upright segment; `horizontal`: 0 = level segment.
 */
export function tiltAngle(
  a: Vec2,
  b: Vec2,
  reference: 'vertical' | 'horizontal'
): number {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (dx === 0 && dy === 0) return Number.NaN;
  const fromHorizontal = Math.atan2(dy, dx) * RAD_TO_DEG;
  return reference === 'horizontal' ? fromHorizontal : 90 - fromHorizontal;
}

/**
 * Deviation of `mid` from the straight line a–c.
 * - `deg`: 180 minus the angle at `mid` (0 = perfectly straight).
 * - `signed`: +1 when `mid` lies below the line (larger y), -1 above, 0 on it.
 *   The line is oriented left→right first, so the sign does not depend on
 *   which way the person faces.
 */
export function lineDeviation(
  a: Vec2,
  mid: Vec2,
  c: Vec2
): { deg: number; signed: number } {
  const angle = jointAngle(a, mid, c);
  const [p, q] = a.x <= c.x ? [a, c] : [c, a];
  const cross = (q.x - p.x) * (mid.y - p.y) - (q.y - p.y) * (mid.x - p.x);
  const signed = cross > 0 ? 1 : cross < 0 ? -1 : 0;
  return { deg: Number.isNaN(angle) ? Number.NaN : 180 - angle, signed };
}

/**
 * Height of `p` above the line through `a` and `b`, as a fraction of |ab|
 * (positive when `p` is above the line, i.e. smaller y). NaN if degenerate.
 */
export function heightAboveLine(p: Vec2, a: Vec2, b: Vec2): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return Number.NaN;
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  // Cross product sign: negative = p above the left→right line (y down).
  const cross = (r.x - l.x) * (p.y - l.y) - (r.y - l.y) * (p.x - l.x);
  return -cross / (len * len);
}
