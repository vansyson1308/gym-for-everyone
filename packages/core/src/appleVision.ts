/**
 * Apple Vision body pose (VNHumanBodyPoseObservation, 19 joints) → MediaPipe
 * Pose indices. `ios/NitroPoseExercises.swift` must use exactly this table;
 * a test compares the two.
 *
 * `neck` and `root` have no MediaPipe equivalent and are not exported;
 * MediaPipe points Vision lacks (inner/outer eyes, mouth, hands, heels, toes)
 * stay at v = 0.
 */
import { LM } from './pose';

export const APPLE_VISION_JOINTS = [
  'nose',
  'leftEye',
  'rightEye',
  'leftEar',
  'rightEar',
  'neck',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'root',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
] as const;

export type AppleVisionJoint = (typeof APPLE_VISION_JOINTS)[number];

export const APPLE_VISION_TO_MEDIAPIPE: Readonly<
  Partial<Record<AppleVisionJoint, number>>
> = {
  nose: LM.NOSE,
  leftEye: LM.LEFT_EYE,
  rightEye: LM.RIGHT_EYE,
  leftEar: LM.LEFT_EAR,
  rightEar: LM.RIGHT_EAR,
  leftShoulder: LM.LEFT_SHOULDER,
  rightShoulder: LM.RIGHT_SHOULDER,
  leftElbow: LM.LEFT_ELBOW,
  rightElbow: LM.RIGHT_ELBOW,
  leftWrist: LM.LEFT_WRIST,
  rightWrist: LM.RIGHT_WRIST,
  leftHip: LM.LEFT_HIP,
  rightHip: LM.RIGHT_HIP,
  leftKnee: LM.LEFT_KNEE,
  rightKnee: LM.RIGHT_KNEE,
  leftAnkle: LM.LEFT_ANKLE,
  rightAnkle: LM.RIGHT_ANKLE,
};

/** MediaPipe indices that an Apple Vision frame can never fill. */
export const APPLE_VISION_MISSING: readonly number[] = Object.values(LM).filter(
  (i) => !Object.values(APPLE_VISION_TO_MEDIAPIPE).includes(i)
);
