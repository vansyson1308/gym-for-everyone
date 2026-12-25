/**
 * Something hurts in one tab, and its workout is then taken out of the
 * history there. The other open tab must not go back to the heavy plan, also
 * when it did not look in between (QC-R23 M2): it showed another page, it was
 * asleep, it had been left and came "Back", or the browser loaded it anew.
 */
import { chromium, expect, test, type Page } from '@playwright/test';
import { backBefore, stored } from './drive';
import { kept, noRoom, PLAN, put } from './rows';

const HEAVY = { ...PLAN, sets: 3, reps: 15 };
const TRAIN = './#/train?exercise=squat';
const reps = (page: Page) => page.getByTestId('plan-reps').locator('output');
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h;
  }, hash);
const lifecycle = async (page: Page, state: 'frozen' | 'active') => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setWebLifecycleState', { state });
  await cdp.detach();
};

/** What the other tab does while it does not look, and how it looks again. */
const WAYS: Record<
  string,
  { away: (p: Page) => Promise<unknown>; back: (p: Page) => Promise<unknown> }
> = {
  'shows another page': {
    away: (p) => go(p, '#/privacy'),
    back: (p) => go(p, '#/train?exercise=squat'),
  },
  'is asleep': {
    away: (p) => lifecycle(p, 'frozen'),
    back: (p) => lifecycle(p, 'active'),
  },
  'was left, and comes back': {
    away: (p) => p.goto('./voice.html'),
    back: (p) => backBefore(p, 'voice.html'),
  },
  'is loaded anew': {
    away: (p) => p.goto('about:blank'),
    back: (p) => p.goto(TRAIN),
  },
};

for (const [way, { away, back }] of Object.entries(WAYS))
  for (const room of [true, false])
    test(`pain, then not kept: the other tab ${way}${room ? '' : ', the device full'}`, async ({
      baseURL,
    }) => {
      const browser = await chromium.launch({
        channel: 'chromium',
        ignoreDefaultArgs: ['--disable-back-forward-cache'],
      });
      try {
        const context = await browser.newContext({ baseURL });
        const page = await context.newPage();
        await page.goto('./#/history');
        await put(page, [kept(1, { plan: HEAVY })]);
        const other = await context.newPage();
        await other.goto(TRAIN);
        await expect(reps(other)).toHaveText('15');
        await away(other);

        await page.goto(`${TRAIN}&mode=manual&sets=2&reps=15&go=1`);
        await expect(page.getByTestId('manual')).toHaveAttribute(
          'data-step',
          'set',
          { timeout: 10_000 }
        );
        await page.getByTestId('finish-set').click();
        await page.getByTestId('manual-save').click();
        await expect(page.getByTestId('manual')).toHaveAttribute(
          'data-step',
          'rest'
        );
        if (!room) await noRoom(page);
        await page.getByTestId('stop').click();
        await page.getByTestId('discomfort').click();
        await expect(page.getByTestId('keep-result')).toHaveAttribute(
          'data-result',
          room ? 'saved' : 'full'
        );
        await page.getByTestId('history-keep').uncheck();
        await expect
          .poll(async () =>
            (await stored(page)).filter((k) => k.startsWith('gfe.workout.'))
          )
          .toHaveLength(1);

        await back(other);
        await expect(reps(other)).toHaveText('10');
        // Written down there: a reload does not lose it.
        await other.reload();
        await expect(reps(other)).toHaveText('10');
        await expect(other.getByTestId('draft')).toHaveCount(0);
      } finally {
        await browser.close();
      }
    });

test('everything deleted while a tab was away: it brings no pain back', async ({
  context,
}) => {
  const page = await context.newPage();
  await page.goto('./#/history');
  // Pain that was kept and then not, as the tests above leave it.
  await put(page, [kept(1, { end: 'discomfort' })]);
  await page.goto(TRAIN);
  await page.reload();
  const other = await context.newPage();
  await other.goto('./#/history');
  const w = (await stored(other)).find((k) => k.startsWith('gfe.workout.'))!;
  await other.evaluate((k) => localStorage.removeItem(k), w);
  const remembers = (p: Page) =>
    p.evaluate(() =>
      Object.values({ ...sessionStorage }).some((v) => v.includes('discomfort'))
    );
  await expect.poll(() => remembers(page)).toBe(true);

  await page.goto('about:blank');
  await other.goto('./#/privacy');
  await other.getByTestId('delete-all').click();
  await other.getByTestId('delete-all-yes').click();
  await expect.poll(() => remembers(other)).toBe(false);

  await page.goto(TRAIN);
  await expect(reps(page)).toHaveText('10');
  await expect.poll(() => remembers(page)).toBe(false);
  // Nor does a new tab hear of it.
  const late = await context.newPage();
  await late.goto(TRAIN);
  await expect(reps(late)).toHaveText('10');
  expect(await remembers(late)).toBe(false);
  expect(await remembers(other)).toBe(false);
});
