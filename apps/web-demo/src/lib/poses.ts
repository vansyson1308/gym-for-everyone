/**
 * Start poses drawn as the avatar on the exercise cards and the camera
 * setup guide: made from the synthetic figure of the core tests, so no
 * person is behind them (rule 4).
 */
import type { Landmark } from '@gfe/core';
import {
  bodyExtent,
  buildAvatar,
  placeOnFloor,
  placementBox,
  postureOf,
} from '@gfe/avatar';
import {
  dirFromUp,
  SEGMENTS,
  sideBody,
  toLandmarks,
  type Vec,
} from '../../../../packages/core/src/synth';

export const POSE_ASPECT = 720 / 1280;

/** Lowest drawn point of some parts of the avatar (frame units). */
function lowest(lm: Landmark[], parts: readonly string[]): number {
  const { shapes } = buildAvatar(lm, {
    aspect: POSE_ASPECT,
    width: POSE_ASPECT * 1000,
    height: 1000,
  });
  let y = -Infinity;
  for (const s of shapes)
    if (parts.includes(s.part)) for (const p of s.path) y = Math.max(y, p.y);
  return y / 1000;
}

/**
 * A pose lying on the floor: the body's lean `a` (degrees from up, the same
 * for shin, thigh and torso) is solved so the toes and the hands (push-up)
 * or forearms (plank) touch one floor line. R14-web: QC-R13 saw the push-up
 * avatar float above the floor.
 */
function onFloor(
  make: (a: number) => Landmark[],
  support: readonly string[]
): Landmark[] {
  // More lean (closer to 90°) lowers the shoulders, so the hands sink below
  // the feet; less lean lifts them.
  let lo = 60;
  let hi = 89.5;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const lm = make(mid);
    if (lowest(lm, support) > lowest(lm, ['foot'])) hi = mid;
    else lo = mid;
  }
  return make((lo + hi) / 2);
}

/** Shoulder of a straight side-on body leaning `a` from up. */
function shoulderAt(ankle: { x: number; y: number }, a: number) {
  const r = (a * Math.PI) / 180;
  const l = SEGMENTS.shin + SEGMENTS.thigh + SEGMENTS.torso;
  return { x: ankle.x + Math.sin(r) * l, y: ankle.y - Math.cos(r) * l };
}

/**
 * A side-on standing figure on its near (left) leg; the far (right) leg is
 * the free one: thigh and shin directions in degrees from up, positive
 * towards the facing side (R16, ADR-0025).
 */
function oneLeg(
  ankleY: number,
  free: { thigh: number; shin: number }
): Landmark[] {
  const body = sideBody({
    ankle: { x: 0.3, y: ankleY },
    facing: 1,
    shin: 3,
    thigh: -3,
    torso: 6,
    upperArm: 175,
    forearm: 170,
  });
  const lm = toLandmarks(body, { mirrorFarSide: 0.3, aspect: POSE_ASPECT });
  const hip = body.LEFT_HIP!;
  const knee = {
    x: hip.x + 0.008 + dirFromUp(180 - free.thigh).x * SEGMENTS.thigh,
    y: hip.y + dirFromUp(180 - free.thigh).y * SEGMENTS.thigh,
  };
  const ankle = {
    x: knee.x + dirFromUp(180 - free.shin).x * SEGMENTS.shin,
    y: knee.y + dirFromUp(180 - free.shin).y * SEGMENTS.shin,
  };
  const foot = (p: Vec, dx: number) => ({ x: p.x + dx, y: p.y });
  const put = (i: number, p: Vec) => {
    lm[i] = { x: p.x / POSE_ASPECT, y: p.y, v: 0.3 };
  };
  put(26, knee); // right knee
  put(28, ankle); // right ankle
  put(30, foot(ankle, -0.02)); // right heel
  put(32, foot(ankle, SEGMENTS.foot)); // right foot index
  return lm;
}

const POSES: Record<string, () => Landmark[]> = {
  // Free knee bent behind, foot off the floor.
  'single-leg-squat': () => oneLeg(0.86, { thigh: 10, shin: -80 }),
  // Standing on a step (ankle above the floor line), free leg hanging
  // slightly forward over the edge.
  'step-down': () => oneLeg(0.8, { thigh: 12, shin: 8 }),
  'pushup': () =>
    onFloor(
      (a) => {
        const ankle = { x: 0.08, y: 0.62 };
        const sh = shoulderAt(ankle, a);
        // Straight arms, hands under the shoulders.
        const arm = (SEGMENTS.upperArm + SEGMENTS.forearm) * 0.99;
        return toLandmarks(
          sideBody({
            ankle,
            facing: 1,
            shin: a,
            thigh: a,
            torso: a,
            // Toes on the floor: the foot at right angles to the shin.
            foot: a + 90,
            wristTarget: { x: sh.x, y: sh.y + arm },
          }),
          { mirrorFarSide: 0.3, aspect: POSE_ASPECT }
        );
      },
      ['hand']
    ),
  'plank': () =>
    onFloor(
      (a) =>
        toLandmarks(
          sideBody({
            ankle: { x: 0.06, y: 0.6 },
            facing: 1,
            shin: a,
            thigh: a,
            torso: a,
            foot: a + 90,
            // Elbow under the shoulder, forearm along the floor.
            upperArm: 180,
            forearm: 90,
          }),
          { mirrorFarSide: 0.3, aspect: POSE_ASPECT }
        ),
      ['forearm']
    ),
  'squat': () =>
    toLandmarks(
      sideBody({
        ankle: { x: 0.28, y: 0.86 },
        facing: 1,
        shin: 4,
        thigh: -4,
        torso: 4,
        upperArm: 175,
        forearm: 170,
      }),
      { mirrorFarSide: 0.3, aspect: POSE_ASPECT }
    ),
};

const cache = new Map<string, Landmark[]>();

export function startPose(exercise: string): Landmark[] {
  const id = POSES[exercise] ? exercise : 'squat';
  let lm = cache.get(id);
  if (!lm) {
    lm = POSES[id]!();
    cache.set(id, lm);
  }
  return lm;
}

/**
 * Zoom box that puts a pose on a floor line at `floor` (share of the
 * height), centred at `cx` (share of the width), `size` tall (standing) or
 * long (lying) as a share of the height or width.
 */
export function floorBox(
  lm: Landmark[],
  w: number,
  h: number,
  o: { floor: number; cx: number; size: number }
): { x0: number; y0: number; x1: number; y1: number } {
  const e = bodyExtent(lm, POSE_ASPECT, { solidOnly: false })!;
  const lying = postureOf(e) === 'lying';
  const p = placeOnFloor(e, {
    floorY: o.floor * h,
    cx: o.cx * w,
    ...(lying ? { length: o.size * w } : { height: o.size * h }),
  });
  return placementBox(p, POSE_ASPECT, { width: w, height: h });
}

/**
 * The part of the frame a pose fills, with room for the avatar's limb
 * thickness and head: what the exercise cards and the setup guide zoom to.
 */
export function poseBox(
  lm: Landmark[],
  aspect = POSE_ASPECT,
  pad = 0.14
): { x0: number; y0: number; x1: number; y1: number } {
  const seen = lm.filter((p) => p.v >= 0.15);
  const xs = seen.map((p) => p.x);
  const ys = seen.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  // Padding in the frame's real proportions: one share of the longer side.
  const side = Math.max((x1 - x0) * aspect, y1 - y0);
  const px = (side * pad) / aspect;
  const py = side * pad;
  return { x0: x0 - px, y0: y0 - py * 1.6, x1: x1 + px, y1: y1 + py };
}
