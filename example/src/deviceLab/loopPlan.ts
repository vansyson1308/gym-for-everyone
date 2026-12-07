/**
 * Test Lab game loop scenario 1, the camera part (R08, ADR-0006 round 2):
 * the camera runs once per segment, each segment one detector candidate.
 * The plan comes from `loop.json` in the device-lab folder (pushed by
 * tools/device/test-lab.sh); without it, one 5-minute segment on the
 * app's own detector (MT-5 as before R08).
 */
import { isDetectorId, type DetectorId } from '../detectors';

/**
 * `worker` / `fakeBusyMs` (R10 Part C): the Android camera pipeline of the
 * segment (`setCameraPipeline`); absent = the app's default (worker, no
 * fake busy time).
 */
export type CameraSegment = {
  detector: DetectorId;
  seconds: number;
  pipeline?: { worker: boolean; fakeBusyMs: number };
};

/** Upper bound of the fake busy time of a segment (ms). */
export const MAX_FAKE_BUSY_MS = 1000;

/** Upper bound per segment; Test Lab stops a whole run at 45 minutes. */
export const MAX_SEGMENT_SECONDS = 600;
export const DEFAULT_SEGMENT_SECONDS = 300;

export function parseLoopPlan(
  text: string | undefined | null,
  fallback: DetectorId
): CameraSegment[] {
  const one = [{ detector: fallback, seconds: DEFAULT_SEGMENT_SECONDS }];
  if (!text) return one;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return one;
  }
  const camera = (raw as { camera?: unknown } | null)?.camera;
  if (!Array.isArray(camera)) return one;
  const segments: CameraSegment[] = [];
  for (const c of camera) {
    const { detector, seconds, worker, fakeBusyMs } = (c ?? {}) as Record<
      string,
      unknown
    >;
    if (!isDetectorId(detector)) continue;
    const s =
      typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
        ? Math.min(Math.round(seconds), MAX_SEGMENT_SECONDS)
        : DEFAULT_SEGMENT_SECONDS;
    const busy =
      typeof fakeBusyMs === 'number' &&
      Number.isFinite(fakeBusyMs) &&
      fakeBusyMs > 0
        ? Math.min(Math.round(fakeBusyMs), MAX_FAKE_BUSY_MS)
        : 0;
    const segment: CameraSegment = { detector, seconds: s };
    if (typeof worker === 'boolean' || busy > 0) {
      segment.pipeline = { worker: worker !== false, fakeBusyMs: busy };
    }
    segments.push(segment);
  }
  return segments.length > 0 ? segments : one;
}

/** Name of the device-lab file holding one segment's samples. */
export function segmentFileName(index: number, detector: DetectorId): string {
  return `camera-${index + 1}-${detector}.json`;
}
