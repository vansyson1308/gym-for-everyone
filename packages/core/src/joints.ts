import { LM, type Landmark } from './pose';

export type Side = 'left' | 'right';

/**
 * A point reference used by exercise definitions:
 * - a full MediaPipe name: `left_knee`, `right_foot_index`, `nose`;
 * - a sideless joint (`knee`, `hip`...) resolved with the side chosen by the
 *   caller (best visible side, left, right);
 * - a midpoint `mid_<joint>` = average of the left and right joint;
 * - `stance_ankle`: the ankle of the weight-bearing leg in single-leg tasks
 *   (ADR-0025, R16 second pass). The angle meter tracks it over time (the
 *   planted foot moves least); without that state it is the lower ankle;
 * - `high_ankle`: the higher of the two ankles in the image (smaller y), for
 *   tasks whose free foot never rises above the stance foot (step-down,
 *   ADR-0025 R16 third pass). Chosen by position, not by label.
 */
export type JointRef = string;

/** Ankle of the weight-bearing leg (single-leg tasks, ADR-0025). */
export const STANCE_ANKLE = 'stance_ankle';

/** Higher ankle in the image (step-down stance, ADR-0025 third pass). */
export const HIGH_ANKLE = 'high_ankle';

/** snake_case MediaPipe names → index, e.g. `left_foot_index` → 31. */
export const JOINT_INDEX: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(
    Object.entries(LM).map(([name, index]) => [name.toLowerCase(), index])
  )
);

/** Joints that exist on both sides of the body (MediaPipe naming). */
export const SIDED_JOINTS: readonly string[] = [
  'eye_inner',
  'eye',
  'eye_outer',
  'ear',
  'shoulder',
  'elbow',
  'wrist',
  'pinky',
  'index',
  'thumb',
  'hip',
  'knee',
  'ankle',
  'heel',
  'foot_index',
];

const SIDED = new Set(SIDED_JOINTS);

export type Point = { x: number; y: number; v: number };

export function isSideless(ref: JointRef): boolean {
  return SIDED.has(ref);
}

/** True when `ref` names a joint, a sideless joint or a midpoint. */
export function isKnownJointRef(ref: JointRef): boolean {
  if (ref in JOINT_INDEX || SIDED.has(ref)) return true;
  if (ref === STANCE_ANKLE || ref === HIGH_ANKLE) return true;
  if (ref.startsWith('mid_')) return SIDED.has(ref.slice(4));
  return false;
}

/** Index of a joint ref for the given side, or undefined for midpoints. */
export function jointIndex(ref: JointRef, side: Side): number | undefined {
  if (ref in JOINT_INDEX) return JOINT_INDEX[ref];
  if (SIDED.has(ref)) return JOINT_INDEX[`${side}_${ref}`];
  return undefined;
}

/**
 * Resolves a joint ref to a point. Coordinates are scaled to an aspect-correct
 * space (x multiplied by `aspect` = width / height) so that angles measured
 * on a 9:16 portrait frame are not distorted.
 */
export function resolvePoint(
  lm: readonly Landmark[],
  ref: JointRef,
  side: Side,
  aspect = 1
): Point | null {
  if (ref === STANCE_ANKLE) return lowerAnkle(lm, aspect);
  if (ref === HIGH_ANKLE) return higherAnkle(lm, aspect);
  if (ref.startsWith('mid_')) {
    const base = ref.slice(4);
    const l = resolvePoint(lm, base, 'left', aspect);
    const r = resolvePoint(lm, base, 'right', aspect);
    if (!l || !r) return null;
    return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, v: Math.min(l.v, r.v) };
  }
  const index = jointIndex(ref, side);
  if (index === undefined) return null;
  const p = lm[index];
  if (!p) return null;
  return { x: p.x * aspect, y: p.y, v: p.v };
}

/**
 * Stateless stand-in for `stance_ankle`: the lower ankle in the image (larger
 * y). At the start posture the free foot is either lifted above the stance
 * foot or level with it on the same step, so the lower ankle is the stance
 * ankle or level with it (ADR-0025, R16 second pass).
 */
export function lowerAnkle(lm: readonly Landmark[], aspect = 1): Point | null {
  const l = resolvePoint(lm, 'left_ankle', 'left', aspect);
  const r = resolvePoint(lm, 'right_ankle', 'right', aspect);
  if (!l) return r;
  if (!r) return l;
  return r.y > l.y ? r : l;
}

/**
 * `high_ankle`: the ankle with the smaller image y, whatever its label. Its
 * visibility is the lower of the two, so the point counts as seen only when
 * both ankles are seen (which one is higher is unknown otherwise).
 */
export function higherAnkle(lm: readonly Landmark[], aspect = 1): Point | null {
  const l = resolvePoint(lm, 'left_ankle', 'left', aspect);
  const r = resolvePoint(lm, 'right_ankle', 'right', aspect);
  if (!l || !r) return null;
  const high = r.y < l.y ? r : l;
  return { x: high.x, y: high.y, v: Math.min(l.v, r.v) };
}

/** Lowest visibility among the given refs on one side (0 if any is missing). */
export function minVisibility(
  lm: readonly Landmark[],
  refs: readonly JointRef[],
  side: Side
): number {
  let min = 1;
  for (const ref of refs) {
    const p = resolvePoint(lm, ref, side);
    if (!p) return 0;
    if (p.v < min) min = p.v;
  }
  return min;
}
