/**
 * Pose detector candidates (docs/adr/0006-pose-detector.md). One id per
 * candidate, used by the Experiments setting, the replay manifest and the
 * replay report. Android only: iOS always runs Apple Vision and ignores the
 * model passed to initialize().
 */
import type { PoseSource } from '@gfe/core';

export const DETECTOR_IDS = [
  'mlkit',
  'mlkit-accurate',
  'mp-lite',
  'mp-full',
] as const;
export type DetectorId = (typeof DETECTOR_IDS)[number];

/** Mirrors PoseModel of the native module. */
export type NativePoseModel = 'fast' | 'accurate' | 'mpLite' | 'mpFull';

/**
 * Detector of the app: MediaPipe Pose Landmarker full, chosen provisionally
 * by ADR-0006 (R07) until Test Lab confirms it on real phones. The other
 * candidates stay selectable in Experiments.
 */
export const DEFAULT_DETECTOR: DetectorId = 'mp-full';

const MODEL: Record<DetectorId, NativePoseModel> = {
  'mlkit': 'fast',
  'mlkit-accurate': 'accurate',
  'mp-lite': 'mpLite',
  'mp-full': 'mpFull',
};

export function isDetectorId(value: unknown): value is DetectorId {
  return (
    typeof value === 'string' &&
    (DETECTOR_IDS as readonly string[]).includes(value)
  );
}

export function poseModelOf(id: DetectorId): NativePoseModel {
  return MODEL[id];
}

/**
 * Landmark source tag of PoseFrame. Both ML Kit models give ML Kit
 * landmarks; both MediaPipe models give MediaPipe landmarks (the family of
 * the fixtures).
 */
export function poseSourceOf(
  id: DetectorId,
  platform: 'ios' | 'android' = 'android'
): PoseSource {
  if (platform === 'ios') return 'apple-vision';
  return id.startsWith('mp-') ? 'mediapipe' : 'mlkit';
}

/** Next detector in the list (the Experiments button cycles through them). */
export function nextDetector(id: DetectorId): DetectorId {
  const i = DETECTOR_IDS.indexOf(id);
  return DETECTOR_IDS[(i + 1) % DETECTOR_IDS.length]!;
}
