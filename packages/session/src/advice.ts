/**
 * What to do next time (R21, ADR-0034): one small, explained suggestion from
 * what was done, how it felt and what the camera could see. It never looks
 * at the person's weight, age or looks, never asks for a maximum, and never
 * changes the plan by itself: the person takes the suggestion or leaves it.
 */
import type { Localized } from './coach';
import { STOPPED_NOTE_MS } from './coverage';
import { fillSlots, type Locale } from './format';
import {
  PLAN_LIMITS,
  type Effort,
  type HoldFacts,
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
  | 'cameraShort'
  | 'unjudged'
  | 'form'
  | 'pieces'
  | 'firstTime'
  | 'okTwice'
  | 'ok'
  | 'easy'
  | 'longAgo'
  | 'painBefore'
  | 'painRestart'
  | 'fewerSets'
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
    s.end === 'done' && s.sets.length >= plan.sets && !shortSet(plan, s.sets)
  );
}

type SetDone = {
  counted: number;
  heldMs: number | null;
  blindMs?: number;
  repMs?: number | null;
  mayMiss?: number | null;
};

const isShort = (plan: WorkoutPlan, x: SetDone): boolean =>
  plan.reps !== null
    ? x.counted < plan.reps
    : (x.heldMs ?? 0) < (plan.holdSec ?? 0) * 1000;

/** Some set that was done is short of its own target. */
const shortSet = (plan: WorkoutPlan, sets: readonly SetDone[]): boolean =>
  sets.some((x) => isShort(plan, x));

/**
 * …and the camera may well be the reason (R23): as many reps as it may
 * have missed (R24, `mayMiss`), or millisecond for millisecond in a hold.
 * For holds, even a short measured gap can explain a shortfall (R25);
 * the five-second summary threshold is not a measurement threshold.
 * What the camera missed is never held against the person; what it saw is.
 */
function camerasFault(
  plan: WorkoutPlan,
  x: SetDone,
  sets: readonly SetDone[]
): boolean {
  const blind = x.blindMs ?? 0;
  if (plan.reps === null)
    return blind > 0 && (x.heldMs ?? 0) + blind >= (plan.holdSec ?? 0) * 1000;
  if (blind < STOPPED_NOTE_MS) return false;
  if (x.counted > 0 && x.repMs)
    return x.counted + (x.mayMiss ?? 0) >= plan.reps;
  // Nothing counted goes by the quickest of the other sets. Records of R23
  // do not say: as that version read them.
  const others = sets.flatMap((s) => (s.counted > 0 && s.repMs) || []);
  return (
    x.counted > 0 ||
    others.length === 0 ||
    Math.ceil(blind / Math.min(...others)) >= plan.reps
  );
}

/** What was short: a set, the number of sets, or only what was seen of it. */
function whatWasShort(
  plan: WorkoutPlan,
  sets: readonly SetDone[]
): 'missedTarget' | 'fewerSets' | 'cameraShort' {
  if (sets.some((x) => isShort(plan, x) && !camerasFault(plan, x, sets)))
    return 'missedTarget';
  return sets.length < plan.sets ? 'fewerSets' : 'cameraShort';
}

/** What is kept of how a hold went: what the advice needs, no more. */
export type HoldRecord = Omit<HoldFacts, 'stops'>;

/** What the advice reads of a finished workout; nothing about the person. */
export type DoneWorkout = {
  end: WorkoutSummary['end'];
  source: WorkoutSummary['source'];
  graded: boolean;
  counted: number;
  assessed: number;
  goodForm: number;
  sets: ReadonlyArray<{
    counted: number;
    heldMs: number | null;
    effort: Effort | null;
    /** Time the camera could not count or time; absent before R23. */
    blindMs?: number;
    /** …how long a rep took, ms, and how many it missed; from R24. */
    repMs?: number | null;
    mayMiss?: number | null;
    /** Reps with a fault the app only measures on trial (R23). */
    unjudged?: number;
    /** Holds counted by the camera; absent in records before R23. */
    hold?: HoldRecord | null;
  }>;
};

/**
 * Rules 5 and 6 for a hold, which has no reps to go by: too little of it
 * seen, or something to fix for over half of it. A dangerous fault is enough
 * by itself: the coach has asked for the hips up, or a rest. So is a hold in
 * pieces, once the time out of it is long enough for the summary to say so.
 */
function holdTrouble(
  sets: DoneWorkout['sets']
): 'notSeen' | 'form' | 'pieces' | null {
  let [held, seen, fault, pieces] = [0, 0, 0, false];
  for (const { heldMs, hold } of sets) {
    if (!hold) continue;
    if (hold.danger) return 'form';
    held += heldMs ?? 0;
    seen += (heldMs ?? 0) * (hold.seen ?? 1);
    fault += hold.faultMs;
    pieces ||= hold.outMs >= STOPPED_NOTE_MS;
  }
  if (seen * 2 < held) return 'notSeen';
  if (fault * 2 > held) return 'form';
  return pieces ? 'pieces' : null;
}

