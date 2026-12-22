/**
 * What to do next time (R21, ADR-0034): one small, explained suggestion from
 * what was done, how it felt and what the camera could see. It never looks
 * at the person's weight, age or looks, never asks for a maximum, and never
 * changes the plan by itself: the person takes the suggestion or leaves it.
 */
import type { Localized } from './coach';
import { fillSlots, type Locale } from './format';
import {
  PLAN_LIMITS,
  type Effort,
  type WorkoutPlan,
  type WorkoutSummary,
} from './workout';

export type AdviceKind =
  /** Something hurt: no plan at all. */
  | 'rest'
  /** The same again. */
  | 'same'
  | 'more'
  | 'less'
  | 'moreRest';

export type AdviceReason =
  | 'discomfort'
  | 'early'
  | 'hard'
  | 'missedTarget'
  | 'unsure'
  | 'notSeen'
  | 'firstTime'
  | 'okTwice'
  | 'ok'
  | 'easy'
  | 'longAgo'
  | 'atTop';

export type Advice = {
  kind: AdviceKind;
  /** The suggested plan; null when the advice is not to train for now. */
  plan: WorkoutPlan | null;
  reasons: AdviceReason[];
};

export const REP_STEP = 2;
export const HOLD_STEP_SEC = 5;
export const REST_ADD_SEC = 30;

/** One earlier workout of the same exercise, as far as the advice needs it. */
export type PastWorkout = {
  plan: WorkoutPlan;
  end: WorkoutSummary['end'];
  /** Every set reached its target. */
  reached: boolean;
  efforts: ReadonlyArray<Effort | null>;
};

export function reachedTarget(
  plan: WorkoutPlan,
  s: {
    end: WorkoutSummary['end'];
    sets: ReadonlyArray<{ counted: number; heldMs: number | null }>;
  }
): boolean {
  return (
    s.end === 'done' &&
    s.sets.length >= plan.sets &&
    s.sets.every((x) =>
      plan.reps !== null
        ? x.counted >= plan.reps
        : (x.heldMs ?? 0) >= (plan.holdSec ?? 0) * 1000
    )
  );
}

/** What the advice reads of a finished workout; nothing about the person. */
export type DoneWorkout = {
  end: WorkoutSummary['end'];
  source: WorkoutSummary['source'];
  graded: boolean;
  counted: number;
  assessed: number;
  sets: ReadonlyArray<{
    counted: number;
    heldMs: number | null;
    effort: Effort | null;
  }>;
};

const samePlan = (a: WorkoutPlan, b: WorkoutPlan) =>
  a.sets === b.sets && a.reps === b.reps && a.holdSec === b.holdSec;

/** One small step up: reps or seconds first, then a set. */
function stepUp(p: WorkoutPlan): WorkoutPlan | null {
  const L = PLAN_LIMITS;
  if (p.reps !== null && p.reps < L.reps.max)
    return { ...p, reps: Math.min(L.reps.max, p.reps + REP_STEP) };
  if (p.holdSec !== null && p.holdSec < L.holdSec.max)
    return {
      ...p,
      holdSec: Math.min(L.holdSec.max, p.holdSec + HOLD_STEP_SEC),
    };
  return null;
}

function stepDown(p: WorkoutPlan): WorkoutPlan {
  const L = PLAN_LIMITS;
  return {
    ...p,
    reps: p.reps === null ? null : Math.max(L.reps.min, p.reps - REP_STEP),
    holdSec:
      p.holdSec === null
        ? null
        : Math.max(L.holdSec.min, p.holdSec - HOLD_STEP_SEC),
  };
}

/**
 * The rules, in this order (chosen before any use, ADR-0034):
 * 1. something hurt → no plan;
 * 2. hard and short of the target → a little less;
 * 3. hard but done → the same, with more rest;
 * 4. short of the target or ended early → the same;
 * 5. no answer, "không chắc", or too little seen → the same;
 * 6. easy → one small step up;
 * 7. fine twice in a row on this plan → one small step up; fine once → same.
 */
export function nextWorkout(
  plan: WorkoutPlan,
  s: DoneWorkout,
  past: readonly PastWorkout[] = []
): Advice {
  const efforts = s.sets.map((x) => x.effort);
  const answered = efforts.filter((e): e is Effort => e !== null);
  if (s.end === 'discomfort')
    return { kind: 'rest', plan: null, reasons: ['discomfort'] };
  const reached = reachedTarget(plan, s);
  const hard = answered.includes('hard');
  if (hard && !reached)
    return {
      kind: 'less',
      plan: stepDown(plan),
      reasons: ['hard', 'missedTarget'],
    };
  if (hard)
    return {
      kind: 'moreRest',
      plan: {
        ...plan,
        restSec: Math.min(PLAN_LIMITS.restSec.max, plan.restSec + REST_ADD_SEC),
      },
      reasons: ['hard'],
    };
  const same = (reasons: AdviceReason[]): Advice => ({
    kind: 'same',
    plan,
    reasons,
  });
  if (s.end === 'early') return same(['early']);
  if (!reached) return same(['missedTarget']);
  // The last set says most about what is left in the tank.
  const last = efforts[efforts.length - 1] ?? null;
  if (last === null || last === 'unsure') return same(['unsure']);
  if (s.source === 'camera' && s.graded && s.assessed * 2 < s.counted)
    return same(['notSeen']);
  const up = stepUp(plan);
  const easy = answered.every((e) => e === 'easy');
  if (easy)
    return up
      ? { kind: 'more', plan: up, reasons: ['easy'] }
      : same(['easy', 'atTop']);
  const before = past[0];
  if (
    before &&
    samePlan(before.plan, plan) &&
    before.reached &&
    !before.efforts.includes('hard')
  )
    return up
      ? { kind: 'more', plan: up, reasons: ['okTwice'] }
      : same(['okTwice', 'atTop']);
  return same([past.length === 0 ? 'firstTime' : 'ok']);
}

export type AdviceContent = {
  title: Record<AdviceKind, Localized>;
  reason: Record<AdviceReason, Localized>;
  plan: { rep: Localized; hold: Localized };
};

export function adviceText(
  a: Advice,
  c: AdviceContent,
  locale: Locale
): { title: string; plan: string | null; reasons: string[] } {
  const p = a.plan;
  return {
    title: c.title[a.kind][locale],
    plan: p
      ? fillSlots(c.plan[p.reps !== null ? 'rep' : 'hold'][locale], {
          sets: String(p.sets),
          n: String(p.reps ?? p.holdSec ?? 0),
          rest: String(p.restSec),
        })
      : null,
    reasons: a.reasons.map((r) => c.reason[r][locale]),
  };
}
