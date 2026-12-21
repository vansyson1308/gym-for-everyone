import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { loadDev } from '../r16Study';
import { coreRuns, insertPause, positiveRuns } from '../r17Study';

const frame = (t: number, x: number): PoseFrame => ({
  t,
  src: 'mediapipe',
  width: 200,
  height: 100,
  mirrored: false,
  lm: Array.from({ length: 33 }, () => ({ x, y: 0.5, v: 0.9 })),
});

describe('r17Study pause insertion', () => {
  const frames = [0, 33, 66, 99, 132].map((t, i) => frame(t, 0.1 * i));

  it('repeats the frame at the cut and moves later frames', () => {
    const out = insertPause(frames, 70, 100);
    // Frames up to 66 ms, then copies of the 66 ms pose every 26.4 ms (the
    // clip's span over its frame count) until 166 ms.
    expect(out.map((f) => Math.round(f.t))).toEqual([
      0, 33, 66, 92, 119, 145, 199, 232,
    ]);
    expect(out.slice(2, 6).every((f) => f.lm[0]!.x === 0.2)).toBe(true);
    expect(out.at(-1)!.lm[0]!.x).toBeCloseTo(0.4, 9);
  });

  it('changes nothing for no pause or a cut before the first frame', () => {
    expect(insertPause(frames, 70, 0)).toEqual(frames);
    expect(insertPause(frames, -5, 500)).toEqual(frames);
  });
});

describe('r17Study runs', () => {
  it('has the 48 core runs and 71 positive runs of the dev split', () => {
    const dev = loadDev();
    expect(coreRuns(dev)).toHaveLength(48);
    expect(positiveRuns(dev)).toHaveLength(71);
  });
});
