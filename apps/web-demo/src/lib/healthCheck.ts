/**
 * The health check before the first camera workout (R30). What it keeps on
 * the device is the day it was completed, nothing else: the answers are
 * health data (sensitive personal data under Vietnam's personal data law)
 * and never leave the screen that asks them. After 180 days it is asked
 * again. The key begins with `gfe.`, so "delete all your data"
 * (`localData.clearAll`) removes it with the rest.
 */
export const HEALTH_KEY = 'gfe.health.v1';
/** Asked again after this many days. */
export const HEALTH_VALID_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The six yes/no questions, in the order they are asked. */
export const HEALTH_QUESTIONS = [
  'heart',
  'dizzy',
  'joints',
  'condition',
  'pregnant',
  'recent',
] as const;
export type HealthQuestion = (typeof HEALTH_QUESTIONS)[number];
/** Held in the screen's memory only; `undefined` is not answered yet. */
export type HealthAnswers = Partial<Record<HealthQuestion, boolean>>;

export const allAnswered = (a: HealthAnswers): boolean =>
  HEALTH_QUESTIONS.every((q) => typeof a[q] === 'boolean');
export const anyYes = (a: HealthAnswers): boolean =>
  HEALTH_QUESTIONS.some((q) => a[q] === true);
/**
 * Every question answered; after any "yes", only with the tick that says
 * the person understood and takes responsibility.
 */
export const mayContinue = (a: HealthAnswers, accepted: boolean): boolean =>
  allAnswered(a) && (!anyYes(a) || accepted);

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` (UTC) of a time. */
export const dayOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10);

export function createHealthCheck(
  local: () => Store | null,
  now: () => number = Date.now
) {
  const read = (): string | null => {
    try {
      const v = local()?.getItem(HEALTH_KEY) ?? null;
      return v !== null && DAY.test(v) && !Number.isNaN(Date.parse(v))
        ? v
        : null;
    } catch {
      return null;
    }
  };
  return {
    /** The day the check was completed, if it is on this device. */
    checkedOn: read,
    /**
     * Completed less than 180 days ago. A day later than tomorrow (a clock
     * set back since) does not count: better asked once more.
     */
    isCurrent(): boolean {
      const day = read();
      if (day === null) return false;
      const age = now() - Date.parse(day);
      return age > -DAY_MS && age < HEALTH_VALID_DAYS * DAY_MS;
    },
    /**
     * Writes today's date: the only thing kept. It takes no answers, so
     * none can be written. False when the browser does not keep it.
     */
    markDone(): boolean {
      try {
        const s = local();
        if (!s) return false;
        const day = dayOf(now());
        s.setItem(HEALTH_KEY, day);
        return s.getItem(HEALTH_KEY) === day;
      } catch {
        return false;
      }
    },
  };
}

export const healthCheck = createHealthCheck(() =>
  typeof localStorage === 'undefined' ? null : localStorage
);
