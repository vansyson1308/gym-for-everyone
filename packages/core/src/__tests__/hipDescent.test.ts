/**
 * ADR-0027: a squat set opens only from cycles in which the hips themselves
 * come down. Lifting a knee or stepping bends the knee with the hips still;
 * reaching to the floor lowers the shoulders far more than the hips.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { BodyUnits } from '../bodyUnits';
import { checkExerciseDef } from '../checkExercise';
import { RepCounter, type CycleTrace } from '../counter';
import type { CounterSignal, ExerciseDef } from '../exercise';

const squat: ExerciseDef = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../../../content/exercises/squat.json'),
    'utf8'
  )
);
const BOUNDS = squat.counter!.hipDescent!;
const LEG = 0.5;
const DT = 1000 / 30;

/** Hip to ankle on the image, front view. */
const HEIGHT: CounterSignal = {
  measure: 'hipHeight',
  direction: 'decrease',
  scale: 'rest',
  minAmplitude: 0.11,
  rom: { start: 1, target: 0.5, minPct: 80 },
};
const KNEE: CounterSignal = {
  measure: 'knee',
  direction: 'decrease',
  minAmplitude: 24,
  rom: { start: 175, target: 90, minPct: 80 },
};

type Move = {
  signal: CounterSignal;
  /** Hip drop as a share of the leg shortening. */
  hips: number;
  /** Shoulder drop as a multiple of the hip shortening. */
  shoulders: number;
  known?: boolean;
};

/** Reps of 1.6 s with 0.5 s at the top, one `Move` per rep. */
function feed(moves: Move[], bounds: typeof BOUNDS | undefined = BOUNDS) {
  const traces: CycleTrace[] = [];
  const signal = moves[0]!.signal;
  const counter = new RepCounter({
    minRepMs: 400,
    hipDescent: bounds,
    evidence: { clarityUnknown: 1 },
    onCycle: (c) => traces.push(c),
  });
  counter.setBody({ generation: 0, length: () => LEG } as unknown as BodyUnits);
  counter.setSignal(signal, 'front:0');
  let reps = 0;
  let t = 0;
  const frame = (m: Move, k: number) => {
    const v = signal.scale ? LEG * (1 - 0.45 * k) : 175 - 85 * k;
    const half = (deg: number) => Math.sin((deg * Math.PI) / 360);
    const shorter = signal.scale ? LEG - v : LEG * (half(175) - half(v));
    counter.setPosition(
      m.known === false
        ? null
        : {
            x: 0.5,
            torso: 0.3,
            hipY: 0.5 + m.hips * shorter,
            shoulderY: 0.2 + m.shoulders * shorter,
          }
    );
    reps += counter.update(t, v).length;
    t += DT;
  };
  for (const m of moves) {
    for (let i = 0; i < 15; i++) frame(m, 0);
    for (let i = 1; i <= 48; i++)
      frame(m, (1 - Math.cos((2 * Math.PI * i) / 48)) / 2);
  }
  return { reps, traces, held: counter.heldCount };
}

const times = (n: number, m: Move) => Array.from({ length: n }, () => m);

describe.each([
  ['hip height (front)', HEIGHT],
  ['knee angle (side)', KNEE],
])('hips must come down: %s', (_name, signal) => {
  const squatRep: Move = { signal, hips: 1, shoulders: 1.1 };
  const kneeLift: Move = { signal, hips: 0.05, shoulders: 0 };
  const floorBend: Move = { signal, hips: 0.7, shoulders: 2.8 };

  it('counts squats, and measures a share of about one', () => {
    const r = feed(times(4, squatRep));
    expect(r.reps).toBe(4);
    for (const c of r.traces) expect(c.hipShare).toBeCloseTo(1, 1);
  });

  it('never holds a knee lift, which counted without the check', () => {
    const r = feed(times(5, kneeLift));
    expect(r.reps).toBe(0);
    expect(r.held).toBe(0);
    expect(r.traces.every((c) => c.startRefused)).toBe(true);
    expect(feedOff(times(5, kneeLift))).toBe(5);
  });

  it('never holds a bend to the floor: the shoulders drop, not the hips', () => {
    expect(feed(times(5, floorBend)).reps).toBe(0);
    expect(feedOff(times(5, floorBend))).toBe(5);
  });

  it('passes when the hips are not seen', () => {
    const r = feed(times(4, { ...kneeLift, known: false }));
    expect(r.traces[0]!.hipShare).toBeNaN();
    expect(r.reps).toBe(4);
  });

  it('does not ask the reps of an open set', () => {
    const r = feed([...times(3, squatRep), ...times(2, kneeLift)]);
    expect(r.reps).toBe(5);
  });
});

