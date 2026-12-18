/**
 * Body units (R11, docs/adr/0011-body-unit-start-pose.md, QC-R10 "Quyết
 * định PM" mục 1): the lengths of the person's own bone segments, estimated
 * in session from the landmarks, so that a start posture can be checked in
 * units of the person's body rather than of the image.
 *
 * Every segment is measured on both sides (aspect-correct image space, the
 * unit `height` measures use: fractions of the frame height). A 2-D length
 * is the true length times the cosine of the segment's angle to the image
 * plane, so perspective only ever shortens it; detector jitter spreads it
 * both ways by a few thousandths. The estimate is therefore a high quantile
 * (BODY_UNIT_QUANTILE) of the lengths seen over the last BODY_UNIT_WINDOW_MS:
 * the segment's length whenever it lay in the image plane during that time,
 * without the rare outlier a maximum would take. A window rather than the
 * whole session follows a person who moves nearer to or further from the
 * phone between sets. These constants are physical choices made before any
 * measurement (ADR-0011), not tuned on clips.
 *
 * A window that follows slowly fails a person who stood close to the phone
 * and then steps back and starts at once: the close lengths stay in the
 * window and the unit reads up to twice too long (ADR-0011 addendum R15-A8).
 * Perspective shortens one segment at a time, never every segment for a
 * whole second, so when every segment seen in the last second has shrunk
 * well below its estimate the whole person looks smaller: the window
 * starts again from there.
 */
import { distance } from './geometry';
import { resolvePoint, type JointRef, type Side } from './joints';
import type { Landmark } from './pose';

/** Units a start posture may be declared in. */
export type BodyUnit = 'arm' | 'torso' | 'thigh' | 'shin' | 'leg';

export const BODY_UNITS: readonly BodyUnit[] = [
  'arm',
  'torso',
  'thigh',
  'shin',
  'leg',
];

type Segment = 'upperArm' | 'forearm' | 'torso' | 'thigh' | 'shin';

const SEGMENTS: Readonly<Record<Segment, readonly [JointRef, JointRef]>> = {
  upperArm: ['shoulder', 'elbow'],
  forearm: ['elbow', 'wrist'],
  torso: ['shoulder', 'hip'],
  thigh: ['hip', 'knee'],
  shin: ['knee', 'ankle'],
};

/** Segments whose estimates add up to each unit. */
const UNIT_SEGMENTS: Readonly<Record<BodyUnit, readonly Segment[]>> = {
  arm: ['upperArm', 'forearm'],
  torso: ['torso'],
  thigh: ['thigh'],
  shin: ['shin'],
  leg: ['thigh', 'shin'],
};

/** Sideless joints a unit is measured from (for the pose-source check). */
export function bodyUnitJoints(unit: BodyUnit): JointRef[] {
  const out = new Set<JointRef>();
  for (const s of UNIT_SEGMENTS[unit]) for (const j of SEGMENTS[s]) out.add(j);
  return [...out];
}

/** Lengths seen over this long make the estimate (ms). */
export const BODY_UNIT_WINDOW_MS = 10_000;
/** Quantile of the lengths seen that estimates a segment. */
export const BODY_UNIT_QUANTILE = 0.9;
/** Fewest lengths, and shortest time they span, before an estimate. */
export const BODY_UNIT_MIN_SAMPLES = 10;
export const BODY_UNIT_MIN_SPAN_MS = 1000;
/**
 * A shrink of the whole person (ADR-0011 addendum R15-A8): over the last
 * BODY_UNIT_MIN_SPAN_MS, the BODY_UNIT_QUANTILE of every segment's lengths
 * lies below BODY_UNIT_DROP_RATIO of its estimate, with at least
 * BODY_UNIT_DROP_MIN_SEGMENTS segments seen. The window then forgets the
 * lengths older than that span.
 */
