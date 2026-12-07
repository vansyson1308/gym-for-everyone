/**
 * The "latest result" mailbox between the detector worklet and the JS thread
 * (docs/adr/0005-device-lab.md, MT-1). The worklet writes the newest
 * detection as JSON into a string synchronizable; JS reads it once per
 * display frame. Pure functions, tested on Node.
 */
import type {
  NativeLandmark,
  NativePose,
} from 'react-native-nitro-pose-exercises';

/** What the JS thread receives for each processed frame. */
export type DetectionResult = {
  /** Increases with every detection; JS skips a result it has seen. */
  seq: number;
  /** Null when the detector found no person. */
  pose: NativePose | null;
  /**
   * Detector time for this frame, also when no person was found (MT-4);
   * null when the detector failed or timed out.
   */
  inferenceMs: number | null;
  /** Date.now() when the frame reached the frame processor. */
  tFrame: number;
  /**
   * The frame's sensor timestamp in ms (R09: `PoseFrame.t`); null when the
   * frame had none (invalid frame).
   */
  tSensor: number | null;
  /** Clock the sensor timestamp is on; null when unknown. */
  sensorClock: 'monotonic' | 'realtime' | null;
  /** Date.now() when the detector returned. */
  tDetected: number;
  /**
   * R10 Part C: age of the frame that carried this result when it reached
   * the frame processor (sensor clock, ms); null when the clock is unknown.
   */
  arriveMs: number | null;
  /** R10 Part C: Date.now() when the async runner started on that frame. */
  tStart: number | null;
  /** Detector runs since mount (for detection fps). */
  detections: number;
  /** Frames that reached the frame processor since mount. */
  frames: number;
  /** Frames dropped because the detector was still busy, since mount. */
  dropped: number;
  /** Analysis frame format, e.g. "640x480 yuv-420-8-bit-full". */
  format: string;
};

const num = (v: unknown, name: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`mailbox: ${name} is not a number`);
  }
  return v;
};

const optNum = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

function parsePose(v: unknown): NativePose | null {
  if (v === null || v === undefined) return null;
  const p = v as Record<string, unknown>;
  if (!Array.isArray(p.landmarks)) {
    throw new Error('mailbox: pose.landmarks is not an array');
  }
  return {
    landmarks: p.landmarks.map((l: unknown, i: number) => {
      const lm = (l ?? {}) as Record<string, unknown>;
      return {
        x: num(lm.x, `landmark ${i}.x`),
        y: num(lm.y, `landmark ${i}.y`),
        z: num(lm.z, `landmark ${i}.z`),
        v: num(lm.v, `landmark ${i}.v`),
      };
    }),
    width: num(p.width, 'pose.width'),
    height: num(p.height, 'pose.height'),
    mirrored: p.mirrored === true,
    inferenceMs: num(p.inferenceMs, 'pose.inferenceMs'),
  };
}

/**
 * The native detector returns a pose whose landmarks all have v = 0 when it
 * ran but found no person (so inferenceMs is still reported, MT-4).
 */
export function hasPerson(pose: NativePose | null | undefined): boolean {
  return !!pose && pose.landmarks.some((l) => l.v > 0);
}

/** Parses what the worklet wrote; throws on anything malformed. */
export function parseMailbox(raw: string): DetectionResult {
  const o = JSON.parse(raw) as Record<string, unknown>;
  const pose = parsePose(o.pose);
  return {
    seq: num(o.seq, 'seq'),
    pose: hasPerson(pose) ? pose : null,
    inferenceMs: pose ? pose.inferenceMs : null,
    tFrame: num(o.tFrame, 'tFrame'),
    tSensor:
      typeof o.tSensor === 'number' && Number.isFinite(o.tSensor)
        ? o.tSensor
        : null,
    sensorClock:
      o.sensorClock === 'monotonic' || o.sensorClock === 'realtime'
        ? o.sensorClock
        : null,
    tDetected: num(o.tDetected, 'tDetected'),
    arriveMs: optNum(o.arriveMs),
    tStart: optNum(o.tStart),
    detections: num(o.detections, 'detections'),
    frames: num(o.frames, 'frames'),
    dropped: num(o.dropped, 'dropped'),
    format: typeof o.format === 'string' ? o.format : '',
  };
}

/**
 * Drawing only: light visibility-weighted smoothing of the skeleton. The TS
 * core applies its own One Euro filter to the raw landmarks.
 */
export function smoothForDrawing(
  prev: NativeLandmark[] | null,
  pose: NativePose | null
): NativeLandmark[] | null {
  if (!pose) return null;
  return pose.landmarks.map((lm, i) => {
    const p = prev?.[i];
    if (!p || p.v === 0) return lm;
    const a = Math.max(0.3, Math.min(0.8, lm.v));
    return {
      x: p.x + (lm.x - p.x) * a,
      y: p.y + (lm.y - p.y) * a,
      z: lm.z,
      v: lm.v,
    };
  });
}