/** Reps with the check off. */
function feedOff(moves: Move[]): number {
  return feed(moves, {
    minShare: -Infinity,
    minOfShoulders: -Infinity,
    reason: '',
  }).reps;
}

describe('a cycle cut off at the bottom shares the answer of the one before', () => {
  /**
   * The side knee angle of a rep with a bounce: down to 90, up to `mid`,
   * down again, up to the top. The bounce closes a cycle at the turning
   * point; the next one starts there and has no top of its own.
   */
  const bounce = (hips: number, on: boolean) => {
    const traces: CycleTrace[] = [];
    const counter = new RepCounter({
      minRepMs: 400,
      uprightRise: on ? 0.7 : undefined,
      hipDescent: on ? BOUNDS : undefined,
      evidence: { clarityUnknown: 1 },
      onCycle: (c) => traces.push(c),
    });
    counter.setBody({
      generation: 0,
      length: () => LEG,
    } as unknown as BodyUnits);
    counter.setSignal(KNEE, 'side:0');
    const half = (deg: number) => Math.sin((deg * Math.PI) / 360);
    let t = 0;
    let reps = 0;
    const to = (from: number, end: number, ms: number) => {
      const n = Math.round(ms / DT);
      for (let i = 1; i <= n; i++) {
        const v = from + ((end - from) * (1 - Math.cos((Math.PI * i) / n))) / 2;
        const shorter = LEG * (half(175) - half(v));
        counter.setPosition({
          x: 0.5,
          torso: 0.3,
          hipY: 0.5 + hips * shorter,
          shoulderY: 0.2 + hips * shorter,
        });
        reps += counter.update(t, v).length;
        t += DT;
      }
    };
    to(175, 175, 500);
    for (let i = 0; i < 2; i++) {
      to(175, 90, 800);
      to(90, 140, 600);
      to(140, 90, 600);
      to(90, 175, 800);
      to(175, 175, 300);
    }
    return { reps, traces };
  };

  it('changes nothing for hips that come down', () => {
    const off = bounce(1, false);
    expect(off.reps).toBeGreaterThanOrEqual(2);
    expect(bounce(1, true).reps).toBe(off.reps);
  });

  it('refuses both halves when the hips stayed up', () => {
    expect(bounce(0.05, false).reps).toBeGreaterThanOrEqual(2);
    const r = bounce(0.05, true);
    expect(r.reps).toBe(0);
    expect(r.traces.length).toBeGreaterThan(2);
    expect(r.traces.every((c) => c.startRefused)).toBe(true);
  });
});

describe('content check of counter.hipDescent', () => {
  it('accepts squat and refuses a signal that is not of the leg', () => {
    expect(checkExerciseDef(squat)).toEqual([]);
    const other: ExerciseDef = {
      ...squat,
      counter: {
        ...squat.counter!,
        signals: {
          ...squat.counter!.signals,
          side: [{ ...KNEE, measure: 'torsoTilt' }],
        },
      },
    };
    expect(checkExerciseDef(other).join()).toMatch(/hipDescent.*torsoTilt/);
    const zero: ExerciseDef = {
      ...squat,
      counter: {
        ...squat.counter!,
        hipDescent: { ...BOUNDS, minShare: 0 },
      },
    };
    expect(checkExerciseDef(zero).join()).toMatch(/hipDescent: bounds/);
  });
});
