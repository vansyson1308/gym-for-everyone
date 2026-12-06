import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { RepRecord } from '../metrics';
import { lerp, renderSequence, repProfile, toLandmarks } from '../synth';
import { squatBody } from './helpers';

/**
 * Guards against double counting with the shipped squat definition (rep
 * counter v2, ADR-0004: knee signal, 65% return; since R06 the minimum
 * amplitude is 3 × the detector noise floor measured on the dev set, 20°,
 * `yarn noise:fixtures`). Landmark noise of 0.7 % of body height gives the
 * same knee noise floor in this synthetic figure as the real dev clips
 * (6.5°, p99 1 s peak-to-peak); the tests run at 1× and 2× that noise.
 * Swings around the old R03 phase thresholds and bounces at the bottom must
 * not add reps.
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

/** Body-height noise with the dev set's knee noise floor (see above). */
const REAL_NOISE = 0.007;

function reps(
  knee: (t: number) => number,
  durationMs: number,
  noiseOfBody: number,
  seed: number
): RepRecord[] {
  const frames = renderSequence(
    (t) => squatBody(knee(t), lerp(5, 35, (178 - knee(t)) / 93)),
    durationMs,
    { mirrorFarSide: 0.5 },
    { fps: 30, noise: noiseOfBody * bodyHeight, seed }
  );
  const engine = new ExerciseEngine(squat);
  const out: RepRecord[] = [];
  for (const f of frames) {
    for (const e of engine.process(f))
      if (e.type === 'REP_DONE') out.push(e.rep);
  }
  return out;
}

const countReps = (
  knee: (t: number) => number,
  durationMs: number,
  noiseOfBody: number,
  seed: number
) => reps(knee, durationMs, noiseOfBody, seed).length;

const NOISES = [REAL_NOISE, 2 * REAL_NOISE];

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('no double counting (shipped squat, noisy landmarks)', () => {
  it('uses the counter v2 squat signal', () => {
    expect(squat.counter?.signals.side?.[0]).toMatchObject({
      measure: 'knee',
      minAmplitude: 32,
    });
    expect(squat.tempo.minRepMs).toBe(400);
    expect(bodyHeight).toBeGreaterThan(0.3);
  });

  it.each(NOISES)(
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

  it.each(NOISES)(
    'ignores wobble around the standing threshold (155°), noise %s',
    (noise) => {
      // Standing, knees flexing 148-162° at 3 Hz: 14°, below the minimum.
      const knee = (t: number) =>
        155 + 7 * Math.sin((2 * Math.PI * 3 * t) / 1000);
      for (const seed of SEEDS) {
        expect(countReps(knee, 8000, noise, seed)).toBe(0);
      }
    }
  );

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
    for (const noise of NOISES) {
      for (const seed of SEEDS) {
        expect(countReps(knee, 2000 + 4 * 3000 + 1500, noise, seed)).toBe(4);
      }
    }
  });

  it('counts one rep when the bottom bounces by almost the minimum amplitude', () => {
    // Down to 85°, bounce up by 80 % of the minimum amplitude and down again.
    const top = 85 + 0.8 * squat.counter!.signals.side![0]!.minAmplitude;
    const rep = (t: number) => {
      const local = t % 3200;
      if (local < 700) return lerp(178, 85, local / 700);
      if (local < 1000) return lerp(85, top, (local - 700) / 300);
      if (local < 1300) return lerp(top, 88, (local - 1000) / 300);
      if (local < 2000) return lerp(88, 178, (local - 1300) / 700);
      return 178;
    };
    const knee = (t: number) => (t < 1500 ? 178 : rep(t - 1500));
    for (const seed of SEEDS) {
      expect(countReps(knee, 1500 + 4 * 3200 + 1000, REAL_NOISE, seed)).toBe(4);
    }
  });

  it('counts quarter squats as partial reps, never valid (R06)', () => {
    // Pulses every 0.8 s of 1.5 × the noise threshold (33° with the R07
    // mp-full value 22°, about 133-167°): above the threshold after
    // smoothing, far from the 90° target. Quality comes from ROM only (QC-R04).
    const half = (1.5 * squat.counter!.signals.side![0]!.minAmplitude) / 2;
    const knee = (t: number) => 150 + half * Math.cos((2 * Math.PI * t) / 800);
    for (const seed of SEEDS) {
      const r = reps(knee, 8000, REAL_NOISE, seed);
      expect(r.length).toBeGreaterThanOrEqual(8);
      expect(r.filter((x) => x.outcome === 'valid')).toEqual([]);
    }
  });
});
