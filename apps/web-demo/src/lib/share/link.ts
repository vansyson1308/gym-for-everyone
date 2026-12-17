/**
 * Challenge links (R14-web, MS-17 b): `?c=<exercise>-<reps>x<sets>`, e.g.
 * `?c=squat-20x1`. The link carries the exercise, the reps (or seconds for
 * a hold) and the sets, nothing else: no name, no score, no id. Anything
 * that does not parse, or is out of range, is ignored (the home page shows).
 */
import type { ExerciseDef } from '@gfe/core';
import { PLAN_LIMITS } from '@gfe/session';

/** Where the demo is published (printed on result cards). */
export const DEMO_URL = 'https://vansyson1308.github.io/gym-for-everyone/';

export type Challenge = {
  exercise: string;
  /** Reps per set, or seconds per set for a hold exercise. */
  amount: number;
  sets: number;
};

/** The workout plan's own limits: a challenge is a plan a person can pick. */
export const CHALLENGE_LIMITS = {
  rep: PLAN_LIMITS.reps,
  hold: PLAN_LIMITS.holdSec,
  sets: PLAN_LIMITS.sets,
} as const;

const PATTERN = /^([a-z][a-z0-9-]{1,30})-(\d{1,3})x(\d)$/;

/**
 * Parses a `c` value against the known exercises. Returns null for an
 * unknown exercise or a number out of range.
 */
export function parseChallenge(
  c: string | null | undefined,
  exercises: Readonly<Record<string, Pick<ExerciseDef, 'mode'>>>
): Challenge | null {
  if (!c || c.length > 40) return null;
  const m = PATTERN.exec(c.trim().toLowerCase());
  if (!m) return null;
  const [, exercise, a, s] = m;
  const def = Object.prototype.hasOwnProperty.call(exercises, exercise!)
    ? exercises[exercise!]
    : undefined;
  if (!def) return null;
  const amount = Number(a);
  const sets = Number(s);
  const lim = CHALLENGE_LIMITS[def.mode];
  if (amount < lim.min || amount > lim.max) return null;
  if (sets < CHALLENGE_LIMITS.sets.min || sets > CHALLENGE_LIMITS.sets.max)
    return null;
  return { exercise: exercise!, amount, sets };
}

export function challengeCode(c: Challenge): string {
  return `${c.exercise}-${c.amount}x${c.sets}`;
}

/** The full link: the demo page with `?c=` (nothing else). */
export function challengeUrl(c: Challenge, base = DEMO_URL): string {
  return `${base}?c=${challengeCode(c)}`;
}

/** The guided workout that runs a challenge (hash route of the app). */
export function challengeHash(c: Challenge, mode: 'rep' | 'hold'): string {
  const amount = mode === 'hold' ? `hold=${c.amount}` : `reps=${c.amount}`;
  return `#/train?exercise=${c.exercise}&${amount}&sets=${c.sets}&go=1&c=${challengeCode(c)}`;
}

/** "20 squat", "30 giây plank", "10 hít đất × 3" (the `{what}` slot). */
export function challengeWhat(
  c: Challenge,
  name: string,
  mode: 'rep' | 'hold',
  locale: 'vi' | 'en'
): string {
  const n = name.charAt(0).toLowerCase() + name.slice(1);
  const unit = mode === 'hold' ? (locale === 'vi' ? ' giây' : ' s') : '';
  const sets = c.sets > 1 ? ` × ${c.sets}` : '';
  return `${c.amount}${unit} ${n}${sets}`;
}
