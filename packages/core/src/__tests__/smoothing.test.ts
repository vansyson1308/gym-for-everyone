import { describe, expect, it } from '@jest/globals';
import { LandmarkSmoother, OneEuroFilter } from '../smoothing';
import { LANDMARK_COUNT, type Landmark } from '../pose';
import { seededNormal } from '../synth';

function std(xs: number[]): number {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

describe('OneEuroFilter', () => {
  it('reduces jitter on a still signal', () => {
    const f = new OneEuroFilter();
    const rand = seededNormal(3);
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 0.5 + 0.01 * rand();
      raw.push(v);
      out.push(f.filter(v, i * 33));
    }
    expect(std(out.slice(30))).toBeLessThan(std(raw.slice(30)) * 0.6);
  });

  it('follows a step change within a few hundred ms', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) f.filter(0, i * 33);
    let v = 0;
    for (let i = 30; i < 40; i++) v = f.filter(1, i * 33);
    expect(v).toBeGreaterThan(0.9);
  });

  it('restarts on reset or non-increasing time', () => {
    const f = new OneEuroFilter();
    f.filter(0, 0);
    f.filter(0, 33);
    expect(f.filter(5, 33)).toBe(5);
    f.reset();
    expect(f.filter(-2, 100)).toBe(-2);
  });
});

describe('LandmarkSmoother', () => {
  const frame = (x: number, v = 0.9): Landmark[] =>
    Array.from({ length: LANDMARK_COUNT }, () => ({ x, y: x, v }));

  it('smooths visible joints and passes invisible ones through', () => {
    const s = new LandmarkSmoother();
    s.smooth(frame(0.5), 0);
    const next = s.smooth(frame(0.6), 33);
    expect(next[11]!.x).toBeGreaterThan(0.5);
    expect(next[11]!.x).toBeLessThan(0.6);
    const hidden = s.smooth(frame(0.9, 0.01), 66);
    expect(hidden[11]!.x).toBe(0.9);
  });

  it('resets after a long gap', () => {
    const s = new LandmarkSmoother({ maxGapMs: 200 });
    s.smooth(frame(0.1), 0);
    expect(s.smooth(frame(0.8), 1000)[0]!.x).toBe(0.8);
  });
});
