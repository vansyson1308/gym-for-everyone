import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  adviceText,
  nextWorkout,
  type AdviceContent,
  type PastWorkout,
} from '../advice';
import { checkGuidance, type GuidanceContent } from '../guidance';
import {
  manualResult,
  PLAN_LIMITS,
  summarizeWorkout,
  type Effort,
  type SetResult,
  type WorkoutEnd,
  type WorkoutPlan,
} from '../workout';
import { ROOT } from './helpers';

const PLAN: WorkoutPlan = { sets: 2, reps: 10, holdSec: null, restSec: 60 };
const set = (counted: number, assessed = counted): SetResult => ({
  ...manualResult('rep', counted, 30_000),
  source: 'camera',
  assessed,
  goodForm: assessed,
});
const done = (
  efforts: Array<Effort | null>,
  counted = [10, 10],
  extra: { end?: WorkoutEnd; assessed?: number } = {}
) =>
  summarizeWorkout(
    counted.map((n) => set(n, extra.assessed ?? n)),
    'rep',
    { efforts, end: extra.end }
  );
const past = (over: Partial<PastWorkout> = {}): PastWorkout => ({
  plan: PLAN,
  end: 'done',
  reached: true,
  efforts: ['ok', 'ok'],
  ...over,
});
const GUIDE = JSON.parse(
  readFileSync(path.join(ROOT, 'content/coach/session/guidance.json'), 'utf8')
) as GuidanceContent;