export const BODY_UNIT_DROP_RATIO = 0.75;
export const BODY_UNIT_DROP_MIN_SEGMENTS = 3;
/** Order the shrink is tested in: the segments least often foreshortened. */
const DROP_ORDER: readonly Segment[] = [
  'torso',
  'shin',
  'thigh',
  'upperArm',
  'forearm',
];
/** Hard cap on lengths kept per segment (both sides, ~10 s at 60 fps). */
const MAX_SAMPLES = 1200;

type Sample = { t: number; len: number };

export class BodyUnits {
  private readonly samples = new Map<Segment, Sample[]>();
  private cache = new Map<Segment, number>();
  private restarts = 0;

  constructor(private readonly minVis: number) {
    for (const s of Object.keys(SEGMENTS) as Segment[]) {
      this.samples.set(s, []);
    }
  }

  /** Adds the segment lengths of one frame (both sides, visible joints). */
  add(t: number, lm: readonly Landmark[], aspect: number): void {
    const sides: Side[] = ['left', 'right'];
    for (const [seg, [a, b]] of Object.entries(SEGMENTS) as Array<
      [Segment, readonly [JointRef, JointRef]]
    >) {
      const buf = this.samples.get(seg)!;
      for (const side of sides) {
        const p = resolvePoint(lm, a, side, aspect);
        const q = resolvePoint(lm, b, side, aspect);
        if (!p || !q || p.v < this.minVis || q.v < this.minVis) continue;
        const len = distance(p, q);
        if (len > 0 && Number.isFinite(len)) buf.push({ t, len });
      }
      while (
        buf.length &&
        (t - buf[0]!.t > BODY_UNIT_WINDOW_MS || buf.length > MAX_SAMPLES)
      ) {
        buf.shift();
      }
    }
    this.cache.clear();
    this.followShrink(t);
  }

  /**
   * How many times the window started again (shrink of the whole person,
   * or reset): estimates read before and after a change are not in the
   * same scale.
   */
  get generation(): number {
    return this.restarts;
  }

  /** Starts the window again when the whole person looks smaller. */
  private followShrink(t: number): void {
    const from = t - BODY_UNIT_MIN_SPAN_MS;
    let shrunk = 0;
    for (const seg of DROP_ORDER) {
      const buf = this.samples.get(seg)!;
      const recent: number[] = [];
      for (let i = buf.length - 1; i >= 0 && buf[i]!.t >= from; i--) {
        recent.push(buf[i]!.len);
      }
      if (recent.length < BODY_UNIT_MIN_SAMPLES) continue;
      const est = this.segment(seg);
      if (!(est > 0)) continue;
      if (quantile(recent, BODY_UNIT_QUANTILE) >= BODY_UNIT_DROP_RATIO * est) {
        return;
      }
      shrunk++;
    }
    if (shrunk < BODY_UNIT_DROP_MIN_SEGMENTS) return;
    this.samples.forEach((buf) => {
      while (buf.length && buf[0]!.t < from) buf.shift();
    });
    this.cache.clear();
    this.restarts++;
  }

  /** Estimated length of one segment, NaN until enough is seen. */
  private segment(seg: Segment): number {
    const hit = this.cache.get(seg);
    if (hit !== undefined) return hit;
    const buf = this.samples.get(seg)!;
    let v = Number.NaN;
    if (
      buf.length >= BODY_UNIT_MIN_SAMPLES &&
      buf[buf.length - 1]!.t - buf[0]!.t >= BODY_UNIT_MIN_SPAN_MS
    ) {
      v = quantile(
        buf.map((s) => s.len),
        BODY_UNIT_QUANTILE
      );
    }
    this.cache.set(seg, v);
    return v;
  }

  /** Length of a body unit (image units), NaN until it can be estimated. */
  length(unit: BodyUnit): number {
    let sum = 0;
    for (const s of UNIT_SEGMENTS[unit]) {
      const v = this.segment(s);
      if (!Number.isFinite(v)) return Number.NaN;
      sum += v;
    }
    return sum;
  }

  reset(): void {
    this.samples.forEach((b) => (b.length = 0));
    this.cache.clear();
    this.restarts++;
  }
}

/** Linear-interpolated quantile q ∈ [0, 1] of `xs` (not empty). */
export function quantile(xs: readonly number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}
