import { describe, expect, it } from '@jest/globals';
import { LatencyTracker, Ring, mean, percentile } from '../latency';

describe('latency helpers', () => {
  it('computes mean and nearest-rank percentiles', () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 3])).toBe(2);
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile(xs, 100)).toBe(100);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeNull();
  });

  it('keeps only the last N values in the ring', () => {
    const r = new Ring(3);
    [1, 2, 3, 4, 5].forEach((x) => r.push(x));
    expect(r.values().sort()).toEqual([3, 4, 5]);
    r.clear();
    expect(r.length).toBe(0);
  });
});

describe('LatencyTracker', () => {
  it('splits frame → event latency and counts throughput', () => {
    const tr = new LatencyTracker();
    for (let i = 0; i < 31; i++) {
      const tFrame = 1000 + i * 33;
      tr.record(
        {
          tFrame,
          tDetected: tFrame + 40,
          tJs: tFrame + 45,
          tEvent: tFrame + 47,
          inferenceMs: 38,
        },
        i === 10
      );
    }
    const s = tr.summary();
    expect(s.samples).toBe(31);
    expect(s.totalAvgMs).toBe(47);
    expect(s.totalP95Ms).toBe(47);
    expect(s.inferenceAvgMs).toBe(38);
    expect(s.hopAvgMs).toBe(5);
    expect(s.coreAvgMs).toBe(2);
    expect(s.processedFps).toBeCloseTo(30.3, 1);
    expect(s.repEvents).toBe(1);
    expect(s.repP95Ms).toBe(47);
    // No sensor clock in these samples: no sensor latency (R09).
    expect(s.sensorP95Ms).toBeNull();
    tr.reset();
    expect(tr.summary().samples).toBe(0);
    expect(tr.summary().processedFps).toBeNull();
  });
});

describe('LatencyTracker: sensor → event (R09)', () => {
  it('reports the p95 of sensor timestamp → events, skipping unknown clocks', () => {
    const tr = new LatencyTracker();
    for (let i = 0; i < 20; i++) {
      tr.record({
        tFrame: i * 33,
        tDetected: i * 33 + 40,
        tJs: i * 33 + 45,
        tEvent: i * 33 + 47,
        inferenceMs: 38,
        sensorToEventMs: i === 19 ? 300 : i === 18 ? null : 90,
      });
    }
    expect(tr.summary().sensorP95Ms).toBe(300);
  });
});
