import { describe, expect, it } from '@jest/globals';
import {
  distance,
  jointAngle,
  lineDeviation,
  midpoint,
  tiltAngle,
} from '../geometry';
import { isKnownJointRef, jointIndex, resolvePoint } from '../joints';
import { LANDMARK_COUNT, LM, type Landmark } from '../pose';

const blank = (): Landmark[] =>
  Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, v: 0 }));

describe('geometry', () => {
  it('measures joint angles in degrees', () => {
    expect(
      jointAngle({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 })
    ).toBeCloseTo(90);
    expect(
      jointAngle({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })
    ).toBeCloseTo(180);
    expect(
      jointAngle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })
    ).toBeNaN();
  });

  it('measures tilt against vertical and horizontal', () => {
    expect(tiltAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, 'vertical')).toBeCloseTo(
      0
    );
    expect(tiltAngle({ x: 0, y: 0 }, { x: 1, y: -1 }, 'vertical')).toBeCloseTo(
      45
    );
    expect(tiltAngle({ x: 0, y: 0 }, { x: 2, y: 0 }, 'horizontal')).toBeCloseTo(
      0
    );
    expect(tiltAngle({ x: 1, y: 1 }, { x: 1, y: 1 }, 'vertical')).toBeNaN();
  });

  it('signs line deviation by below/above regardless of direction', () => {
    const sag = lineDeviation({ x: 0, y: 0 }, { x: 1, y: 0.2 }, { x: 2, y: 0 });
    expect(sag.signed).toBe(1);
    expect(sag.deg).toBeGreaterThan(10);
    const flipped = lineDeviation(
      { x: 2, y: 0 },
      { x: 1, y: 0.2 },
      { x: 0, y: 0 }
    );
    expect(flipped.signed).toBe(1);
    const pike = lineDeviation(
      { x: 0, y: 0 },
      { x: 1, y: -0.2 },
      { x: 2, y: 0 }
    );
    expect(pike.signed).toBe(-1);
    const straight = lineDeviation(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 }
    );
    expect(straight.signed).toBe(0);
    expect(straight.deg).toBeCloseTo(0);
  });

  it('computes distance and midpoint', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(midpoint({ x: 0, y: 0 }, { x: 2, y: 4 })).toEqual({ x: 1, y: 2 });
  });
});

describe('joint refs', () => {
  it('knows full, sideless and midpoint names', () => {
    expect(isKnownJointRef('left_knee')).toBe(true);
    expect(isKnownJointRef('knee')).toBe(true);
    expect(isKnownJointRef('mid_hip')).toBe(true);
    expect(isKnownJointRef('nose')).toBe(true);
    expect(isKnownJointRef('mid_nose')).toBe(false);
    expect(isKnownJointRef('elbo')).toBe(false);
    expect(jointIndex('knee', 'right')).toBe(LM.RIGHT_KNEE);
    expect(jointIndex('mid_knee', 'right')).toBeUndefined();
  });

  it('resolves points with aspect correction and midpoints', () => {
    const lm = blank();
    lm[LM.LEFT_HIP] = { x: 0.6, y: 0.5, v: 0.9 };
    lm[LM.RIGHT_HIP] = { x: 0.4, y: 0.5, v: 0.7 };
    expect(resolvePoint(lm, 'hip', 'left', 0.5)).toEqual({
      x: 0.3,
      y: 0.5,
      v: 0.9,
    });
    const mid = resolvePoint(lm, 'mid_hip', 'left', 1);
    expect(mid?.x).toBeCloseTo(0.5);
    expect(mid?.v).toBe(0.7);
    expect(resolvePoint(lm, 'bogus', 'left')).toBeNull();
    expect(resolvePoint([], 'hip', 'left')).toBeNull();
  });
});
