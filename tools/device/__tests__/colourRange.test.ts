import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  coeffs,
  frameIsFull,
  matrixOf,
  outShare,
  pixel,
  RangeRule,
  RULE_STEP,
  RULE_T_HI,
  RULE_T_LO,
  RULE_WINDOW,
  toRgbaWith,
  type Matrix,
} from '../colourRange';
import { BT601_FULL, BT709_LIMITED, toRgba, toRgbaApp } from '../frameStats';

const KT = readFileSync(
  path.join(
    __dirname,
    '../../../android/src/main/java/com/margelo/nitro/nitroposeexercises/YuvToArgb.kt'
  ),
  'utf8'
);

describe('coefficients', () => {
  it('match the Kotlin YuvCoeffs constants', () => {
    const names: Array<[string, boolean, Matrix]> = [
      ['BT601_LIMITED', false, 'bt601'],
      ['BT709_LIMITED', false, 'bt709'],
      ['BT2020_LIMITED', false, 'bt2020'],
      ['BT601_FULL', true, 'bt601'],
      ['BT709_FULL', true, 'bt709'],
      ['BT2020_FULL', true, 'bt2020'],
    ];
    for (const [name, full, m] of names) {
      const re = new RegExp(`val ${name} = YuvCoeffs\\(([-\\d, ]+),`);
      const got = KT.match(re)?.[1]
        ?.split(',')
        .map((x) => Number(x.trim()));
      const k = coeffs(full, m);
      expect(got).toEqual([k.y0, k.ys, k.rv, k.gu, k.gv, k.bu]);
    }
  });

  it('match the Kotlin rule constants', () => {
    const num = (n: string) =>
      Number(KT.match(new RegExp(`const val ${n} = ([\\d.]+)`))?.[1]);
    expect(num('STEP')).toBe(RULE_STEP);
    expect(num('WINDOW')).toBe(RULE_WINDOW);
    expect(num('T_LO')).toBe(RULE_T_LO);
    expect(num('T_HI')).toBe(RULE_T_HI);
    // ADR-0017 rule (c): T_hi = 2 L_max, T_lo = L_max (> 0: measured).
    expect(RULE_T_LO).toBeGreaterThan(0);
    expect(RULE_T_HI).toBeCloseTo(2 * RULE_T_LO, 10);
  });

  it('are the textbook BT.601 limited values', () => {
    expect(coeffs(false, 'bt601')).toEqual({
      y0: 16,
      ys: 1192,
      rv: 1634,
      gu: 401,
      gv: 832,
      bu: 2066,
    });
    expect(coeffs(true, 'bt601')).toEqual({
      y0: 0,
      ys: 1024,
      rv: 1436,
      gu: 352,
      gv: 731,
      bu: 1815,
    });
  });

  it('maps standards', () => {
    expect(matrixOf(1)).toBe('bt709');
    expect(matrixOf(2)).toBe('bt601');
    expect(matrixOf(4)).toBe('bt601');
    expect(matrixOf(6)).toBe('bt2020');
    expect(matrixOf(-1)).toBe('bt601');
  });
});

describe('pixel', () => {
  it('keeps the shadows of a full-range frame', () => {
    // Y = 8 is black under limited range but dark grey under full range.
    expect(pixel(8, 128, 128, coeffs(false, 'bt601'))).toEqual([0, 0, 0]);
    expect(pixel(8, 128, 128, coeffs(true, 'bt601'))).toEqual([8, 8, 8]);
    expect(pixel(235, 128, 128, coeffs(false, 'bt601'))).toEqual([
      255, 255, 255,
    ]);
    expect(pixel(16, 128, 128, coeffs(false, 'bt601'))).toEqual([0, 0, 0]);
  });

  it('is within 1 level of the floating-point formula on every input', () => {
    const k = { full: coeffs(true, 'bt601'), lim: coeffs(false, 'bt709') };
    let worst = 0;
    for (let y = 0; y < 256; y += 3)
      for (let u = 0; u < 256; u += 5)
        for (let v = 0; v < 256; v += 7) {
          const Y = new Uint8Array([y, y, y, y]);
          const a = toRgbaWith(
            Y,
            new Uint8Array([u]),
            new Uint8Array([v]),
            2,
            2,
            k.full
          );
          const b = toRgba(
            Y,
            new Uint8Array([u]),
            new Uint8Array([v]),
            2,
            2,
            BT601_FULL
          );
          const c = toRgbaWith(
            Y,
            new Uint8Array([u]),
            new Uint8Array([v]),
            2,
            2,
            k.lim
          );
          const d = toRgba(
            Y,
            new Uint8Array([u]),
            new Uint8Array([v]),
            2,
            2,
            BT709_LIMITED
          );
          for (let i = 0; i < 3; i++)
            worst = Math.max(
              worst,
              Math.abs(a[i]! - b[i]!),
              Math.abs(c[i]! - d[i]!)
            );
        }
    expect(worst).toBeLessThanOrEqual(1);
  });

  it('differs from the pre-R14 formula by rounding only on limited frames', () => {
    const Y = new Uint8Array([20, 120, 200, 235]);
    const a = toRgbaWith(
      Y,
      new Uint8Array([90]),
      new Uint8Array([170]),
      2,
      2,
      coeffs(false, 'bt601')
    );
    const b = toRgbaApp(Y, new Uint8Array([90]), new Uint8Array([170]), 2, 2);
    for (let i = 0; i < a.length; i++)
      expect(Math.abs(a[i]! - b[i]!)).toBeLessThanOrEqual(1);
  });
});

describe('rule (c)', () => {
  it('samples every RULE_STEP rows and columns', () => {
    const w = 8;
    const h = 8;
    const y = new Uint8Array(w * h).fill(100);
    y[0] = 5; // sampled
    y[1] = 5; // not sampled
    y[4 * w + 4] = 250; // sampled
    expect(outShare(y, w, h)).toBe(2 / 4);
  });

  it('switches with hysteresis on the window mean', () => {
    const r = new RangeRule(0.01, 0.02);
    expect(r.observe(0)).toBe(false);
    expect(r.observe(0.05)).toBe(true); // mean 0.025 ≥ 0.02
    expect(r.observe(0)).toBe(true); // mean 0.0167 > 0.01: stays full
    for (let i = 0; i < RULE_WINDOW; i++) r.observe(0);
    expect(r.full).toBe(false);
  });

  it('forgets frames older than the window', () => {
    const r = new RangeRule(0.01, 0.5);
    r.observe(1);
    expect(r.full).toBe(true);
    for (let i = 0; i < RULE_WINDOW - 1; i++) r.observe(0.02);
    // Window still holds the 1: mean ≈ 0.053 > T_lo.
    expect(r.full).toBe(true);
    r.observe(0.0);
    // The 1 has left the window: mean ≈ 0.019 > 0.01, still full.
    expect(r.full).toBe(true);
    for (let i = 0; i < RULE_WINDOW; i++) r.observe(0.005);
    expect(r.full).toBe(false);
  });

  it('stays limited without thresholds', () => {
    const r = new RangeRule(0, 0);
    expect(r.observe(1)).toBe(false);
  });

  it('uses the declared range first', () => {
    const r = new RangeRule(0.01, 0.02);
    expect(frameIsFull(1, r, () => 0)).toBe(true);
    expect(frameIsFull(2, r, () => 1)).toBe(false);
    expect(frameIsFull(-1, r, () => 1)).toBe(true);
  });
});
