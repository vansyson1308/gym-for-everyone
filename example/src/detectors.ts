/**
 * Pose detector candidates (docs/adr/0006-pose-detector.md). One id per
 * candidate, used by the Experiments setting, the replay manifest and the
 * replay report. Android only: iOS always runs Apple Vision and ignores the
 * model passed to initialize().
 *
 * R08 (ADR-0006 round 2): a MediaPipe candidate is a model, a delegate and
 * an image converter. `-gpu` runs the GPU delegate (falls back to CPU on a
 * phone without a usable GPU, logged as GFE_DIAG). `-r07` keeps the R07
 * per-pixel converter: same pixels, same landmarks as the plain id, only
 * there to measure on real phones what the R08 converter saves.
 */
import type { PoseSource } from '@gfe/core';

export const DETECTOR_IDS = [
  'mlkit',
  'mlkit-accurate',
  'mp-lite',
  'mp-full',
  'mp-lite-gpu',
  'mp-full-gpu',
  'mp-lite-r07',
  'mp-full-r07',
] as const;
export type DetectorId = (typeof DETECTOR_IDS)[number];

/** Mirrors PoseModel of the native module. */
export type NativePoseModel = 'fast' | 'accurate' | 'mpLite' | 'mpFull';

/** Mirrors MediaPipeOptions of the native module. */
export type NativeMediaPipeOptions = {
  delegate: 'cpu' | 'gpu';
  converter: 'bulk' | 'perPixel';
};

export type DetectorConfig = {
  model: NativePoseModel;
  /** MediaPipe candidates only. */
  mediaPipe?: NativeMediaPipeOptions;
};

/**
 * Detector of the app: MediaPipe Pose Landmarker full, chosen provisionally
 * by ADR-0006 (R07) until Test Lab confirms it on real phones. The other
 * candidates stay selectable in Experiments.
 */
export const DEFAULT_DETECTOR: DetectorId = 'mp-full';

const cpu: NativeMediaPipeOptions = { delegate: 'cpu', converter: 'bulk' };
const gpu: NativeMediaPipeOptions = { delegate: 'gpu', converter: 'bulk' };
const r07: NativeMediaPipeOptions = { delegate: 'cpu', converter: 'perPixel' };

const CONFIG: Record<DetectorId, DetectorConfig> = {
  'mlkit': { model: 'fast' },
  'mlkit-accurate': { model: 'accurate' },
  'mp-lite': { model: 'mpLite', mediaPipe: cpu },
  'mp-full': { model: 'mpFull', mediaPipe: cpu },
  'mp-lite-gpu': { model: 'mpLite', mediaPipe: gpu },
  'mp-full-gpu': { model: 'mpFull', mediaPipe: gpu },
  'mp-lite-r07': { model: 'mpLite', mediaPipe: r07 },
  'mp-full-r07': { model: 'mpFull', mediaPipe: r07 },
};

export function isDetectorId(value: unknown): value is DetectorId {
  return (
    typeof value === 'string' &&
    (DETECTOR_IDS as readonly string[]).includes(value)
  );
}

export function detectorConfig(id: DetectorId): DetectorConfig {
  return CONFIG[id];
}

export function poseModelOf(id: DetectorId): NativePoseModel {
  return CONFIG[id].model;
}

/**
 * The native calls that make `id` the active detector: MediaPipe options
 * first (read by initialize() and openReplay()), then the model.
 */
export async function applyDetector(
  native: {
    setMediaPipeOptions(options: NativeMediaPipeOptions): void;
    initialize(model: NativePoseModel): Promise<void>;
  },
  id: DetectorId
): Promise<void> {
  const cfg = CONFIG[id];
  if (cfg.mediaPipe) native.setMediaPipeOptions(cfg.mediaPipe);
  await native.initialize(cfg.model);
}

/**
 * Landmark source tag of PoseFrame. Both ML Kit models give ML Kit
 * landmarks; every MediaPipe candidate gives MediaPipe landmarks (the family
 * of the fixtures).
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
