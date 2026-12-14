import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import type { Landmark, PoseFrame } from '@gfe/core';
import {
  clipNoise,
  degradeReport,
  findDegraded,
  isSwap,
  quantileOf,
} from '../degrade';

/** A standing body: left joints at x 0.45, right at 0.55. */
function frame(t: number, dx = 0, swap = false): PoseFrame {
  const lm: Landmark[] = Array.from({ length: 33 }, (_, i) => {
    const left = i % 2 === 1;
    const side = (swap ? !left : left) ? 0.45 : 0.55;
    return { x: side + dx, y: 0.1 + i * 0.02, z: 0, v: 0.99 };
  });
  return { t, lm } as PoseFrame;
}

describe('degraded video noise (R11 part D)', () => {
  it('measures the spread of degraded − clean, not a fixed offset', () => {
    const clean = Array.from({ length: 50 }, (_, i) => frame(i * 33));
    const offset = clean.map((f) => frame(f.t, 0.01));
    expect(clipNoise(offset, clean).all).toBeCloseTo(0, 9);
    const jitter = clean.map((f, i) => frame(f.t, i % 2 ? 0.004 : -0.004));
    const n = clipNoise(jitter, clean);
    // ±0.004 on x, 0 on y: per joint variance (0.004² · 50/49, 0).
    expect(n.all).toBeCloseTo(Math.sqrt((0.004 ** 2 * 50) / 49 / 2), 6);
    expect(n.groups.knees).toBeCloseTo(n.all, 9);
    expect(n.frames).toBe(50);
    expect(n.lost).toBe(0);
  });

  it('counts frames where the person is lost and left/right swaps', () => {
    const clean = Array.from({ length: 10 }, (_, i) => frame(i * 33));
    const deg = clean
      .map((f, i) => (i === 3 ? { ...f, lm: [] } : f))
      .map((f, i) => (i === 6 ? frame(f.t, 0, true) : f));
    deg.push({ ...frame(9999), lm: [] });
    // The replay records a frame without a person as landmarks at v = 0.
    const blank = deg[8]!;
    deg[8] = { ...blank, lm: blank.lm.map((l) => ({ ...l, v: 0 })) };
    const n = clipNoise(deg, clean);
    expect(n.lost).toBe(2);
    expect(n.swaps).toBe(1);
    expect(n.unmatched).toBe(0);
    expect(isSwap(frame(0, 0, true), frame(0))).toBe(true);
    expect(isSwap(frame(0), frame(0))).toBe(false);
  });

  it('pairs frames whose timestamps differ by a millisecond', () => {
    const clean = Array.from({ length: 30 }, (_, i) => frame(i * 33));
    // A second encode: some frames land 1 ms later, one frame is missing.
    const deg = clean
      .filter((_, i) => i !== 7)
      .map((f, i) =>
        frame(f.t + (i % 3 === 0 ? 1 : 0), i % 2 ? 0.003 : -0.003)
      );
    const n = clipNoise(deg, clean);
    expect(n.frames).toBe(30);
    expect(n.unmatched).toBe(1);
    expect(n.lost).toBe(0);
    expect(n.all).toBeGreaterThan(0.001);
    // Nothing within MATCH_TOL_MS: every frame is unmatched, none lost.
    const far = clipNoise(
      clean.map((f) => frame(f.t + 16)),
      clean
    );
    expect(far.unmatched).toBe(30);
    expect(far.lost).toBe(0);
    expect(far.all).toBeNaN();
  });

  it('takes quantiles of the finite values', () => {
    expect(quantileOf([3, Number.NaN, 1, 2], 0.5)).toBe(2);
    expect(quantileOf([], 0.5)).toBeNaN();
  });

  it('finds degraded fixtures by profile and reports an empty folder', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-deg-'));
    try {
      mkdirSync(path.join(dir, 'squat'));
      writeFileSync(
        path.join(dir, 'squat', 'a.mp-full-deg-dark.landmarks.json'),
        '{}'
      );
      writeFileSync(path.join(dir, 'squat', 'a.mp-full.landmarks.json'), '{}');
      const f = findDegraded(dir);
      expect([...f.keys()]).toEqual(['dark']);
      expect([...f.get('dark')!.keys()]).toEqual(['a']);
      expect(degradeReport(path.join(dir, 'none'))).toContain(
        'Không tìm thấy landmark xuống cấp'
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
