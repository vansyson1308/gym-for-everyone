/**
 * R14-web MS-17: one tap to counting ("Thử ngay 5 squat"), challenge links
 * and the install offer.
 *
 * Tap → first counted rep is timed with the fake camera that replays joint
 * data (`src=replay:squat-clean`, real time, nothing driven): it covers the
 * page's own path (route, sound unlock, precheck, 3-2-1, counting). Tap →
 * camera precheck is timed on Chromium's fake camera device (model load
 * and GPU/CPU pick included; no person in that picture, so no rep).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { OUT_DIR } from './paths';

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

const timings: Record<string, unknown> = {};

test.afterAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    path.join(OUT_DIR, 'tap-to-rep.json'),
    JSON.stringify(timings, null, 2) + '\n'
  );
});

test('one tap to the first counted rep (replayed joints)', async ({ page }) => {
  const runs: Array<{ precheck: number; set: number; firstRep: number }> = [];
  for (let i = 0; i < 5; i++) {
    await page.goto('./#/?src=replay:squat-clean');
    await expect(page.getByTestId('home-try5')).toBeVisible();
    await page.getByTestId('home-try5').click();
    await expect(page.getByTestId('guided')).toHaveAttribute(
      'data-step',
      'precheck',
      { timeout: 10_000 }
    );
    const precheck = await page.evaluate(
      () => performance.now() - window.__gfeTap!
    );
    await expect(page.getByTestId('guided')).toHaveAttribute(
      'data-step',
      'set',
      { timeout: 15_000 }
    );
    const set = await page.evaluate(() => performance.now() - window.__gfeTap!);
    await page.waitForFunction(() => window.__gfeFirstRep !== undefined, null, {
      timeout: 20_000,
    });
    const firstRep = await page.evaluate(
      () => window.__gfeFirstRep! - window.__gfeTap!
    );
    // The one-tap workout is 5 squats, one set.
    await expect(page.getByTestId('set-label')).toHaveText('Hiệp 1/1');
    runs.push({
      precheck: Math.round(precheck),
      set: Math.round(set),
      firstRep: Math.round(firstRep),
    });
  }
  timings.replay = {
    runs,
    medianMs: {
      precheck: median(runs.map((r) => r.precheck)),
      set: median(runs.map((r) => r.set)),
      firstRep: median(runs.map((r) => r.firstRep)),
    },
  };
  console.log(JSON.stringify(timings.replay));
  expect(median(runs.map((r) => r.firstRep))).toBeLessThan(15_000);
});

test('one tap to the camera precheck (fake camera device)', async ({
  browser,
}) => {
  const context = await browser.newContext({ permissions: ['camera'] });
  const page = await context.newPage();
  await page.goto('./');
  await page.getByTestId('home-try5').click();
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  const ms = await page.evaluate(() => performance.now() - window.__gfeTap!);
  timings.camera = {
    tapToPrecheckMs: Math.round(ms),
    note: 'headless Chromium, fake camera device, first load of the model',
  };
  console.log(JSON.stringify(timings.camera));
  await context.close();
});

test('challenge link: shows the challenge and starts that workout', async ({
  page,
}) => {
  await page.goto('./?c=squat-20x1');
  const card = page.getByTestId('challenge');
  await expect(card.getByRole('heading')).toHaveText('Thử thách 20 squat');
  await page.getByTestId('challenge-start').click();
  await expect(page.getByTestId('setup')).toBeVisible();
  // The plan is the challenge's: 20 reps, one set (shown on the run).
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    'precheck',
    { timeout: 120_000 }
  );
  expect(page.url()).toContain('reps=20');
  expect(page.url()).toContain('sets=1');
  expect(page.url()).toContain('c=squat-20x1');
});

test('challenge link: anything else is ignored', async ({ page }) => {
  for (const c of [
    'squat-500x1',
    'dance-10x1',
    'squat-20x1%26name%3DAn',
    '%3Cscript%3E',
  ]) {
    await page.goto(`./?c=${c}`);
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId('challenge')).toHaveCount(0);
  }
});

test('install offer: after the first workout, once, with a no', async ({
  page,
}) => {
  const fakeEvent = () =>
    page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(e, {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(e);
    });
  const workout = async (reps: number) => {
    await page.goto(
      `./#/train?src=replay:squat-clean&exercise=squat&reps=${reps}&sets=1&drive=1&go=1`
    );
    await page.getByTestId('setup-start').click();
    await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
    for (let t = 500; t < 120_000; t += 500) {
      await page.evaluate((ms) => window.__gfeSeek!(ms), t);
      const s = await page.getByTestId('guided').getAttribute('data-step');
      if (s === 'summary') return;
    }
    throw new Error('no summary');
  };
  await page.goto('./');
  await fakeEvent();
  // Not before a finished workout.
  await expect(page.getByTestId('install-prompt')).toHaveCount(0);
  await workout(3);
  await expect(page.getByTestId('install-prompt')).toBeVisible();
  await page.getByTestId('install-no').click();
  await expect(page.getByTestId('install-prompt')).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem('gfe.install.v1'))
  ).toBe('later');
  // Answered: not offered again, even with a new install event.
  await fakeEvent();
  await workout(4);
  await expect(page.getByTestId('workout-summary')).toBeVisible();
  await expect(page.getByTestId('install-prompt')).toHaveCount(0);
});
