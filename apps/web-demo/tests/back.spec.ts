/**
 * "Back" into a page the browser kept as it was left (R23, found by an
 * independent review): it was read before a later page of the same tab wrote
 * that something hurt. Playwright switches that cache off; here it is on.
 */
import { chromium, expect, test, type Page } from '@playwright/test';

const EASY = {
  counted: 16,
  assessed: null,
  goodForm: null,
  heldMs: null,
  durationMs: 40_000,
  source: 'manual',
  effort: 'easy',
  restMs: null,
};

/** Goes back until the first page is on screen again, cached or not. */
async function backToFirst(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const { entries, currentIndex } = await cdp.send('Page.getNavigationHistory');
  await cdp.detach();
  const voice = entries.findIndex((e) => e.url.includes('voice.html'));
  await page.evaluate((n) => history.go(n), voice - 1 - currentIndex);
}

test('pain told on a later page is known on the page "Back" shows', async ({
  baseURL,
}) => {
  const browser = await chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  try {
    const page = await (await browser.newContext({ baseURL })).newPage();
    await page.goto('./#/train?exercise=squat');
    await page.evaluate((set) => {
      const date = new Date(Date.now() - 86_400_000).toISOString();
      localStorage.setItem('gfe.history.keep', 'no');
      localStorage.setItem(
        `gfe.workout.${date}#squat`,
        JSON.stringify({
          version: 2,
          id: `${date}#squat`,
          date,
          exercise: 'squat',
          source: 'manual',
          end: 'done',
          plan: { sets: 4, reps: 16, holdSec: null, restSec: 45 },
          sets: [set, set, set, set],
        })
      );
    }, EASY);
    await page.reload();
    const advice = page.getByTestId('advice');
    await expect(advice).toHaveAttribute('data-kind', 'more');
    await page.evaluate(() => Object.assign(window, { first: true }));

    await page.goto('./voice.html');
    await page.goto('./#/train?exercise=squat&mode=manual&go=1');
    await expect(page.getByTestId('manual')).toHaveAttribute(
      'data-step',
      'set',
      { timeout: 10_000 }
    );
    await page.getByTestId('pause-button').click();
    await page.getByTestId('discomfort').click();
    await expect(page.getByTestId('discomfort-card')).toBeVisible();

    await backToFirst(page);
    // The very page of before, not a new one: else this proves nothing.
    await expect
      .poll(() => page.evaluate(() => 'first' in window).catch(() => false))
      .toBe(true);
    await expect(advice).toHaveAttribute('data-kind', 'rest');
    await expect(page.getByTestId('advice-use')).toHaveCount(0);
    // Nor does the next workout there write over it. (Playwright's own
    // navigation waits for events that such a page does not send.)
    const go = (hash: string) =>
      page.evaluate((h) => {
        location.hash = h;
      }, hash);
    await go('#/train?exercise=squat&mode=manual&reps=5&go=1');
    await expect(page.getByTestId('manual')).toHaveAttribute(
      'data-step',
      'set',
      { timeout: 10_000 }
    );
    await page.getByTestId('finish-set').click();
    await page.getByTestId('manual-save').click();
    await go('#/train?exercise=squat');
    await expect(advice).toHaveAttribute('data-kind', 'rest');
    // And it is written down, not only remembered by this page.
    const draft = await page.evaluate(() =>
      sessionStorage.getItem('gfe.draft.v1')
    );
    expect(draft).toContain('discomfort');
  } finally {
    await browser.close();
  }
});
