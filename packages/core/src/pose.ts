/**
 * Pose data contract shared by native detectors, fixtures and the TS core.
 * See docs/SPEC.md §5. Landmark indices follow MediaPipe Pose (33 points).
 */

export const LANDMARK_COUNT = 33;

/** MediaPipe Pose landmark indices (0..32). */
export const LM = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export type LandmarkName = keyof typeof LM;

/**
 * Detailed face points that fixtures must not keep (privacy rule: joints only).
 * Nose is kept as a coarse head reference; eyes/ears/mouth are dropped.
 */
export const DETAILED_FACE_LANDMARKS: readonly number[] = [
  LM.LEFT_EYE_INNER,
  LM.LEFT_EYE,
  LM.LEFT_EYE_OUTER,
  LM.RIGHT_EYE_INNER,
  LM.RIGHT_EYE,
  LM.RIGHT_EYE_OUTER,
  LM.LEFT_EAR,
  LM.RIGHT_EAR,
  LM.MOUTH_LEFT,
  LM.MOUTH_RIGHT,
];

/** x, y normalized to [0..1] relative to the image; v = visibility 0..1. */
export type Landmark = { x: number; y: number; z?: number; v: number };

export type PoseSource = 'mlkit' | 'apple-vision' | 'mediapipe';

export type PoseFrame = {
  /** Timestamp in milliseconds. */
  t: number;
  /** Always LANDMARK_COUNT entries; missing joints have v = 0. */
  lm: Landmark[];
  /** World coordinates in metres, origin at the hips (if available). */
  world?: { x: number; y: number; z: number }[];
  src: PoseSource;
  width: number;
  height: number;
  mirrored: boolean;
};

/** Landmark layout returned by the native detectors (src/NitroPoseExercises.nitro.ts). */
export type DetectorLandmark = { x: number; y: number; z: number; v: number };

export type DetectorPose = {
  landmarks: readonly DetectorLandmark[];
  width: number;
  height: number;
  mirrored: boolean;
};

/**
 * Builds the PoseFrame contract from a native detection. Pads or truncates to
 * 33 landmarks, maps non-finite values to "not seen" and drops z when the
 * detector has no depth (Apple Vision reports 0).
 */
export function poseFrameFromDetector(
  pose: DetectorPose,
  t: number,
  src: PoseSource
): PoseFrame {
  const lm: Landmark[] = [];
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = pose.landmarks[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      lm.push({ x: 0, y: 0, v: 0 });
      continue;
    }
    const v = Number.isFinite(p.v) ? Math.min(1, Math.max(0, p.v)) : 0;
    lm.push(
      src === 'apple-vision' || !Number.isFinite(p.z)
        ? { x: p.x, y: p.y, v }
        : { x: p.x, y: p.y, z: p.z, v }
    );
  }
  return {
    t,
    lm,
    src,
    width: pose.width,
    height: pose.height,
    mirrored: pose.mirrored,
  };
}
