/**
 * Sensor timestamps of camera frames (R09, QC-R08: `PoseFrame.t` comes from
 * the frame's own timestamp, not from Date.now() when the worklet ran).
 * Pure, worklet-safe functions, tested on Node.
 *
 * VisionCamera 5 `Frame.timestamp` is the presentation time of the frame in
 * the platform's unit: Android CameraX `ImageInfo.getTimestamp()`, in
 * nanoseconds; iOS `CMSampleBuffer` presentation time, in seconds on the
 * host clock. The clock behind it is the sensor's, not the wall clock, so
 * "how old is this frame" needs "now" on the same clock
 * (`gfeDevice.sensorClocksMs()`).
 */

export type SensorClock = 'monotonic' | 'realtime';
export type SensorClocks = { monotonicMs: number; realtimeMs: number };

/** `frame.timestamp` in ms; NaN when the frame is invalid (timestamp 0). */
export function frameTimestampMs(timestamp: number, os: string): number {
  'worklet';
  if (!(timestamp > 0)) return Number.NaN;
  return os === 'ios' ? timestamp * 1000 : timestamp / 1e6;
}

/** A frame is at most this old when it reaches the frame processor. */
const MAX_AGE_MS = 5000;
/** Clock reads may disagree by a little (different syscalls). */
const SLACK_MS = 5;

/**
 * The clock a sensor time is on: the one whose "now" is just after it
 * (a frame cannot come from the future, nor be seconds old on arrival).
 * Null when neither fits (unknown time base).
 */
export function pickSensorClock(
  sensorMs: number,
  now: SensorClocks
): SensorClock | null {
  'worklet';
  if (!Number.isFinite(sensorMs)) return null;
  const ageM = now.monotonicMs - sensorMs;
  const ageR = now.realtimeMs - sensorMs;
  const okM = ageM >= -SLACK_MS && ageM <= MAX_AGE_MS;
  const okR = ageR >= -SLACK_MS && ageR <= MAX_AGE_MS;
  if (okM && okR)
    return Math.abs(ageM) <= Math.abs(ageR) ? 'monotonic' : 'realtime';
  if (okM) return 'monotonic';
  if (okR) return 'realtime';
  return null;
}

/** Age of a sensor time on its clock; null for an unknown clock. */
export function sensorAgeMs(
  sensorMs: number,
  clock: SensorClock | null,
  now: SensorClocks
): number | null {
  'worklet';
  if (clock === null || !Number.isFinite(sensorMs)) return null;
  return (clock === 'monotonic' ? now.monotonicMs : now.realtimeMs) - sensorMs;
}

/**
 * Times the engine sees must not go back (one bad frame would otherwise
 * reset the filters): a sensor time at or before the previous one is moved
 * 1 ms after it.
 */
export function monotonicT(t: number, prev: number | null): number {
  'worklet';
  if (prev === null || t > prev) return t;
  return prev + 1;
}
