/**
 * Real units, optional (R12 phần A.c): with the person's height, image
 * distances become centimetres through the body units of ADR-0011.
 *
 * The leg (thigh + shin) and the torso (shoulder to hip), as BodyUnits
 * estimates them, span the body from the ankle to the shoulder. In the
 * anthropometric segment table of Drillis & Contini (1966), as tabulated by
 * Winter, "Biomechanics and Motor Control of Human Movement" (4th ed., 2009,
 * fig. 4.1), the shoulder is at 0.818 H and the ankle at 0.039 H, so
 * leg + torso ≈ 0.779 H. One image unit (a fraction of the frame height,
 * aspect-correct) is then height / ((leg + torso) / 0.779) centimetres.
 *
 * This is an estimate from 2-D landmarks: bodies differ from the table, the
 * segments are seen at an angle, and the travel of a joint is measured in
 * the image plane. Every value shown carries "≈" (docs/DESIGN.md).
 */
import {
  BodyUnits,
  JOINT_INDEX,
  type ExerciseDef,
  type Landmark,
} from '@gfe/core';

/** Shoulder height minus ankle height, fraction of standing height. */
export const ANKLE_TO_SHOULDER_RATIO = 0.818 - 0.039;

/** Plausible standing heights a user may enter, cm. */
export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 230;

/** Which point's travel is the rep's distance. */
export type TrackedPoint = 'hip' | 'shoulder';

/**
 * Hips for standing lower-body exercises, shoulders for push-ups and other
 * exercises where the trunk moves over the hands; none for holds.
 */
export function trackedPoint(def: ExerciseDef): TrackedPoint | null {
  if (def.mode !== 'rep') return null;
  if (def.postureGate.family === 'standingUpright') return 'hip';
  if (def.postureGate.family === 'horizontalProne') return 'shoulder';
  return null;
}

/** Mean of the visible left/right joints, or null. */
function midPoint(
  lm: readonly Landmark[],
  point: TrackedPoint,
  minVis: number
): { x: number; y: number } | null {
  const left = JOINT_INDEX[`left_${point}`];
  const right = JOINT_INDEX[`right_${point}`];
  if (left === undefined || right === undefined) return null;
  const pts = [lm[left], lm[right]].filter(
    (p): p is Landmark => p !== undefined && p.v >= minVis
  );
  if (pts.length === 0) return null;
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
}

type Sample = { t: number; x: number; y: number };

/** How long point samples are kept (a set opens up to ~3 reps late). */
const KEEP_MS = 20_000;

export class RealUnits {
  private readonly body: BodyUnits;
  private samples: Sample[] = [];

  constructor(
    private readonly heightCm: number | null,
    private readonly point: TrackedPoint | null,
    private readonly minVis = 0.5
  ) {
    if (
      heightCm !== null &&
      !(heightCm >= MIN_HEIGHT_CM && heightCm <= MAX_HEIGHT_CM)
    ) {
      throw new RangeError(`height ${heightCm} cm out of range`);
    }
    this.body = new BodyUnits(minVis);
  }

  get enabled(): boolean {
    return this.heightCm !== null;
  }

  add(t: number, lm: readonly Landmark[] | null, aspect: number): void {
    if (!this.enabled || !lm) return;
    this.body.add(t, lm, aspect);
    if (this.point) {
      const p = midPoint(lm, this.point, this.minVis);
      if (p) this.samples.push({ t, x: p.x * aspect, y: p.y });
    }
    const cut = t - KEEP_MS;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop]!.t < cut) drop++;
    if (drop > 0) this.samples = this.samples.slice(drop);
  }

  /** Centimetres per image unit, or null (no height, body not seen yet). */
  cmPerUnit(): number | null {
    if (this.heightCm === null) return null;
    const leg = this.body.length('leg');
    const torso = this.body.length('torso');
    if (!(leg > 0) || !(torso > 0)) return null;
    return this.heightCm / ((leg + torso) / ANKLE_TO_SHOULDER_RATIO);
  }

  /** Vertical travel of the tracked point between t0 and t1, cm. */
  travelCm(t0: number, t1: number): number | null {
    const k = this.cmPerUnit();
    if (k === null || !this.point) return null;
    const ys = this.samples
      .filter((s) => s.t >= t0 && s.t <= t1)
      .map((s) => s.y);
    if (ys.length < 2) return null;
    return (Math.max(...ys) - Math.min(...ys)) * k;
  }
}
