/**
 * Landmark export of a replay run (R07, docs/adr/0006-pose-detector.md):
 * every decoded frame's detector output in the fixture format of
 * tools/fixtures/extract.py, so `yarn eval:fixtures --detector <id>` can run
 * the engine on what the phone's detector saw. Detailed face points are
 * zeroed (CLAUDE.md rule 4) and values rounded to 4 decimals, as in the
 * MediaPipe fixtures. Only joint coordinates leave the phone, never pixels.
 */
import {
  DETAILED_FACE_LANDMARKS,
  LANDMARK_COUNT,
  type PoseSource,
} from '@gfe/core';
import type { DetectorId } from '../detectors';
import type { ReplayPose } from './replayRun';

export type FixtureLandmark = { x: number; y: number; z?: number; v: number };
export type FixtureFrame = {
  t: number;
  lm: FixtureLandmark[];
  src: PoseSource;
  width: number;
  height: number;
  mirrored: boolean;
};
export type LandmarkExport = {
  meta: {
    id: string;
    exercise: string;
    detector: DetectorId;
    extractor: { tool: string; model: string };
    video: { width: number; height: number; rotation: number; fps: number };
  };
  frames: FixtureFrame[];
};

const FACE = new Set(DETAILED_FACE_LANDMARKS);
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const unseen = (): FixtureLandmark => ({ x: 0, y: 0, v: 0 });

/** One frame: 33 landmarks, face detail zeroed, non-finite → unseen. */
export function toFixtureLandmarks(
  pose: ReplayPose | undefined
): FixtureLandmark[] {
  const out: FixtureLandmark[] = [];
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = pose?.landmarks[i];
    if (
      !p ||
      FACE.has(i) ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.v)
    ) {
      out.push(unseen());
      continue;
    }
    const v = r4(Math.min(1, Math.max(0, p.v)));
    out.push(
      Number.isFinite(p.z)
        ? { x: r4(p.x), y: r4(p.y), z: r4(p.z), v }
        : { x: r4(p.x), y: r4(p.y), v }
    );
  }
  return out;
}

export class LandmarkRecorder {
  private readonly frames: FixtureFrame[] = [];

  constructor(private readonly src: PoseSource) {}

  /** Adds a decoded frame; [pose] is undefined when the detector gave none. */
  add(tMs: number, pose: ReplayPose | undefined, fallback: Size): void {
    this.frames.push({
      t: Math.round(tMs),
      lm: toFixtureLandmarks(pose),
      src: this.src,
      width: pose?.width ?? fallback.width,
      height: pose?.height ?? fallback.height,
      mirrored: pose?.mirrored ?? false,
    });
  }

  get length(): number {
    return this.frames.length;
  }

  build(meta: LandmarkExport['meta']): LandmarkExport {
    return { meta, frames: this.frames };
  }
}

type Size = { width: number; height: number };

/** Native model name per detector, recorded in the export's meta. */
export const EXTRACTOR: Record<DetectorId, { tool: string; model: string }> = {
  'mlkit': { tool: 'mlkit', model: 'pose-detection (base, stream mode)' },
  'mlkit-accurate': {
    tool: 'mlkit',
    model: 'pose-detection-accurate (stream mode)',
  },
  'mp-lite': { tool: 'mediapipe-tasks-vision', model: 'pose_landmarker_lite' },
  'mp-full': { tool: 'mediapipe-tasks-vision', model: 'pose_landmarker_full' },
  'mp-lite-gpu': {
    tool: 'mediapipe-tasks-vision',
    model: 'pose_landmarker_lite (GPU delegate)',
  },
  'mp-full-gpu': {
    tool: 'mediapipe-tasks-vision',
    model: 'pose_landmarker_full (GPU delegate)',
  },
  'mp-lite-r07': {
    tool: 'mediapipe-tasks-vision',
    model: 'pose_landmarker_lite (R07 converter)',
  },
  'mp-full-r07': {
    tool: 'mediapipe-tasks-vision',
    model: 'pose_landmarker_full (R07 converter)',
  },
};
