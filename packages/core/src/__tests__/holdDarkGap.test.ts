/**
 * A long dark gap after a stretch of poor sight must not be credited to a
 * plank when the person is seen again (review of PR #26). Only a gap that
 * ends before the hold would have broken may count (R23).
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';

const ROOT = path.resolve(__dirname, '../../../..');
const PLANK = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/plank.json'), 'utf8')
) as ExerciseDef;
const FRAMES = (
  JSON.parse(
    gunzipSync(
      readFileSync(
        path.join(
          ROOT,
          'fixtures/plank/plank-dvids-825280-a.mp-full.landmarks.json.gz'
        )
      )
    ).toString('utf8')
  ) as { frames: PoseFrame[] }
).frames;
const STEP = 1000 / 30;

/** 8 s seen, 12 s seen in one frame of four, `dark` empty frames, 1 s seen. */
function gained(dark: number): { before: number; after: number } {
  const engine = new ExerciseEngine(PLANK, { source: FRAMES[0]!.src });
  // A steady stretch of the clip, played on its own clock.
  const good = FRAMES.slice(Math.floor(FRAMES.length / 3));
  let i = 0;
  let t = 0;
  const seen = () => {
    const f = good[i++ % good.length]!;
    engine.process({ ...f, t });
    t += STEP;
  };
  const blind = () => {
    engine.process(null, t);
    t += STEP;
  };
  for (let k = 0; k < 240; k++) seen();
  for (let k = 0; k < 360; k++) (k % 4 === 0 ? seen : blind)();
  for (let k = 0; k < dark; k++) blind();
  const before = engine.snapshot().hold.heldMs;
  for (let k = 0; k < 30; k++) seen();
  return { before, after: engine.snapshot().hold.heldMs };
}

describe('a dark gap after poor sight (review of #26)', () => {
  for (const dark of [24, 30, 45]) {
    it(`${dark} empty frames are not credited when seen again`, () => {
      const { before, after } = gained(dark);
      // One second of frames seen gives at most about one second.
      expect(after - before).toBeLessThanOrEqual(1100);
    });
  }
});
