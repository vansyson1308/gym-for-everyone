import { describe, expect, it } from '@jest/globals';
import type { CycleTrace } from '@gfe/core';
import { bound, feature, lostRuns, type CycleRow } from '../chairBends';

const trace = (hipDrop: number, shoulderDrop: number, legUnit: number) =>
  ({ hipDrop, shoulderDrop, legUnit }) as CycleTrace;

const row = (over: Partial<CycleRow>): CycleRow => ({
  detector: 'mp-full',
  subject: 's',
  clipId: 'c',
  view: 'front',
  kind: 'positive',
  onSetup: true,
  sigma: 0,
  seed: 0,
  counted: true,
  held: false,
  label: 3,
  pred: 3,
  hipShoulder: 0.6,
  hipLeg: 0.5,
  ...over,
});

describe('chair-bends candidates (R11 part B)', () => {
  it('computes the hip/shoulder and hip/leg drop ratios', () => {
    expect(feature(trace(0.1, 0.2, 0.5), 'hipShoulder')).toBeCloseTo(0.5);
    expect(feature(trace(0.1, 0.2, 0.5), 'hipLeg')).toBeCloseTo(0.2);
    expect(feature(trace(0.1, 0, 0.5), 'hipShoulder')).toBeNaN();
    expect(feature(trace(0.1, 0.2, Number.NaN), 'hipLeg')).toBeNaN();
  });

  it('bounds at 0.7 × p1 of counted positive reps, rounded down', () => {
    const rows = [
      ...Array.from({ length: 101 }, (_, i) =>
        row({ hipLeg: 0.4 + i * 0.001 })
      ),
      row({ hipLeg: 0.01, kind: 'negative' }),
      row({ hipLeg: 0.01, counted: false }),
    ];
    // 0.7 × 0.401 = 0.2807 → 0.25.
    expect(bound(rows, 'hipLeg')).toBeCloseTo(0.25, 9);
    expect(bound([row({ counted: false })], 'hipLeg')).toBeNull();
  });

  it('loses only exact positive runs with a rep under the bound', () => {
    const rows = [
      row({ clipId: 'a', hipLeg: 0.1 }),
      row({ clipId: 'b', hipLeg: 0.1, pred: 2 }),
      row({ clipId: 'c', hipLeg: 0.3 }),
      row({ clipId: 'n', hipLeg: 0.01, kind: 'negative' }),
    ];
    expect(lostRuns(rows, 'hipLeg', 0.2)).toEqual(['mp-full|a|0|0']);
  });
});
