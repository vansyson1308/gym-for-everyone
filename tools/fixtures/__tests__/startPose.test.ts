import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import type { ExerciseDef } from '@gfe/core';
import {
  compare,
  DECLARATIONS,
  keyOf,
  lowerBound,
  MARGIN,
  roundDown,
  signalKey,
  stripStart,
  withStart,
  type RatioRow,
  type Run,
} from '../startPose';

const def = (id: string): ExerciseDef =>
  JSON.parse(
    readFileSync(
      path.resolve(__dirname, `../../../content/exercises/${id}.json`),
      'utf8'
    )
  ) as ExerciseDef;

const row = (ratio: number, over: Partial<RatioRow> = {}): RatioRow => ({
  key: 'pushup/side/shoulderLift',
  detector: 'mp-full',
  subject: 's',
  clipId: 'c',
  kind: 'positive',
  onSetup: true,
  sigma: 0,
  counted: true,
  ratio,
  ...over,
});

const run = (over: Partial<Run>): Run => ({
  detector: 'mp-full',
  subject: 's',
  clipId: 'c',
  exercise: 'pushup',
  kind: 'positive',
  onSetup: true,
  sigma: 0,
  seed: 0,
  labelReps: 5,
  predReps: 5,
  ...over,
});

describe('start posture rule (R11, ADR-0011)', () => {
  it('takes 0.7 × p1 of counted positive reps on setup only', () => {
    const rows = [
      ...Array.from({ length: 101 }, (_, i) => row(0.9 + i * 0.001)),
      row(0.05, { counted: false }),
      row(0.05, { kind: 'negative' }),
      row(0.05, { onSetup: false }),
      row(Number.NaN),
    ];
    // p1 of 0.900 … 1.000 is 0.901.
    expect(lowerBound(rows)).toBeCloseTo(MARGIN * 0.901, 6);
    expect(lowerBound([row(0.5, { counted: false })])).toBeNull();
  });

  it('rounds bounds down to 0.05', () => {
    expect(roundDown(0.629)).toBeCloseTo(0.6, 9);
    expect(roundDown(0.65)).toBeCloseTo(0.65, 9);
    expect(roundDown(0.6999)).toBeCloseTo(0.65, 9);
  });

  it('counts lost exact runs and phantom reps against a baseline', () => {
    const base = [
      run({ clipId: 'a' }),
      run({ clipId: 'b', predReps: 4 }),
      run({ clipId: 'n', kind: 'negative', labelReps: 0, predReps: 3 }),
      run({ clipId: 'off', onSetup: false, predReps: 1 }),
    ];
    const next = [
      run({ clipId: 'a', predReps: 4 }),
      run({ clipId: 'b', predReps: 5 }),
      run({ clipId: 'n', kind: 'negative', labelReps: 0, predReps: 0 }),
      run({ clipId: 'off', onSetup: false, predReps: 5 }),
    ];
    const c = compare(base, next);
    expect(c.lost.map((r) => r.clipId)).toEqual(['a']);
    expect(c.gained.map((r) => r.clipId)).toEqual(['b']);
    expect([c.exactBase, c.exactNext, c.runs]).toEqual([1, 1, 2]);
    expect([c.phantomBase, c.phantomNext]).toEqual([3, 0]);
    expect(() => compare([], next)).toThrow(/no baseline/);
  });

  it('declares and strips start postures on the content', () => {
    for (const d of DECLARATIONS) {
      const bare = stripStart(def(d.exercise));
      const key = signalKey(bare, d)!;
      expect(key).toMatch(new RegExp(`^${d.view}:\\d+$`));
      const i = Number(key.split(':')[1]);
      expect(bare.counter!.signals[d.view]![i]!.start).toBeUndefined();
      const on = withStart(bare, new Map([[keyOf(d), { min: 0.6 }]]));
      expect(on.counter!.signals[d.view]![i]!.start).toMatchObject({
        unit: d.unit,
        min: 0.6,
      });
      // The shipped content carries the bound the rule chose.
      expect(def(d.exercise).counter!.signals[d.view]![i]!.start).toMatchObject(
        { unit: d.unit, min: 0.6 }
      );
    }
    // Exercises without a declaration are returned as they are.
    const plank = def('plank');
    expect(withStart(plank)).toBe(plank);
  });
});
