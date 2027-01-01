import { describe, expect, it } from '@jest/globals';
import type { EngineEvent, EngineSnapshot } from '../../engine';
import type { ExerciseDef } from '../../exercise';
import {
  MAX_SLEW_PER_S,
  muscleDrive,
  MuscleTracker,
  muscleWeights,
  progressRanges,
  romProgress,
  UNCONFIRMED_FACTOR,
  YIELD_FACTOR,
} from '../activation';
import type { ExerciseMuscles } from '../evidence';
import { setMuscleShares } from '../work';

const muscles: ExerciseMuscles = {
  why: { vi: 'v', en: 'e' },
  muscles: [
    { group: 'chest', role: 'main', grade: 'A', level: 4 },
    { group: 'triceps', role: 'support', grade: 'A', level: 2 },
    { group: 'neck', role: 'support', grade: 'C' },
    { group: 'calves', role: 'idle', grade: 'B', level: 1 },
  ],
};
const def = {
  id: 'x',
  mode: 'rep',
  angles: [],
  phases: [
    { id: 'up', when: [{ angle: 'elbow', min: 150 }] },
    { id: 'down', when: [{ angle: 'elbow', max: 130 }] },
  ],
  repSequence: ['up', 'down', 'up'],
  rom: { angle: 'elbow', start: 170, target: 90, minPct: 75 },
  counter: {
    signals: {
      side: [
        {
          measure: 'lift',
          direction: 'decrease',
          scale: 'rest',
          minAmplitude: 0.1,
          rom: { start: 1, target: 0.5, minPct: 75 },
        },
      ],
    },
  },
  postureGate: { family: 'any', minVisibility: 0.5 },
} as unknown as ExerciseDef;

const snap = (
  t: number,
  angles: Record<string, number>,
  more: Partial<EngineSnapshot> = {}
): EngineSnapshot => ({
  t,
  pose: 'ok',
  posture: 'ok',
  phase: null,
  view: null,
  viewMismatch: null,
  bodyMoved: false,
  angles,
  reps: { total: 1, valid: 1, partial: 0 },
  lastRep: null,
  hold: { holding: false, heldMs: 0, breaks: 0 },
  activeFaults: [],
  armed: true,
  ...more,
});

/** Runs `sec` seconds at 30 fps with the elbow angle given by time. */
function run(
  tracker: MuscleTracker,
  sec: number,
  elbow: (s: number) => number,
  more: Partial<EngineSnapshot> = {},
  from = 0
): number[] {
  const out: number[] = [];
  for (let i = 0; i < sec * 30; i++) {
    const t = from + (i * 1000) / 30;
    out.push(tracker.update(snap(t, { elbow: elbow(i / 30) }, more)));
  }
  return out;
}
/** 3 s per rep, from 170° to 85° and back. */
const reps = (s: number) => 170 - 42.5 * (1 - Math.cos((2 * Math.PI * s) / 3));

describe('muscleWeights', () => {
  it('is relative to the top level, and leaves idle muscles out', () => {
    expect(muscleWeights(muscles).map((w) => [w.group, w.share])).toEqual([
      ['chest', 1],
      ['triceps', 0.5],
      ['neck', 0.25],
    ]);
  });
});

describe('progressRanges', () => {
  it('reads the counting signal of the view first, then rom', () => {
    expect(progressRanges(def).map((r) => r.angle)).toEqual(['elbow']);
    expect(progressRanges(def, 'side')).toEqual([
      { angle: 'lift', start: 1, target: 0.5, ofRest: true },
      { angle: 'elbow', start: 170, target: 90 },
    ]);
  });

  it('falls back to the phase limits, and is empty for holds', () => {
    const d = { ...def, rom: undefined } as unknown as ExerciseDef;
    expect(progressRanges(d)).toEqual([
      { angle: 'elbow', start: 170, target: 110 },
    ]);
    expect(progressRanges({ ...def, mode: 'hold' })).toEqual([]);
  });

  it('gives 0 at the start and 1 at the target, both ways', () => {
    const down = { angle: 'a', start: 170, target: 90 };
    const up = { angle: 'a', start: 10, target: 90 };
    expect([170, 130, 90].map((v) => romProgress(down, v))).toEqual([
      0, 0.5, 1,
    ]);
    expect([20, 50, 90].map((v) => romProgress(up, v))).toEqual([
      0.125, 0.5, 1,
    ]);
  });
});

describe('muscleDrive (the model)', () => {
  const at = (progress: number, direction = 0, descends = true) =>
    muscleDrive({ mode: 'rep', progress, direction, descends });

  it('grows with depth, is 0 at rest and never passes 1', () => {
    const xs = [-1, 0, 0.15, 0.3, 0.6, 1, 1.4, 9].map((p) => at(p));
    expect(xs.slice(0, 3)).toEqual([0, 0, 0]);
    for (let i = 3; i < xs.length; i++)
      expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
    expect(xs[xs.length - 1]!).toBeLessThanOrEqual(1);
  });

  it('is lower while yielding to gravity, in either kind of exercise', () => {
    // Squat: going down yields. Sit-up: coming back down yields.
    expect(at(1, 1) / at(1, -1)).toBeCloseTo(YIELD_FACTOR);
    expect(at(1, -1, false) / at(1, 1, false)).toBeCloseTo(YIELD_FACTOR);
  });

  it('is all or nothing for a hold', () => {
    expect(muscleDrive({ mode: 'hold', holding: true })).toBe(1);
    expect(muscleDrive({ mode: 'hold', holding: false })).toBe(0);
  });
});

