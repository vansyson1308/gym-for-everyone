/** Workouts and a full device, written into the page from outside. */
import type { Page } from '@playwright/test';

export type Row = Record<string, unknown>;
export const PLAN = { sets: 2, reps: 10, holdSec: null, restSec: 60 };
/** One kept workout, as the page itself writes it. */
export const kept = (daysAgo: number, over: Row = {}): Row => {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const set = {
    counted: 10,
    assessed: 10,
    goodForm: 10,
    heldMs: null,
    durationMs: 30_000,
    source: 'camera',
    effort: 'easy',
    restMs: null,
  };
  return {
    id: `${date}#squat`,
    date,
    exercise: 'squat',
    source: 'camera',
    end: 'done',
    plan: PLAN,
    sets: [set, set],
    ...over,
  };
};
export async function put(page: Page, workouts: Row[], version = 2) {
  await page.evaluate(
    (rows) => {
      localStorage.setItem('gfe.history.keep', 'yes');
      for (const w of rows)
        localStorage.setItem(`gfe.workout.${w.id}`, JSON.stringify(w));
    },
    workouts.map((w): Row => ({ version, ...w }))
  );
  await page.reload();
}
/** From now on the browser has no room for this page. */
export const noRoom = (page: Page) =>
  page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === window.localStorage)
        throw new DOMException('full', 'QuotaExceededError');
      write.call(this, k, v);
    };
  });
