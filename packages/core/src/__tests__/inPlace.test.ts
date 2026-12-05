/**
 * Exercises done in place (R06, ADR-0004 §8): walking is not a set
 * (TravelMonitor), a cycle that ends a step away is not a rep
 * (`counter.maxHipDrift`), and a cycle outside `counter.peakLimits` is a
 * different movement.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { checkExerciseDef } from '../checkExercise';
import { RepCounter } from '../counter';
import { ExerciseEngine } from '../engine';
import type { CounterSignal, ExerciseDef } from '../exercise';
import { LANDMARK_COUNT, LM, type Landmark } from '../pose';
import { POSTURE_V2, TravelMonitor } from '../posture';
import { lerp, renderSequence, repProfile } from '../synth';
import { squatBody } from './helpers';

const ROOT = path.resolve(__dirname, '../../../..');
const squat = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/squat.json'), 'utf8')
) as ExerciseDef;

/** Shoulders above hips, mid-hip at x (image width 1 = aspect 1), torso 0.25. */
function torsoAt(x: number): Landmark[] {
  const lm = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    v: 0,
  }));
  for (const i of [LM.LEFT_HIP, LM.RIGHT_HIP]) lm[i] = { x, y: 0.6, v: 1 };
  for (const i of [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER]) {
    lm[i] = { x, y: 0.35, v: 1 };
  }
  return lm;
}

/** Feeds hip x(t) for `ms` at 30 fps; returns the travelling flag per frame. */
function travel(x: (t: number) => number, ms: number, m = new TravelMonitor()) {
  const out: boolean[] = [];
  for (let t = 0; t <= ms; t += 1000 / 30)
    out.push(m.update(t, torsoAt(x(t)), 1));
  return out;
}

describe('TravelMonitor', () => {
  const torso = 0.25;

  it('does not take a forward lunge (1.5 torso lengths and back) for travel', () => {
    // The largest dev lunge excursion is 1.56 torso lengths (R06).
    const x = (t: number) =>
      0.2 + 1.5 * torso * Math.sin((Math.PI * (t % 2000)) / 2000);
    expect(travel(x, 20000).some(Boolean)).toBe(false);
  });

  it('flags walking across the image at 0.5 m/s', () => {
    // 0.5 m/s ≈ 1 torso length (≈ 0.5 m) per second.
    const flags = travel((t) => 0.05 + (torso * t) / 1000, 4000);
    expect(flags.at(-1)).toBe(true);
    // Not before the hips have moved more than travelMaxTorso.
    const first = flags.indexOf(true);
    expect((first / 30) * 1).toBeGreaterThanOrEqual(POSTURE_V2.travelMaxTorso);
  });

  it('stays on until the range falls below the hysteresis level', () => {
    const m = new TravelMonitor();
    // Walk 2.4 torso lengths in 2.4 s, then stand still.
    const x = (t: number) => 0.05 + (torso * Math.min(t, 2400)) / 1000;
    const flags = travel(x, 9000, m);
    const on = flags.indexOf(true);
    const off = flags.lastIndexOf(true);
    expect(on).toBeGreaterThan(0);
    // The 4 s window holds less than 1.7 torso lengths of the walk once
    // t > 4000 + (2.4 - 1.7) s = 4.7 s; without hysteresis (2.0) it would
    // stop at 4.4 s.
    const offMs = off * (1000 / 30);
    expect(offMs).toBeGreaterThan(4550);
    expect(offMs).toBeLessThan(4750);
    expect(flags.at(-1)).toBe(false);
  });

  it('starts afresh after reset', () => {
    const m = new TravelMonitor();
    travel((t) => 0.05 + (torso * t) / 1000, 4000, m);
    m.reset();
    expect(m.update(0, torsoAt(0.5), 1)).toBe(false);
  });
});

const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 20,
  rom: { start: 175, target: 90, minPct: 80 },
};

describe('RepCounter maxHipDrift', () => {
  /** Squats at 1.6 s each; the hips move by `drift(i)` torso lengths per rep. */
  function run(drift: (i: number) => number, max?: number) {
    const c = new RepCounter({ minRepMs: 400, maxHipDrift: max });
    c.setSignal(KNEE, 'side:0');
    let n = 0;
    let x = 0;
    for (let t = 0; t < 6 * 1600 + 1000; t += 1000 / 30) {
      const i = Math.floor(t / 1600);
      const u = (t % 1600) / 1600;
      // The cycle's own displacement happens while the knees bend.
      const at = x + drift(i) * Math.min(1, u * 2);
      if (u > 0.99) x += drift(i);
      c.setPosition({ x: at, torso: 1 });
      const knee = t >= 6 * 1600 ? 175 : 175 - 85 * Math.sin(Math.PI * u);
      n += c.update(t, knee).length;
    }
    return n;
  }

  it('counts squats done in place', () => {
    expect(run(() => 0.1, 0.5)).toBe(6);
  });

  it('drops cycles that end a step away (walking bends the knees)', () => {
    expect(run(() => 0.8, 0.5)).toBe(0);
  });

  it('ignores displacement when no limit is set', () => {
    expect(run(() => 0.8)).toBe(6);
  });
});

describe('counter.peakLimits', () => {
  const ASPECT = 720 / 1280;
  function count(def: ExerciseDef, lean: number) {
    // Five squats; the torso leans `lean` degrees from vertical at the bottom.
    const frames = renderSequence(
      (t) => {
        const p = repProfile(t, 5, 1600, 600);
        return squatBody(lerp(178, 85, p), lerp(5, lean, p));
      },
      12000,
      { mirrorFarSide: 0.5 },
      { fps: 30, noise: 0.002, seed: 3, aspect: ASPECT }
    );
    const e = new ExerciseEngine(def);
    for (const f of frames) e.process(f);
    return e.summary().reps.total;
  }

  it('keeps squats with a forward lean (dev maximum 66°)', () => {
    expect(squat.counter?.peakLimits).toEqual([
      { angle: 'torsoTilt', max: 75 },
    ]);
    expect(count(squat, 45)).toBe(5);
  });

  it('drops cycles where the torso goes past the limit', () => {
    const strict: ExerciseDef = {
      ...squat,
      counter: {
        ...squat.counter!,
        peakLimits: [{ angle: 'torsoTilt', max: 30 }],
      },
    };
    expect(count(strict, 45)).toBe(0);
  });

  it('is checked by checkExerciseDef', () => {
    const bad: ExerciseDef = {
      ...squat,
      counter: {
        ...squat.counter!,
        peakLimits: [{ angle: 'nope', max: 1 }, { angle: 'knee' }],
      },
    };
    const errors = checkExerciseDef(bad).join('\n');
    expect(errors).toMatch(/counter\.peakLimits\[0\]/);
    expect(errors).toMatch(/counter\.peakLimits\[1\]: needs min or max/);
    expect(checkExerciseDef(squat)).toEqual([]);
  });
});
