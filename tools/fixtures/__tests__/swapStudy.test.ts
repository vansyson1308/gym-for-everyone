import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { continuity, pairSwapped, PAIRS } from '../swapStudy';

/** A side-on body: left joints at x 0.4, right at x 0.6, all visible. */
function body(t: number, mirrored = false, only?: number): PoseFrame {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0.9 }));
  PAIRS.forEach(([l, r], k) => {
    const flip = mirrored && (only === undefined || only === k);
    lm[l] = { x: flip ? 0.6 : 0.4, y: 0.2 + 0.1 * k, v: 0.9 };
    lm[r] = { x: flip ? 0.4 : 0.6, y: 0.2 + 0.1 * k, v: 0.9 };
  });
  return { t, lm } as PoseFrame;
}

describe('swap study (R13 part E c)', () => {
  it('pairSwapped compares each pair with the reference frame', () => {
    const ref = body(0);
    expect(pairSwapped(body(0), ref, 0)).toBe(false);
    expect(pairSwapped(body(0, true), ref, 3)).toBe(true);
    expect(pairSwapped(body(0, true, 3), ref, 0)).toBe(false);
    expect(pairSwapped(body(0, true, 3), ref, 3)).toBe(true);
  });

  it('a pair too close in the reference is not assessed', () => {
    const ref = body(0);
    ref.lm[12] = { ...ref.lm[11]! };
    expect(pairSwapped(body(0), ref, 0)).toBeNull();
  });

  it('continuity exchanges a sudden mirror and keeps a steady body', () => {
    const frames = [body(0), body(33), body(66, true), body(99, true)];
    const per = continuity(frames, false);
    expect(per[1]!.size).toBe(0);
    expect(per[2]!.size).toBe(PAIRS.length);
    // Frame 3 continues the corrected frame 2: exchanged again.
    expect(per[3]!.size).toBe(PAIRS.length);
    const whole = continuity(frames, true, 0.05);
    expect(whole[2]!.size).toBe(PAIRS.length);
    // A margin larger than the gain keeps the labels.
    expect(continuity(frames, true, 10)[2]!.size).toBe(0);
  });
});
