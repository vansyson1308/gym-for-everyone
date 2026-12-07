/**
 * Summary of the app's GFE_PERF samples (MT-4). The app logs one sample per
 * second while the camera or replay runs; see example/src/diagnostics/perf.ts
 * for the producer. Raw per-frame values are pooled so percentiles are true
 * percentiles over the run, not averages of per-second percentiles.
 */
import { percentile } from './reportLib';

export type PerfSample = {
  /** Source of frames: 'camera' or 'replay'. */
  src?: string;
  /** Analysis format, e.g. "640x480 yuv @30". */
  format?: string;
  /** Camera frames that reached the frame processor in this second. */
  frames?: number;
  /** Detector runs in this second. */
  detections?: number;
  /** Frames dropped (busy runner or camera "out-of-buffers"). */
  dropped?: number;
  /** Inference times (ms) of the detections in this second. */
  infer?: number[];
  /** Detector result → JS handled (ms) for results in this second. */
  jsLag?: number[];
  /** Camera sensor timestamp → engine events (ms, R09). */
  sensorLag?: number[];
  /** Gaps between consecutive results reaching JS (ms) longer than 700 ms. */
  stalls?: number;
  /** Duration this sample covers (ms); default 1000. */
  ms?: number;
};

export type PerfSummary = {
  samples: number;
  format: string | null;
  cameraFps: number | null;
  detectFps: number | null;
  inferP50: number | null;
  inferP95: number | null;
  jsLagP95: number | null;
  /** Sensor timestamp → events p95 (R09; null before R09 or unknown clock). */
  sensorLagP95: number | null;
  stalls700: number;
  dropped: number | null;
};

const isNum = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x);
const nums = (x: unknown): number[] =>
  Array.isArray(x) ? x.filter(isNum) : [];

/**
 * Samples of the run's main detector: the first sample's `detector` (R08).
 * The screens part of device-smoke ends with a short run on a GPU candidate;
 * its samples must not mix into the main figures. Samples without a
 * `detector` field (before R08) are all kept.
 */
export function mainDetectorSamples(
  raw: Record<string, unknown>[]
): Record<string, unknown>[] {
  const first = raw.find((s) => typeof s.detector === 'string')?.detector;
  if (first === undefined) return raw;
  return raw.filter((s) => s.detector === undefined || s.detector === first);
}

export function summarizePerf(
  raw: Record<string, unknown>[]
): PerfSummary | null {
  if (raw.length === 0) return null;
  const samples = raw as PerfSample[];
  const rate = (key: 'frames' | 'detections') =>
    samples
      .filter((s) => isNum(s[key]))
      .map((s) => (s[key]! * 1000) / (isNum(s.ms) && s.ms > 0 ? s.ms : 1000));
  const infer = samples.flatMap((s) => nums(s.infer));
  const jsLag = samples.flatMap((s) => nums(s.jsLag));
  const sensorLag = samples.flatMap((s) => nums(s.sensorLag));
  const dropped = samples.filter((s) => isNum(s.dropped));
  const format = samples.find((s) => typeof s.format === 'string')?.format;
  return {
    samples: samples.length,
    format: format ?? null,
    cameraFps: percentile(rate('frames'), 50),
    detectFps: percentile(rate('detections'), 50),
    inferP50: percentile(infer, 50),
    inferP95: percentile(infer, 95),
    jsLagP95: percentile(jsLag, 95),
    sensorLagP95: percentile(sensorLag, 95),
    stalls700: samples.reduce(
      (a, s) => a + (isNum(s.stalls) ? s.stalls : 0),
      0
    ),
    dropped:
      dropped.length === 0
        ? null
        : dropped.reduce((a, s) => a + (s.dropped as number), 0),
  };
}
