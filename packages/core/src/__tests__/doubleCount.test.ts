import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import { lerp, renderSequence, repProfile, toLandmarks } from '../synth';
import { squatBody } from './helpers';

/**
 * Guards against double counting with the shipped squat definition (rep
 * counter v2 since R04, ADR-0004: knee signal, 45° minimum amplitude, 65%
 * return): landmark noise of 2-3 % of body height, swings around the old R03
 * phase thresholds and bounces at the bottom must not add reps.
 */
const ROOT = path.resolve(__dirname, '../../../..');
const squat = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/squat.json'), 'utf8')
) as ExerciseDef;

const ASPECT = 720 / 1280;
const bodyHeight = (() => {
  const lm = toLandmarks(squatBody(178, 5), { aspect: ASPECT });
  const ys = lm.filter((p) => p.v > 0).map((p) => p.y);
  return Math.max(...ys) - Math.min(...ys);
})();

function countReps(
  knee: (t: number) => number,
  durationMs: number,
  noiseOfBody: number,
  seed: number
): number {
  const frames = renderSequence(
    (t) => squatBody(knee(t), lerp(5, 35, (178 - knee(t)) / 93)),
    durationMs,
    { mirrorFarSide: 0.5 },
    { fps: 30, noise: noiseOfBody * bodyHeight, seed }
  );
  const engine = new ExerciseEngine(squat);
  let reps = 0;
  for (const f of frames) {
    for (const e of engine.process(f)) if (e.type === 'REP_DONE') reps += 1;
  }
  return reps;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('no double counting (shipped squat, noisy landmarks)', () => {
  it('uses the counter v2 squat signal', () => {
    expect(squat.counter?.signals.side?.[0]).toMatchObject({
      measure: 'knee',
      minAmplitude: 45,
    });
    expect(squat.tempo.minRepMs).toBe(400);
    expect(bodyHeight).toBeGreaterThan(0.3);
  });

  it.each([0.02, 0.03])(
    'counts exactly 5 clean squats with %s body-height noise',
    (noise) => {
      // 1.2 s reps (fast but normal), 0.5 s pause standing.
      const knee = (t: number) => lerp(178, 85, repProfile(t, 5, 1200, 500));
      for (const seed of SEEDS) {
        expect({ seed, reps: countReps(knee, 11000, noise, seed) }).toEqual({
          seed,
          reps: 5,
        });
      }
    }
  );

  it('ignores wobble around the standing threshold (155°)', () => {
    // Standing, knees flexing 148-162° at 3 Hz: never reaches "down".
    const knee = (t: number) =>
      155 + 7 * Math.sin((2 * Math.PI * 3 * t) / 1000);
    for (const seed of SEEDS) {
      expect(countReps(knee, 8000, 0.025, seed)).toBe(0);
    }
  });

  it('counts one rep when the bottom bounces across the 120° threshold', () => {
    // Down to 112°, then three bounces 112-128° (crossing 120°) before
    // standing up: still one rep each time.
    const rep = (t: number) => {
      const local = t % 3000;
      if (local < 600) return lerp(178, 112, local / 600);
      if (local < 1800) {
        return 120 - 8 * Math.cos((2 * Math.PI * 2.5 * (local - 600)) / 1000);
      }
      if (local < 2400) return lerp(112, 178, (local - 1800) / 600);
      return 178;
    };
    const knee = (t: number) => (t < 2000 ? 178 : rep(t - 2000));
    for (const seed of SEEDS) {
      expect(countReps(knee, 2000 + 4 * 3000 + 1500, 0.025, seed)).toBe(4);
    }
  });

  it('counts one rep when the bottom bounces by almost the minimum amplitude', () => {
    // Down to 85°, bounce up to 125° (40°, < 45° minimum) and down again.
    const rep = (t: number) => {
      const local = t % 3200;
      if (local < 700) return lerp(178, 85, local / 700);
      if (local < 1000) return lerp(85, 125, (local - 700) / 300);
      if (local < 1300) return lerp(125, 88, (local - 1000) / 300);
      if (local < 2000) return lerp(88, 178, (local - 1300) / 700);
      return 178;
    };
    const knee = (t: number) => (t < 1500 ? 178 : rep(t - 1500));
    for (const seed of SEEDS) {
      expect(countReps(knee, 1500 + 4 * 3200 + 1000, 0.02, seed)).toBe(4);
    }
  });

  it('does not count shallow pulses that never reach the bottom zone', () => {
    // 135-165° pulses every 0.8 s: like fidgeting or quarter squats.
    const knee = (t: number) => 150 + 15 * Math.cos((2 * Math.PI * t) / 800);
    for (const seed of SEEDS) {
      expect(countReps(knee, 8000, 0.025, seed)).toBe(0);
    }
  });
});
