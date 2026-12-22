/** Published range and direction of the posture load (R20 MV-3a, 3d). */
import { describe, expect, it } from '@jest/globals';
import { handLoad, squatLoad } from '@gfe/core';
import { pushupPose, squatPose } from '../loads';

describe('posture load on built poses', () => {
  it('MV-3a: hands carry 60–74 % at the top, 66–80 % at the bottom', () => {
    const top = handLoad(pushupPose('top'))!;
    const bottom = handLoad(pushupPose('bottom'))!;
    expect(top).toBeGreaterThanOrEqual(0.6);
    expect(top).toBeLessThanOrEqual(0.74);
    expect(bottom).toBeGreaterThanOrEqual(0.66);
    expect(bottom).toBeLessThanOrEqual(0.8);
    expect(bottom).toBeGreaterThan(top);
  });

  it.each([false, true])(
    'MV-3d: leaning 20° → 50° loads the hips and frees the knees (balanced: %s)',
    (balanced) => {
      for (const knee of [60, 90, 120])
        for (let lean = 21; lean <= 50; lean++) {
          const a = squatLoad(squatPose(knee, lean - 1, balanced))!;
          const b = squatLoad(squatPose(knee, lean, balanced))!;
          expect(b.hip).toBeGreaterThan(a.hip);
          expect(b.knee).toBeLessThan(a.knee);
        }
    }
  );
});
