/**
 * Muscle patches on the avatar and the front/back muscle map (MV-4,
 * ADR-0031). Drawn by us: every patch is a rounded shape given by where it
 * sits on its body part, never copied from an anatomy drawing or library.
 *
 * A body part is treated as a cylinder. `t` runs along it (shoulder → hip,
 * hip → knee…) and `phi` around it, in degrees from the front of the body
 * towards the outside of that side: 0 front, 90 outside, 180 back, −90
 * inside. The body's turn towards the camera (`yaw`) then decides what is
 * seen and where, so the same table serves the live avatar and the map.
 */
import type { LandmarkLike, P, PartName } from './types';

export type PatchPart = Extract<
  PartName,
  'torso' | 'neck' | 'upperArm' | 'thigh' | 'shin'
>;

type Patch = {
  group: string;
  part: PatchPart;
  t: [number, number];
  phi: [number, number];
  /** Drawn on top of this part (same side), which would else hide it. */
  over?: 'thigh';
  /** Wider than the part by this share, seen from the front or the back. */
  spread?: number;
};

/** Group ids are those of content/muscles/groups.json (a test checks). */
export const PATCHES: readonly Patch[] = [
  { group: 'neck', part: 'neck', t: [0.05, 0.55], phi: [8, 80] },
  { group: 'neck', part: 'neck', t: [0.05, 0.55], phi: [100, 172] },
  { group: 'chest', part: 'torso', t: [0.1, 0.36], phi: [6, 64] },
  { group: 'serratus', part: 'torso', t: [0.3, 0.48], phi: [62, 96] },
  { group: 'abdominals', part: 'torso', t: [0.42, 0.62], phi: [3, 25] },
  { group: 'abdominals', part: 'torso', t: [0.63, 0.92], phi: [3, 24] },
  { group: 'obliques', part: 'torso', t: [0.48, 0.77], phi: [30, 88] },
  { group: 'upper-back', part: 'torso', t: [0.03, 0.34], phi: [122, 177] },
  { group: 'lats', part: 'torso', t: [0.32, 0.68], phi: [102, 152] },
  { group: 'lower-back', part: 'torso', t: [0.56, 0.85], phi: [154, 177] },
  {
    group: 'hip-abductors',
    part: 'torso',
    t: [0.79, 1.02],
    phi: [48, 122],
    over: 'thigh',
    spread: 0.45,
  },
  {
    group: 'glutes',
    part: 'torso',
    t: [0.86, 1.14],
    phi: [115, 177],
    over: 'thigh',
    spread: 0.4,
  },
  { group: 'shoulders', part: 'upperArm', t: [-0.12, 0.34], phi: [-60, 200] },
  { group: 'biceps', part: 'upperArm', t: [0.38, 0.9], phi: [-65, 65] },
  { group: 'triceps', part: 'upperArm', t: [0.34, 0.92], phi: [115, 245] },
  { group: 'hip-flexors', part: 'thigh', t: [-0.02, 0.2], phi: [-50, 55] },
  { group: 'adductors', part: 'thigh', t: [0.1, 0.6], phi: [-140, -34] },
  { group: 'quadriceps', part: 'thigh', t: [0.24, 0.93], phi: [-36, 80] },
  { group: 'hamstrings', part: 'thigh', t: [0.24, 0.93], phi: [104, 232] },
  { group: 'calves', part: 'shin', t: [0.06, 0.6], phi: [100, 260] },
];

/** Groups that have a patch. */
export const MUSCLE_GROUPS: readonly string[] = [
  ...new Set(PATCHES.map((p) => p.group)),
];

const RAD = Math.PI / 180;
/** A patch turned almost out of sight (share of the radius) is left out. */
const MIN_SEEN = 0.02;
/**
 * A visible patch is at least this wide: seen from the side, the belly
 * muscles are a thin line at the edge, but they are what a plank trains.
 */
const MIN_WIDTH = 0.3;
/** Patches keep inside the part's outline. */
const INSET = 0.93;
/** Roundness of a patch: 2 is an ellipse, larger is squarer. */
const POWER = 2.6;
const STEPS = 7;

/** Half-width profile along a patch (0 at the ends, 1 in the middle). */
const PROFILE = Array.from({ length: STEPS + 1 }, (_, i) => {
  // Points gather at the ends, where the outline curves most.
  const s = -Math.cos((i / STEPS) * Math.PI);
  return { s, w: (1 - Math.abs(s) ** POWER) ** (1 / POWER) };
});

