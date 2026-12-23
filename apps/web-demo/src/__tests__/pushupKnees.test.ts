/**
 * Push-ups on the knees (R23, second independent review). The hip rules drew
 * the body's line to the ankle; with the shins folded back that line is bent
 * in every repetition, however straight the trunk and thighs are.
 */
import { describe, expect, it } from '@jest/globals';
import {
  ExerciseEngine,
  type ExerciseDef,
  type LineDeviationRule,
} from '@gfe/core';
import { EXERCISES } from '../lib/content';
import { clip } from './helpers';

const DEF = EXERCISES.pushup!;
/** The same exercise with another bend, or (null) with no knee at all. */
const bentOver = (overDeg: number | null): ExerciseDef => ({
  ...DEF,
  formRules: DEF.formRules.map((r) => {
    if (r.type !== 'lineDeviation' || !r.bentAt) return r;
    const { bentAt, ...rest } = r;
    const line: LineDeviationRule =
      overDeg === null ? rest : { ...rest, bentAt: { ...bentAt, overDeg } };
    return line;
  }),
});

function run(def: ExerciseDef, name: string) {
  const engine = new ExerciseEngine(def, { source: 'mediapipe', armed: true });
  for (const f of clip('pushup', name)) engine.process(f);
  const reps = engine.repRecords;
  const with_ = (id: string) =>
    reps.filter((r) => r.faults.some((f) => f.ruleId === id)).length;
  return {
    n: reps.length,
    sag: with_('pushup.hipSag'),
    pike: with_('pushup.hipPike'),
  };
}

const KNEES = ['pushup-mmfit-w19-s1', 'pushup-mmfit-w19-s2'];
const TOES = ['pushup-mmfit-w16-s1', 'pushup-mendeley-s010-bad-side'];

describe('push-ups on the knees', () => {
  it('are not all told to have sagging hips', () => {
    for (const name of KNEES) {
      const before = run(bentOver(null), name);
      const now = run(DEF, name);
      expect(before.sag).toBe(before.n);
      expect({ name, ...now }).toMatchObject({ name, n: before.n, sag: 0 });
    }
  });

  it('changes nothing on the toes, and the bend is no fine tuning', () => {
    for (const name of [...KNEES, ...TOES]) {
      const now = run(DEF, name);
      for (const over of [60, 90])
        expect({ name, over, ...run(bentOver(over), name) }).toEqual({
          name,
          over,
          ...now,
        });
      if (TOES.includes(name)) expect(run(bentOver(null), name)).toEqual(now);
    }
  });
});
