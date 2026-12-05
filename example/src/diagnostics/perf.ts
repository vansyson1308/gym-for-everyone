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
  /** Gaps > STALL_MS between results reaching JS. */
  stalls: number;
  /** Longest gap between results reaching JS (ms). */
  maxGap: number;
  /** Errors thrown in the frame-pipeline worklets so far (camera only). */
  errors?: number;
};

/** A result that takes longer than this to arrive counts as a stall (MT-4). */
export const STALL_MS = 700;

const round = (x: number) => Math.round(x * 10) / 10;

export class PerfSampler {
  private start: number | null = null;
  private lastResultT: number | null = null;
  private infer: number[] = [];
  private jsLag: number[] = [];
  private stalls = 0;
  private maxGap = 0;
  private frames0 = 0;
  private detections0 = 0;
  private dropped0 = 0;

  constructor(
    private readonly src: 'camera' | 'replay',
    private format?: string
  ) {}

  setFormat(format: string) {
    this.format = format;
  }

  /** A detector result reached JS at `now` (ms). */
  result(now: number, inferenceMs: number | null, jsLagMs: number | null) {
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
      stalls: this.stalls,
      maxGap: Math.round(this.maxGap),
    };
    this.start = now;
    this.frames0 = counters.frames;
    this.detections0 = counters.detections;
    this.dropped0 = counters.dropped;
    this.infer = [];
    this.jsLag = [];
    this.stalls = 0;
    this.maxGap = 0;
    return sample;
  }
}