describe('next workout (SQ-5)', () => {
  it('scenario 09: something hurt: no plan, no target', () => {
    const a = nextWorkout(
      PLAN,
      done(['easy', 'easy'], [10, 10], { end: 'discomfort' }),
      [past()]
    );
    expect(a).toEqual({ kind: 'rest', plan: null, reasons: ['discomfort'] });
  });

  it('easy adds one small step; it never jumps', () => {
    expect(nextWorkout(PLAN, done(['easy', 'easy']))).toEqual({
      kind: 'more',
      plan: { ...PLAN, reps: 12 },
      reasons: ['easy'],
    });
    const top = { ...PLAN, reps: PLAN_LIMITS.reps.max };
    expect(nextWorkout(top, done(['easy', 'easy'], [20, 20])).kind).toBe(
      'same'
    );
  });

  it('"about right" waits for a second workout like it', () => {
    const today = done(['ok', 'ok']);
    expect(nextWorkout(PLAN, today)).toMatchObject({
      kind: 'same',
      reasons: ['firstTime'],
    });
    expect(nextWorkout(PLAN, today, [past()])).toMatchObject({
      kind: 'more',
      reasons: ['okTwice'],
    });
    // Another plan, a hard set or a missed target before: not twice yet.
    for (const p of [
      past({ plan: { ...PLAN, reps: 8 } }),
      past({ efforts: ['ok', 'hard'] }),
      past({ reached: false }),
    ])
      expect(nextWorkout(PLAN, today, [p]).kind).toBe('same');
  });

  it('hard: more rest when it was done, a little less when it was not', () => {
    expect(nextWorkout(PLAN, done(['ok', 'hard']))).toMatchObject({
      kind: 'moreRest',
      plan: { ...PLAN, restSec: 90 },
    });
    expect(nextWorkout(PLAN, done(['ok', 'hard'], [10, 6]))).toMatchObject({
      kind: 'less',
      plan: { ...PLAN, reps: 8 },
    });
  });

  it('says what was short: a set, or the number of sets', () => {
    expect(nextWorkout(PLAN, done(['hard', 'hard'], [10, 6])).reasons).toEqual([
      'hard',
      'missedTarget',
    ]);
    // Stopped in the rest: the set that was done was complete.
    const early = { ...done(['hard'], [10]), end: 'early' as const };
    expect(nextWorkout(PLAN, early)).toMatchObject({
      kind: 'less',
      reasons: ['hard', 'fewerSets'],
    });
  });

  it('the camera explains only the reps it may have missed (R24)', () => {
    const short = (
      sets: Array<
        [counted: number, blindMs: number, repMs?: number, mayMiss?: number]
      >
    ) => {
      const s = summarizeWorkout(
        sets.map(([n, ms, repMs, mayMiss]) => ({
          ...set(n),
          blind: { arms: ms },
          repMs: repMs ?? null,
          mayMiss: mayMiss ?? null,
        })),
        'rep',
        { efforts: sets.map(() => 'hard' as const) }
      );
      return nextWorkout({ ...PLAN, sets: sets.length }, s).reasons[1];
    };
    // Four missing.
    expect(short([[6, 6000, 2000, 3]])).toBe('missedTarget');
    expect(short([[6, 6000, 2000, 4]])).toBe('cameraShort');
    expect(short([[6, 6000, 2000, 0]])).toBe('missedTarget');
    // Too short to be told of is not told of here either.
    expect(short([[6, 4900, 400, 9]])).toBe('missedTarget');
    // Every short set has to be explained by its own time.
    expect(
      short([
        [6, 9000, 2000, 5],
        [6, 0, 2000, 0],
      ])
    ).toBe('missedTarget');
    // Nothing counted in one set: the pace of the other one.
    expect(
      short([
        [10, 0, 2000, 0],
        [0, 9000, 400],
      ])
    ).toBe('missedTarget');
    // None at all, or a record of R23: nobody knows the pace.
    expect(short([[0, 9000, 400]])).toBe('cameraShort');
    expect(short([[6, 5000]])).toBe('cameraShort');
  });

  it('a short camera gap can explain a short hold, not a real deficit (R25)', () => {
    const plan: WorkoutPlan = {
      sets: 1,
      reps: null,
      holdSec: 40,
      restSec: 60,
    };
    const advice = (heldMs: number, blindMs: number, effort: Effort = 'hard') =>
      nextWorkout(plan, {
        end: 'done',
        source: 'camera',
        graded: true,
        counted: 0,
        assessed: 0,
        goodForm: 0,
        sets: [{ counted: 0, heldMs, blindMs, effort }],
      });

    // Milliseconds are measured for holds, unlike inferred missed reps.
    // The five-second display threshold must not decide the coaching plan.
    expect(advice(39_600, 400)).toMatchObject({
      kind: 'moreRest',
      reasons: ['hard', 'cameraShort'],
      plan: { ...plan, restSec: 90 },
    });
    expect(advice(39_600, 399)).toMatchObject({
      kind: 'less',
      reasons: ['hard', 'missedTarget'],
    });
    expect(advice(39_600, 0).kind).toBe('less');
    expect(advice(39_600, 400, 'easy')).toMatchObject({
      kind: 'same',
      reasons: ['cameraShort'],
      plan,
    });
    // A gap is not evidence that the target was reached.
    expect(advice(39_600, 400, 'ok').kind).toBe('same');
    // A large real deficit still gets a lower plan.
    expect(advice(35_000, 400).kind).toBe('less');
  });

  it('at the limits "less" and "more rest" are never empty words', () => {
    const L = PLAN_LIMITS;
    const few = { ...PLAN, reps: L.reps.min };
    expect(nextWorkout(few, done(['hard'], [2]))).toMatchObject({
      kind: 'less',
      plan: { ...few, sets: 1 },
    });
    // Nothing left to take away: a longer rest, then simply the same.
    const least = { ...few, sets: 1 };
    expect(nextWorkout(least, done(['hard'], [2]))).toMatchObject({
      kind: 'moreRest',
      plan: { ...least, restSec: 90 },
    });
    const rested = { ...least, restSec: L.restSec.max };
    expect(nextWorkout(rested, done(['hard'], [2]))).toMatchObject({
      kind: 'same',
      plan: rested,
    });
    // Every "less" and "more" really changes the plan.
    for (const reps of [3, 4, 10, 20])
      for (const sets of [1, 2, 5])
        for (const e of ['easy', 'hard'] as const) {
          const p = { ...PLAN, reps, sets };
          const n = Array.from({ length: sets }, () =>
            e === 'easy' ? reps : reps - 1
          );
          const a = nextWorkout(
            p,
            done(
              n.map(() => e),
              n
            )
          );
          if (a.kind !== 'same') expect(a.plan).not.toEqual(p);
        }
  });

  it('not knowing is not a reason to add', () => {
    for (const e of [null, 'unsure'] as const)
      expect(nextWorkout(PLAN, done(['easy', e]), [past()])).toMatchObject({
        kind: 'same',
        reasons: ['unsure'],
      });
    expect(
      nextWorkout(PLAN, done(['easy', 'easy'], [10, 10], { assessed: 2 }))
    ).toMatchObject({ kind: 'same', reasons: ['notSeen'] });
    expect(
      nextWorkout(PLAN, done(['easy'], [10], { end: 'early' }))
    ).toMatchObject({ kind: 'same', reasons: ['early'] });
  });

  it('nothing is added on a set nobody rated, or after pain', () => {
    const today = done(['ok', 'ok']);
    // "Fine twice" needs both times said, the last set included.
    for (const efforts of [
      [null, null],
      ['ok', null],
      ['unsure', 'ok'],
    ] as Array<Array<Effort | null>>)
      expect(nextWorkout(PLAN, today, [past({ efforts })]).kind).toBe('same');
    expect(nextWorkout(PLAN, done([null, 'ok']), [past()]).kind).toBe('more');
    for (const e of ['ok', 'easy'] as const)
      expect(
        nextWorkout(PLAN, done([e, e]), [past({ end: 'discomfort' }), past()])
      ).toMatchObject({ kind: 'same', reasons: ['painBefore'] });
  });

  it('nothing is added while most reps still have something to fix', () => {
    const rough = done(['easy', 'easy']);
    rough.goodForm = 9;
    expect(nextWorkout(PLAN, rough)).toMatchObject({
      kind: 'same',
      reasons: ['form'],
    });
    rough.goodForm = 10;
    expect(nextWorkout(PLAN, rough).kind).toBe('more');
  });

  it('scenario 02: only what was done counts, nothing about the body', () => {
    // Two people, the lighter one does more: the advice follows the set.
    const strong = { ...PLAN, reps: 16 };
    const a = nextWorkout(strong, done(['easy', 'easy'], [16, 16]));
    const b = nextWorkout(PLAN, done(['ok', 'hard'], [10, 7]));
    expect([a.plan!.reps, b.plan!.reps]).toEqual([18, 8]);
    expect(nextWorkout.length).toBeLessThanOrEqual(3);
  });

  it('a hand-logged workout gets the same advice, on the person’s word', () => {
    const s = summarizeWorkout(
      [manualResult('rep', 10, 1), manualResult('rep', 10, 1)],
      'rep',
      { efforts: ['easy', 'easy'] }
    );
    expect(nextWorkout(PLAN, s).kind).toBe('more');
  });

  it('every advice explains itself in both languages', () => {
    expect(checkGuidance(GUIDE)).toEqual([]);
    const c: AdviceContent = GUIDE.advice;
    const x = adviceText(nextWorkout(PLAN, done(['easy', 'easy'])), c, 'vi');
    expect(x.plan).toBe('2 hiệp × 12 lần, nghỉ 60 giây');
    expect(x.reasons).toHaveLength(1);
    const no = structuredClone(GUIDE);
    no.discomfort.steps[1]!.vi = 'Nghỉ một chút rồi tập tiếp.';
    expect(checkGuidance(no).join()).toMatch(/115/);
  });
});