describe('MuscleTracker', () => {
  it('peaks near the bottom, rests at the top, never jumps, and repeats', () => {
    const t = new MuscleTracker(def, muscles);
    const xs = run(t, 6, reps);
    const second = xs.slice(90);
    const peak = second.indexOf(Math.max(...second)) / 30;
    expect(peak).toBeGreaterThanOrEqual(1.4);
    expect(peak).toBeLessThanOrEqual(2);
    expect(Math.max(...second)).toBeGreaterThan(0.85);
    expect(second[0]!).toBeLessThan(0.1);
    for (let i = 1; i < xs.length; i++)
      expect(Math.abs(xs[i]! - xs[i - 1]!)).toBeLessThanOrEqual(
        MAX_SLEW_PER_S / 30 + 1e-9
      );
    expect(run(new MuscleTracker(def, muscles), 6, reps)).toEqual(xs);
  });

  it('gives each group its share of the drive', () => {
    const t = new MuscleTracker(def, muscles);
    run(t, 1.5, reps);
    expect(t.values()).toEqual({
      chest: t.drive,
      triceps: t.drive * 0.5,
      neck: t.drive * 0.25,
    });
  });

  it('stays faint until the counter has seen a rep, then changes at rest', () => {
    const none = { reps: { total: 0, valid: 0, partial: 0 } };
    const t = new MuscleTracker(def, muscles);
    const first = run(t, 3, reps, none);
    expect(Math.max(...first)).toBeLessThanOrEqual(UNCONFIRMED_FACTOR);
    const pending = { type: 'REP_PENDING' } as unknown as EngineEvent;
    t.update(snap(3000, { elbow: 170 }, none), { events: [pending] });
    expect(Math.max(...run(t, 3, reps, none, 3033))).toBeGreaterThan(0.8);
    const dropped = { type: 'REP_CANCELLED' } as unknown as EngineEvent;
    t.update(snap(6033, { elbow: 170 }, none), { events: [dropped] });
    expect(Math.max(...run(t, 3, reps, none, 6066))).toBeLessThanOrEqual(
      UNCONFIRMED_FACTOR
    );
  });

  it('does nothing when not armed, unseen, or filmed from the wrong side', () => {
    const off: Array<Partial<EngineSnapshot>> = [
      { armed: false },
      { pose: 'lost' },
      { posture: 'lost' },
      { viewMismatch: 'front' },
    ];
    for (const more of off) {
      const t = new MuscleTracker(def, muscles);
      expect(Math.max(...run(t, 3, reps, more))).toBe(0);
    }
  });

  it('reads a height as a fraction of its rest value', () => {
    const t = new MuscleTracker(def, muscles);
    const side = { view: 'side' as const };
    for (let i = 0; i < 10; i++) t.update(snap(i * 33, { lift: 0.4 }, side));
    expect(t.progress).toBeCloseTo(0);
    t.update(snap(330, { lift: 0.2 }, side));
    expect(t.progress).toBeCloseTo(1);
    // The rest value is forgotten in time (the phone was moved).
    t.update(snap(20_000, { lift: 0.2 }, side));
    expect(t.progress).toBeCloseTo(0);
  });

  it('bridges a short gap in the measurement, then lets go', () => {
    const t = new MuscleTracker(def, muscles);
    run(t, 1.5, reps);
    const before = t.drive;
    t.update(snap(1600, {}), { landmarks: null });
    expect(t.drive).toBeGreaterThanOrEqual(before - 0.05);
    for (let i = 1; i <= 30; i++) t.update(snap(1600 + 33 * i, {}));
    expect(t.progress).toBeNull();
    expect(t.drive).toBe(0);
  });

  it('uses the phase when no angle can be read at all', () => {
    const d = {
      ...def,
      rom: undefined,
      counter: undefined,
      phases: [],
    } as unknown as ExerciseDef;
    const t = new MuscleTracker(d, muscles);
    t.update(snap(0, {}, { phase: 'up' }));
    for (let i = 1; i < 30; i++) t.update(snap(i * 33, {}, { phase: 'down' }));
    expect(t.drive).toBeGreaterThan(0.9);
  });

  it('follows a hold, and fades soon after the body leaves the position', () => {
    const hold = { ...def, mode: 'hold', repSequence: [] } as ExerciseDef;
    const held = { hold: { holding: true, heldMs: 1, breaks: 0 } };
    const t = new MuscleTracker(hold, muscles);
    for (let i = 0; i < 30; i++) t.update(snap(i * 33, {}, held));
    expect(t.drive).toBe(1);
    // The engine still holds; the body is gone.
    let ms = 0;
    while (t.drive >= 0.2 && ms < 5000) {
      ms += 33;
      t.update(snap(957 + ms, {}, held), { landmarks: null });
    }
    expect(ms).toBeLessThanOrEqual(1000);
    for (let i = 0; i < 30; i++) t.update(snap(9000 + i * 33, {}));
    expect(t.drive).toBe(0);
  });
});

describe('setMuscleShares (MV-5)', () => {
  const t = new MuscleTracker(def, muscles);
  run(t, 6, reps);

  it('sums to 100 % and is sorted', () => {
    const s = setMuscleShares(t.weights, t.workSec, 2)!;
    expect(s.map((x) => x.group)).toEqual(['chest', 'triceps', 'neck']);
    expect(s.reduce((a, x) => a + x.pct, 0)).toBeCloseTo(100, 6);
    expect(s[0]!.pct).toBeCloseTo(100 / 1.75, 6);
    expect(s.map((x) => [x.level, x.grade])).toEqual([
      [4, 'A'],
      [2, 'A'],
      [null, 'C'],
    ]);
  });

  it('says nothing without a counted rep or any work', () => {
    expect(setMuscleShares(t.weights, t.workSec, 0)).toBeNull();
    expect(setMuscleShares(t.weights, 0, 3)).toBeNull();
    expect(setMuscleShares([], 5, 3)).toBeNull();
  });
});
