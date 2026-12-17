import { describe, expect, it } from '@jest/globals';
import { levelAt, lumaOf, planeStats, rgbaStats } from '../lib/frameStats';

describe('frame statistics (R13 part E b)', () => {
  it('luma is BT.601 in 8-bit fixed point, 0–255', () => {
    expect(lumaOf(0, 0, 0)).toBe(0);
    expect(lumaOf(255, 255, 255)).toBe(255);
    expect(lumaOf(255, 0, 0)).toBe(77);
    expect(lumaOf(0, 255, 0)).toBe(149);
    expect(lumaOf(0, 0, 255)).toBe(29);
    expect(lumaOf(100, 100, 100)).toBe(100);
  });

  it('levelAt finds the quantile level of a histogram', () => {
    const h = new Array<number>(256).fill(0);
    h[10] = 5;
    h[200] = 5;
    expect(levelAt(h, 10, 0.05)).toBe(10);
    expect(levelAt(h, 10, 0.5)).toBe(10);
    expect(levelAt(h, 10, 0.95)).toBe(200);
  });

  it('rgbaStats sums, bins and counts black pixels; alpha is ignored', () => {
    // 4 pixels: black, white, pure red, gray 20 (alpha varies).
    const data = [
      0, 0, 0, 255, 255, 255, 255, 0, 255, 0, 0, 17, 20, 20, 20, 255,
    ];
    const s = rgbaStats(data);
    expect(s.n).toBe(4);
    expect(s.sum).toEqual([0 + 255 + 77 + 20, 530, 275, 275]);
    expect(s.black).toBe(1);
    expect(s.hist.reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.hist[0]).toBe(1); // 0
    expect(s.hist[1]).toBe(1); // 20
    expect(s.hist[4]).toBe(1); // 77
    expect(s.hist[15]).toBe(1); // 255
    expect(s.pct).toEqual([0, 20, 255]);
  });

  it('planeStats reads a strided region and counts samples under 16', () => {
    // 3×2 region in rows of stride 4 (the 4th byte of each row is padding).
    const plane = [0, 15, 16, 99, 235, 255, 128, 99];
    const s = planeStats(plane, 3, 2, 4);
    expect(s.n).toBe(6);
    expect(s.sum).toBe(0 + 15 + 16 + 235 + 255 + 128);
    expect(s.u16).toBe(2);
    expect(s.hist[0]).toBe(2);
    expect(s.pct).toEqual([0, 16, 255]);
  });
});
