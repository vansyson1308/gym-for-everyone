import { describe, expect, it } from '@jest/globals';
import { zigzag } from '../diagnose';

describe('zigzag (diagnosis turning points)', () => {
  it('keeps turns of at least `min` and ignores smaller wiggles', () => {
    const v = [170, 168, 120, 90, 95, 92, 140, 172, 169, 171, 100, 165];
    const xs = v.map((x, i) => ({ t: i * 100, v: x }));
    expect(zigzag(xs, 30).map((e) => [e.kind, e.v])).toEqual([
      ['top', 170],
      ['bottom', 90],
      ['top', 172],
      ['bottom', 100],
    ]);
  });

  it('skips missing values', () => {
    const xs = [10, Number.NaN, 0, 10].map((v, i) => ({ t: i, v }));
    expect(zigzag(xs, 5).map((e) => e.v)).toEqual([10, 0]);
  });
});
