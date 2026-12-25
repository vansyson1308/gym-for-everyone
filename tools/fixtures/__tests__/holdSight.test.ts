import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { HOLD_MIN_SIGHT, type ExerciseDef } from '@gfe/core';
import { APP_DETECTOR } from '../evalLib';
import { rows, sight } from '../holdSight';

const plank = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../../content/exercises/plank.json'),
    'utf8'
  )
) as ExerciseDef;

describe('how well a hold is seen (R24)', () => {
  it('finds the worst window and the longest gap', () => {
    const frames = Array.from({ length: 101 }, (_, i) => ({
      t: 100 * i,
      ok: i < 50 || i >= 65,
    }));
    const s = sight(frames);
    expect(s.whole).toBeCloseTo(86 / 101);
    expect(s.gapMs).toBe(1400);
    // 31 frames of 3 s, all 15 lost ones among them.
    expect(s.worst).toBeCloseTo(16 / 31);
  });

  it('no real clip of the dev set comes under the floor of the clock', () => {
    const real = rows(plank, APP_DETECTOR);
    expect(real.length).toBeGreaterThanOrEqual(28);
    for (const x of real) expect(x.worst ?? 1).toBeGreaterThan(HOLD_MIN_SIGHT);
  });
});