const samePlan = (a: WorkoutPlan, b: WorkoutPlan) =>
  a.sets === b.sets && a.reps === b.reps && a.holdSec === b.holdSec;

/** One small step up: reps or seconds first, then a set. */
export function stepUp(p: WorkoutPlan): WorkoutPlan | null {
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

/** One small step down: reps or seconds first, then a set. */
function stepDown(p: WorkoutPlan): WorkoutPlan | null {
  const L = PLAN_LIMITS;
  if (p.reps !== null && p.reps > L.reps.min)
    return { ...p, reps: Math.max(L.reps.min, p.reps - REP_STEP) };
  if (p.holdSec !== null && p.holdSec > L.holdSec.min)
    return {
      ...p,
      holdSec: Math.max(L.holdSec.min, p.holdSec - HOLD_STEP_SEC),
    };
  return p.sets > L.sets.min ? { ...p, sets: p.sets - 1 } : null;
}

/**
 * The person said how it felt: after the last set, which tells most about
 * what is left, and never "không chắc".
 */
const known = (efforts: ReadonlyArray<Effort | null>): boolean =>
  !efforts.includes('unsure') && (efforts[efforts.length - 1] ?? null) !== null;

/**
 * The rules, in this order (chosen before any use, ADR-0034):
 * 1. something hurt → no plan;
 * 2. hard and short of the target → a little less, unless it is the camera
 *    that lost the time or the reps (R23);
 * 3. hard but done → the same, with more rest;
 * 4. short of the target or ended early → the same;
 * 5. no answer after the last set, any "không chắc", or too little seen →
 *    the same;
 * 6. fewer than half of the reps seen had good form → the same (a hold:
 *    something to fix for over half of it, something dangerous, or long
 *    breaks out of the position);
 * 7. the workout before ended because something hurt → the same;
 * 8. easy → one small step up;
 * 9. fine twice in a row on this plan (said both times) → one small step up;
 *    fine once → the same.
 * A plan that cannot go lower gets more rest, or stays.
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
  const same = (reasons: AdviceReason[]): Advice => ({
    kind: 'same',
    plan,
    reasons,
  });
  if (answered.includes('hard')) {
    // Say what was short: a set, or the number of sets.
    const short = reached ? null : whatWasShort(plan, s.sets);
    const reasons: AdviceReason[] = short ? ['hard', short] : ['hard'];
    const down = short && short !== 'cameraShort' ? stepDown(plan) : null;
    if (down) return { kind: 'less', plan: down, reasons };
    const max = PLAN_LIMITS.restSec.max;
    if (plan.restSec >= max) return same(reasons);
    const restSec = Math.min(max, plan.restSec + REST_ADD_SEC);
    return { kind: 'moreRest', plan: { ...plan, restSec }, reasons };
  }
  if (s.end === 'early') return same(['early']);
  if (!reached) return same([whatWasShort(plan, s.sets)]);
  // The last set says most about what is left in the tank.
  if (!known(efforts)) return same(['unsure']);
  if (s.source === 'camera' && s.graded && s.assessed * 2 < s.counted) {
    const trial = s.sets.reduce((a, x) => a + (x.unjudged ?? 0), 0);
    const enough = (s.assessed + trial) * 2 >= s.counted;
    return same([enough ? 'unjudged' : 'notSeen']);
  }
  if (s.source === 'camera' && s.graded && s.goodForm * 2 < s.assessed)
    return same(['form']);
  // Without a camera only the pauses in the middle of a hold are known.
  const trouble =
    s.graded || s.source === 'manual' ? holdTrouble(s.sets) : null;
  if (trouble) return same([trouble]);
  const before = past[0];
  if (before?.end === 'discomfort') return same(['painBefore']);
  const up = stepUp(plan);
  const easy = answered.every((e) => e === 'easy');
  if (easy)
    return up
      ? { kind: 'more', plan: up, reasons: ['easy'] }
      : same(['easy', 'atTop']);
  if (
    before &&
    samePlan(before.plan, plan) &&
    before.reached &&
    known(before.efforts) &&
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
  /** The same for a hold, where the words of `reason` speak of reps. */
  holdReason: Partial<Record<AdviceReason, Localized>>;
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
    reasons: a.reasons.map(
      (r) => ((p?.holdSec != null && c.holdReason[r]) || c.reason[r])[locale]
    ),
  };
}
