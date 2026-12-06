/**
 * Per-second performance samples (MT-4, docs/adr/0005-device-lab.md). The
 * camera demo and replay feed raw events; once a second `flush` returns a
 * sample that is logged as `GFE_PERF {json}` and summarised by
 * tools/device/perf.ts. Numbers only: no frames, no landmarks.
 */
export type PerfSample = {
  src: 'camera' | 'replay';
  format?: string;
  /** Milliseconds covered by this sample. */
  ms: number;
  frames: number;
  detections: number;
  dropped: number;
  infer: number[];
  jsLag: number[];
  /**
   * Camera sensor timestamp → engine events ready (ms, R09; MT-7 C3:
   * p95 ≤ 250). Absent when the sensor clock is unknown.
   */
  sensorLag?: number[];
  /** Gaps > STALL_MS between results reaching JS. */
  stalls: number;
  /** Longest gap between results reaching JS (ms). */
  maxGap: number;
  /** Errors thrown in the frame-pipeline worklets so far (camera only). */
  errors?: number;
  /** ADR-0006 candidate that ran (R08). */
  detector?: string;
  /** MediaPipe delegate that ran ("cpu", "gpu"); null for ML Kit (R08). */
  delegate?: string | null;
  /** Why a requested GPU delegate is not used, if it is not (R08). */
  fallback?: string | null;
  /** Time of each native step of the detections in this sample (R08). */
  steps?: Record<string, number[]>;
};

/** Native step timings of one frame source (drainTimings(), R08). */
export type SourceTimings = {
  delegate: string | null;
  fallback: string | null;
  steps: Record<string, number[]>;
};

const asTimings = (x: unknown): SourceTimings | undefined => {
  if (typeof x !== 'object' || x === null) return undefined;
  const o = x as Record<string, unknown>;
  const steps: Record<string, number[]> = {};
  if (typeof o.steps === 'object' && o.steps !== null) {
    for (const [k, v] of Object.entries(o.steps as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      steps[k] = v.filter(
        (n): n is number => typeof n === 'number' && Number.isFinite(n)
      );
    }
  }
  return {
    delegate: typeof o.delegate === 'string' ? o.delegate : null,
    fallback: typeof o.fallback === 'string' ? o.fallback : null,
    steps,
  };
};

/**
 * Parses NitroPoseExercises.drainTimings(). Never throws: a broken string
 * gives no timings (the numbers are diagnostics, never control flow).
 */
export function parseTimings(json: string): {
  camera?: SourceTimings;
  replay?: SourceTimings;
} {
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    return { camera: asTimings(raw.camera), replay: asTimings(raw.replay) };
  } catch {
    return {};
  }
}

/** Adds the values of `from` to `into`, step by step. */
export function mergeSteps(
  into: Record<string, number[]>,
  from: Record<string, number[]>
) {
  for (const [k, v] of Object.entries(from)) {
    const list = into[k] ?? (into[k] = []);
    for (const x of v) list.push(x);
  }
}

/** A result that takes longer than this to arrive counts as a stall (MT-4). */
export const STALL_MS = 700;

const round = (x: number) => Math.round(x * 10) / 10;

export class PerfSampler {
  private start: number | null = null;
  private lastResultT: number | null = null;
  private infer: number[] = [];
  private jsLag: number[] = [];
  private sensorLag: number[] = [];
  private stalls = 0;
  private maxGap = 0;
  private frames0 = 0;
  private detections0 = 0;
  private dropped0 = 0;
  private steps: Record<string, number[]> = {};
  private delegate: string | null | undefined;
  private fallback: string | null | undefined;

  constructor(
    private readonly src: 'camera' | 'replay',
    private format?: string,
    private readonly detector?: string
  ) {}

  /** Native step timings drained since the last call (R08). */
  addTimings(t: SourceTimings | undefined) {
    if (!t) return;
    mergeSteps(this.steps, t.steps);
    if (t.delegate !== null) this.delegate = t.delegate;
    if (t.fallback !== null) this.fallback = t.fallback;
  }

  setFormat(format: string) {
    this.format = format;
  }

  /** A detector result reached JS at `now` (ms). */
  result(
    now: number,
    inferenceMs: number | null,
    jsLagMs: number | null,
    sensorLagMs: number | null = null
  ) {
    if (sensorLagMs !== null && Number.isFinite(sensorLagMs)) {
      this.sensorLag.push(round(Math.max(0, sensorLagMs)));
    }
    if (this.start === null) this.start = now;
    if (inferenceMs !== null && Number.isFinite(inferenceMs)) {
      this.infer.push(round(inferenceMs));
    }
    if (jsLagMs !== null && Number.isFinite(jsLagMs)) {
      this.jsLag.push(round(Math.max(0, jsLagMs)));
    }
    if (this.lastResultT !== null) {
      const gap = now - this.lastResultT;
      if (gap > STALL_MS) this.stalls++;
      if (gap > this.maxGap) this.maxGap = gap;
    }
    this.lastResultT = now;
  }

  /**
   * Returns a sample when at least a second has passed since the last one.
   * Counters are cumulative (frames, detections, dropped since start of the
   * set); the sample holds the difference.
   */
  flush(
    now: number,
    counters: { frames: number; detections: number; dropped: number },
    force = false
  ): PerfSample | null {
    if (this.start === null) {
      this.start = now;
      this.frames0 = counters.frames;
      this.detections0 = counters.detections;
      this.dropped0 = counters.dropped;
      return null;
    }
    // A stall still in progress counts towards the longest gap.
    if (this.lastResultT !== null) {
      this.maxGap = Math.max(this.maxGap, now - this.lastResultT);
    }
    const ms = now - this.start;
    if (ms < 1000 && !force) return null;
    const sample: PerfSample = {
      src: this.src,
      ...(this.format ? { format: this.format } : {}),
      ms,
      frames: counters.frames - this.frames0,
      detections: counters.detections - this.detections0,
      dropped: counters.dropped - this.dropped0,
      infer: this.infer,
      jsLag: this.jsLag,
      ...(this.sensorLag.length ? { sensorLag: this.sensorLag } : {}),
      stalls: this.stalls,
      maxGap: Math.round(this.maxGap),
      ...(this.detector ? { detector: this.detector } : {}),
      ...(this.delegate !== undefined ? { delegate: this.delegate } : {}),
      ...(this.fallback ? { fallback: this.fallback } : {}),
      ...(Object.keys(this.steps).length > 0 ? { steps: this.steps } : {}),
    };
    this.steps = {};
    this.start = now;
    this.frames0 = counters.frames;
    this.detections0 = counters.detections;
    this.dropped0 = counters.dropped;
    this.infer = [];
    this.jsLag = [];
    this.sensorLag = [];
    this.stalls = 0;
    this.maxGap = 0;
    return sample;
  }
}
