/**
 * G6 frame-skip replay (R10, docs/adr/0006-pose-detector.md round 4): which
 * decoded video frames a phone pipeline would hand to the detector. A
 * virtual camera delivers `cameraFps` frames/s on the video's own clock
 * (tick k at t0 + k / cameraFps, no jitter), each carrying the video frame
 * nearest in time; once the detector takes a frame it is busy `busyMs` of
 * video time, and frames arriving meanwhile are dropped (latest frame wins,
 * no queue). A video frame already taken is skipped.
 *
 * This is tools/fixtures/simulate.ts `simulatePipeline` with jitter 0, on
 * the frame times instead of the landmarks: run on the same times it picks
 * the same frames (tools/fixtures/__tests__/frameSkip.test.ts), so G6 and
 * the landmark simulation of the same level differ only by what the
 * detector saw. Times are whole milliseconds, as the landmark export
 * writes them.
 */

/** G6 levels (ADR-0006 round 4): detector-limited rate → busy time, 30 fps camera. */
export const G6_LEVELS: Readonly<
  Record<string, { cameraFps: number; busyMs: number }>
> = {
  '15': { cameraFps: 30, busyMs: 59 },
  '10': { cameraFps: 30, busyMs: 78 },
  '7.5': { cameraFps: 30, busyMs: 113 },
};

/** Indices (ascending) of the frames the detector takes. */
export function pipelineFrames(
  times: readonly number[],
  cameraFps: number,
  busyMs: number
): number[] {
  if (times.length === 0) return [];
  if (!(cameraFps > 0) || !(busyMs >= 0)) {
    throw new Error(`bad pipeline ${cameraFps} fps, ${busyMs} ms`);
  }
  for (let i = 1; i < times.length; i++) {
    if (!(times[i]! >= times[i - 1]!)) {
      throw new Error('frame times must not decrease');
    }
  }
  const dt = 1000 / cameraFps;
  const t0 = times[0]!;
  const end = times[times.length - 1]!;
  const out: number[] = [];
  let freeAt = -Infinity;
  let src = 0;
  let lastSrc = -1;
  for (let k = 0; ; k++) {
    const arrive = t0 + k * dt;
    if (arrive > end + dt) break;
    if (arrive < freeAt) continue;
    while (
      src + 1 < times.length &&
      Math.abs(times[src + 1]! - arrive) <= Math.abs(times[src]! - arrive)
    ) {
      src++;
    }
    if (src === lastSrc) continue;
    lastSrc = src;
    out.push(src);
    freeAt = arrive + busyMs;
  }
  return out;
}
