/**
 * Latency and throughput counters for the camera demo (M1-9 measurement,
 * docs/adr/0003-ts-core-on-js-thread.md). Pure TypeScript, no React Native.
 *
 * Timestamps (all Date.now() milliseconds):
 * - tFrame:    the frame reached the frame processor (camera → JS worklet);
 * - tDetected: the native detector returned;
 * - tJs:       the JS thread received the result;
 * - tEvent:    the TS core finished processing it (events are ready).
 *
 * R09: sensorToEventMs is measured on the camera sensor's own clock (frame
 * timestamp → events ready), so it also covers the time before the frame
 * reached the frame processor.
 */

export type PoseTiming = {
  tFrame: number;
  tDetected: number;
  tJs: number;
  tEvent: number;
  /** Time inside the detector reported by native code. */
  inferenceMs: number;
  /** Sensor timestamp → events ready; null when the clock is unknown. */
  sensorToEventMs?: number | null;
};

export type LatencySummary = {
  samples: number;
  /** frame → event, the latency a rep event has (target ≤ 150 ms). */
  totalAvgMs: number | null;
  totalP95Ms: number | null;
  inferenceAvgMs: number | null;
  /** detector → JS hop (thread switch + backpressure wait). */
  hopAvgMs: number | null;
  coreAvgMs: number | null;
  /** Results processed by the TS core per second (recent window). */
  processedFps: number | null;
  /** Latency of REP_DONE events only. */
  repEvents: number;
  repP95Ms: number | null;
  /** Sensor timestamp → events ready (R09, MT-7 C3: p95 ≤ 250 ms). */
  sensorP95Ms: number | null;
};

/** Fixed-size ring buffer of numbers. */
export class Ring {
  private readonly data: number[] = [];
  private next = 0;

  constructor(private readonly size: number) {}

  push(x: number): void {
    if (this.data.length < this.size) this.data.push(x);
    else this.data[this.next] = x;
    this.next = (this.next + 1) % this.size;
  }

  get length(): number {
    return this.data.length;
  }

  values(): number[] {
    return [...this.data];
  }

  clear(): void {
    this.data.length = 0;
    this.next = 0;
  }
}

export function mean(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** Nearest-rank percentile (p in 0..100). */
export function percentile(xs: readonly number[], p: number): number | null {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

const round1 = (x: number | null) =>
  x === null ? null : Math.round(x * 10) / 10;

export class LatencyTracker {
  private readonly total: Ring;
  private readonly inference: Ring;
  private readonly hop: Ring;
  private readonly core: Ring;
  private readonly processedAt: Ring;
  private readonly rep: Ring;
  private readonly sensor: Ring;
  private repCount = 0;

  constructor(window = 300) {
    this.total = new Ring(window);
    this.inference = new Ring(window);
    this.hop = new Ring(window);
    this.core = new Ring(window);
    this.processedAt = new Ring(window);
    this.rep = new Ring(window);
    this.sensor = new Ring(window);
  }

  record(timing: PoseTiming, hadRepEvent = false): void {
    const total = timing.tEvent - timing.tFrame;
    this.total.push(total);
    this.inference.push(timing.inferenceMs);
    this.hop.push(timing.tJs - timing.tDetected);
    this.core.push(timing.tEvent - timing.tJs);
    this.processedAt.push(timing.tEvent);
    const s = timing.sensorToEventMs;
    if (s !== null && s !== undefined && Number.isFinite(s)) {
      this.sensor.push(s);
    }
    if (hadRepEvent) {
      this.rep.push(total);
      this.repCount += 1;
    }
  }

  summary(): LatencySummary {
    const totals = this.total.values();
    const times = this.processedAt.values().sort((a, b) => a - b);
    let fps: number | null = null;
    if (times.length >= 2) {
      const span = times[times.length - 1]! - times[0]!;
      fps = span > 0 ? ((times.length - 1) * 1000) / span : null;
    }
    return {
      samples: totals.length,
      totalAvgMs: round1(mean(totals)),
      totalP95Ms: round1(percentile(totals, 95)),
      inferenceAvgMs: round1(mean(this.inference.values())),
      hopAvgMs: round1(mean(this.hop.values())),
      coreAvgMs: round1(mean(this.core.values())),
      processedFps: round1(fps),
      repEvents: this.repCount,
      repP95Ms: round1(percentile(this.rep.values(), 95)),
      sensorP95Ms: round1(percentile(this.sensor.values(), 95)),
    };
  }

  reset(): void {
    [
      this.total,
      this.inference,
      this.hop,
      this.core,
      this.processedAt,
      this.rep,
      this.sensor,
    ].forEach((r) => r.clear());
    this.repCount = 0;
  }
}
