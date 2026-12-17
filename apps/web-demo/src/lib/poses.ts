/**
 * Start poses drawn as the avatar on the exercise cards and the camera
 * setup guide: made from the synthetic figure of the core tests, so no
 * person is behind them (rule 4).
 */
import type { Landmark } from '@gfe/core';
import { sideBody, toLandmarks } from '../../../../packages/core/src/synth';

export const POSE_ASPECT = 720 / 1280;

export function startPose(exercise: string): Landmark[] {
  if (exercise === 'pushup') {
    return toLandmarks(
      sideBody({
        ankle: { x: 0.08, y: 0.62 },
        facing: 1,
        shin: 76,
        thigh: 78,
        torso: 79,
        wristTarget: { x: 0.43, y: 0.66 },
      }),
      { mirrorFarSide: 0.3, aspect: POSE_ASPECT }
    );
  }
  if (exercise === 'plank') {
    return toLandmarks(
      sideBody({
        ankle: { x: 0.06, y: 0.6 },
        facing: 1,
        shin: 78,
        thigh: 80,
        torso: 81,
        upperArm: 180,
        forearm: 90,
      }),
      { mirrorFarSide: 0.3, aspect: POSE_ASPECT }
    );
  }
  return toLandmarks(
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
  );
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
