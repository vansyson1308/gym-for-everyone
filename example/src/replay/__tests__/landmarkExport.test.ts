import { describe, expect, it } from '@jest/globals';
import { DETAILED_FACE_LANDMARKS } from '@gfe/core';
import { toFixtureLandmarks } from '../landmarkExport';

const pose = (n: number) => ({
  landmarks: Array.from({ length: n }, (_, i) => ({
    x: 0.123456 + i / 100,
    y: 0.5,
    z: -0.0000449,
    v: i === 20 ? 1.7 : 0.98765,
  })),
  width: 720,
  height: 1280,
  mirrored: false,
  inferenceMs: 10,
});

describe('landmark export', () => {
  it('zeroes detailed face points and rounds to 4 decimals', () => {
    const lm = toFixtureLandmarks(pose(33));
    expect(lm).toHaveLength(33);
    for (const i of DETAILED_FACE_LANDMARKS) {
      expect(lm[i]).toEqual({ x: 0, y: 0, v: 0 });
    }
    expect(lm[0]).toEqual({ x: 0.1235, y: 0.5, z: -0, v: 0.9877 });
    expect(lm[20]!.v).toBe(1);
  });

  it('pads missing and non-finite landmarks as unseen', () => {
    const p = pose(12);
    p.landmarks[11]!.x = Number.NaN;
    const lm = toFixtureLandmarks(p);
    expect(lm).toHaveLength(33);
    expect(lm[11]).toEqual({ x: 0, y: 0, v: 0 });
    expect(lm[30]).toEqual({ x: 0, y: 0, v: 0 });
    expect(toFixtureLandmarks(undefined).every((l) => l.v === 0)).toBe(true);
  });
});
