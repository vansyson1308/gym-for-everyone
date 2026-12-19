/**
 * Side-specific form faults (R14, ADR-0018 "D_swap"): a fault read on one
 * chosen side must outlast a typical left/right swap of the detector. The
 * pooled `sym` side of the same ADR was measured and not adopted; the core
 * no longer has it, and `checkExerciseDef` refuses definitions that ask
 * for it.
 */
import { describe, expect, it } from '@jest/globals';
import { checkExerciseDef } from '../checkExercise';
import type { AngleDef, ExerciseDef, FormRule } from '../exercise';
import { FaultTracker, faultMinDurationMs, isSideSpecific } from '../formRules';
import { squatDef } from './helpers';

describe('checkExerciseDef and the removed sym side (ADR-0018)', () => {
  it('refuses side "sym" and pool, which the core no longer measures', () => {
    const base = squatDef();
    const bad = squatDef({
      angles: [
        ...base.angles,
        { id: 'p1', points: ['hip', 'knee', 'ankle'], pool: 'pick' },
        { id: 'p2', points: ['hip', 'knee', 'ankle'], side: 'sym' },
      ] as unknown as ExerciseDef['angles'],
    });
    const errs = checkExerciseDef(bad);
    expect(errs.some((e) => e.includes('p1: pool is not supported'))).toBe(
      true
    );
    expect(
      errs.some((e) => e.includes('p2: side "sym" is not supported'))
    ).toBe(true);
    expect(checkExerciseDef(base)).toEqual([]);
  });
});

describe('side-specific fault duration (ADR-0018)', () => {
  const angles = new Map<string, AngleDef>([
    ['torso', { id: 'torso', points: ['shoulder', 'hip', 'knee'] }],
    ['knee', { id: 'knee', points: ['hip', 'knee', 'ankle'], side: 'mean' }],
    ['lk', { id: 'lk', points: ['left_hip', 'left_knee', 'left_ankle'] }],
  ]);
  const base = {
    severity: 'warn' as const,
    cueConcept: 'FORM_FAULT',
  };
  const line: FormRule = {
    ...base,
    id: 'line',
    type: 'lineDeviation',
    points: ['shoulder', 'hip', 'ankle'],
    maxDeg: 10,
  };
  const onBest: FormRule = {
    ...base,
    id: 'best',
    type: 'angleRange',
    angle: 'torso',
    min: 0,
    max: 90,
  };
  const onMean: FormRule = { ...onBest, id: 'mean', angle: 'knee' };
  const onLeft: FormRule = { ...onBest, id: 'left', angle: 'lk' };

  it('marks rules read on one chosen side only', () => {
    expect(isSideSpecific(line, angles)).toBe(true);
    expect(isSideSpecific(onBest, angles)).toBe(true);
    expect(isSideSpecific(onMean, angles)).toBe(false);
    expect(isSideSpecific(onLeft, angles)).toBe(false);
  });

  it('raises the minimum duration to the swap episode, never lowers it', () => {
    expect(faultMinDurationMs(line, angles, 500)).toBe(500);
    expect(faultMinDurationMs(onMean, angles, 500)).toBe(200);
    expect(
      faultMinDurationMs({ ...line, minDurationMs: 2000 }, angles, 500)
    ).toBe(2000);
  });

  it('a violation shorter than the swap episode does not start a fault', () => {
    const tr = new FaultTracker([line, onMean], angles, 500);
    const bad = new Map([
      ['line', { violating: true, value: 20 }],
      ['mean', { violating: true, value: 100 }],
    ]);
    expect(tr.update(bad, 0)).toEqual([]);
    const at300 = tr.update(bad, 300).map((o) => o.ruleId);
    expect(at300).toEqual(['mean']);
    expect(tr.update(bad, 499)).toEqual([]);
    expect(tr.update(bad, 500).map((o) => o.ruleId)).toEqual(['line']);
  });
});