/**
 * The visible span of a patch across its part, as positions −1..1 of the
 * radius (image right positive on an upright body), or null when it faces
 * away. `yaw` in radians; `side` 1 for the person's left, −1 for the right.
 */
export function visibleSpan(
  phi: readonly [number, number],
  yaw: number,
  side: 1 | -1
): [number, number] | null {
  let a = yaw / RAD + side * phi[0];
  let b = yaw / RAD + side * phi[1];
  if (a > b) [a, b] = [b, a];
  let best: [number, number] | null = null;
  for (let k = -720; k <= 720; k += 360) {
    const lo = Math.max(a + k, -90);
    const hi = Math.min(b + k, 90);
    if (hi <= lo) continue;
    const x: [number, number] = [Math.sin(lo * RAD), Math.sin(hi * RAD)];
    if (!best || x[1] - x[0] > best[1] - best[0]) best = x;
  }
  if (!best || best[1] - best[0] < MIN_SEEN) return null;
  const [lo, hi] = best;
  if (hi - lo >= MIN_WIDTH) return best;
  // Widened inwards, away from the outline it is near.
  return lo + hi >= 0 ? [hi - MIN_WIDTH, hi] : [lo, lo + MIN_WIDTH];
}

export type Host = {
  a: P;
  b: P;
  /** Half-widths at a and b, px. */
  ra: number;
  rb: number;
};

/** Outline of a patch on its part, in output pixels. */
export function patchPath(
  host: Host,
  t: readonly [number, number],
  span: readonly [number, number],
  mirrored: boolean
): P[] {
  const dx = host.b.x - host.a.x;
  const dy = host.b.y - host.a.y;
  const d = Math.hypot(dx, dy) || 1;
  const m = mirrored ? -1 : 1;
  // Image right when the part points down.
  const ex = (m * dy) / d;
  const ey = (-m * dx) / d;
  const mid = (t[0] + t[1]) / 2;
  const half = (t[1] - t[0]) / 2;
  const c = (span[0] + span[1]) / 2;
  const w = (span[1] - span[0]) / 2;
  const at = (s: number, q: number): P => {
    const k = mid + half * s;
    const kr = Math.max(0, Math.min(1, k));
    const r = (host.ra + (host.rb - host.ra) * kr) * INSET;
    return {
      x: host.a.x + dx * k + ex * q * r,
      y: host.a.y + dy * k + ey * q * r,
    };
  };
  const out: P[] = [];
  for (let i = 0; i <= STEPS; i++)
    out.push(at(PROFILE[i]!.s, c + w * PROFILE[i]!.w));
  for (let i = STEPS - 1; i > 0; i--)
    out.push(at(PROFILE[i]!.s, c - w * PROFILE[i]!.w));
  return out;
}

const RIGHT = 1;
/**
 * A person standing straight, arms a little away from the body, for the
 * muscle map. The back view is the same person turned round, so the
 * person's left and right swap places. Units: the frame is 1 wide × 2 high.
 */
export function mapFigure(face: 'front' | 'back'): LandmarkLike[] {
  const lm: LandmarkLike[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    v: 0,
  }));
  const s = face === 'front' ? 1 : -1;
  // Frame coordinates are x / width, y / height; the frame is 1 × 2.
  const set = (left: number, dx: number, y: number) => {
    lm[left] = { x: 0.5 + s * dx, y: y / 2, z: 0, v: 1 };
    lm[left + RIGHT] = { x: 0.5 - s * dx, y: y / 2, z: 0, v: 1 };
  };
  lm[0] = { x: 0.5, y: 0.13, z: 0, v: 1 };
  set(11, 0.185, 0.44); // shoulders
  set(13, 0.285, 0.74); // elbows
  set(15, 0.335, 1.02); // wrists
  set(17, 0.36, 1.12);
  set(19, 0.35, 1.13);
  set(23, 0.105, 1.0); // hips
  set(25, 0.125, 1.41); // knees
  set(27, 0.13, 1.79); // ankles
  set(29, 0.13, 1.83);
  set(31, 0.165, 1.88);
  return lm;
}
/** Width / height of the frame `mapFigure` stands in. */
export const MAP_ASPECT = 0.5;
/** Part of that frame the figure fills. */
export const MAP_BOX = { x0: 0.08, y0: 0.02, x1: 0.92, y1: 0.98 } as const;
