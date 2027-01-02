/**
 * R14-web MS-17: one tap to counting ("Thử ngay 5 squat"), challenge links
 * and the install offer.
 *
 * Tap → first number on the screen is timed with the fake camera that
 * replays joint data (`src=replay:squat-clean`, real time, nothing driven):
 * it covers the page's own path (route, sound unlock, precheck, 3-2-1,
 * counting). R15-web (ADR-0020, checklist E5): the first number is rep 1,
 * and it must be on the screen at most 0.3 s after rep 1 of that clip ends.
 * Tap → camera precheck is timed on Chromium's fake camera device (model
 * load and GPU/CPU pick included; no person in that picture, so no rep).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { passHealthCheck } from './health';
import { OUT_DIR } from './paths';

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** scripts/moments.ts: when rep 1 of the replayed set ends (clip time). */
const FIRST_REP = (
  JSON.parse(readFileSync(path.join(OUT_DIR, 'moments.json'), 'utf8')) as {
    firstRep: { set: string; at: number; repEndMs: number };
  }
).firstRep;
/** E5: the first number may come this long after rep 1 ends. */
const E5_SLACK_MS = 300;

const timings: Record<string, unknown> = {};

test.afterAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    path.join(OUT_DIR, 'tap-to-rep.json'),
    JSON.stringify(timings, null, 2) + '\n'
  );
});

test('one tap to the first number: rep 1, as soon as it ends (replayed joints)', async ({
  page,
}) => {
  expect(FIRST_REP.set).toBe('squat-clean');
  const runs: Array<{
    precheck: number;
    set: number;
    firstCount: number;
    /** From "go" (the clip starts) to the first number on the screen. */
    goToFirstCount: number;
    firstNumber: string;
  }> = [];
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
    // The count starts at 0 and the first number to appear is 1.
    await expect(page.getByTestId('count')).toHaveText('0/5');
    await page.waitForFunction(
      () => window.__gfeFirstCount !== undefined,
      null,
      { timeout: 20_000 }
    );
    const firstNumber = (await page.getByTestId('count').textContent()) ?? '';
    const t = await page.evaluate(() => ({
      firstCount: window.__gfeFirstCount! - window.__gfeTap!,
      goToFirstCount: window.__gfeFirstCount! - window.__gfeGo!,
    }));
    // The one-tap workout is 5 squats, one set.
    await expect(page.getByTestId('set-label')).toHaveText('Hiệp 1/1');
    runs.push({
      precheck: Math.round(precheck),
      set: Math.round(set),
      firstCount: Math.round(t.firstCount),
      goToFirstCount: Math.round(t.goToFirstCount),
      firstNumber,
    });
  }
  const med = {
    precheck: median(runs.map((r) => r.precheck)),
    set: median(runs.map((r) => r.set)),
    firstCount: median(runs.map((r) => r.firstCount)),
    goToFirstCount: median(runs.map((r) => r.goToFirstCount)),
  };
  timings.replay = {
    runs,
    medianMs: med,
    e5: {
      rep1EndsMs: FIRST_REP.repEndMs,
      limitMs: FIRST_REP.repEndMs + E5_SLACK_MS,
      medianGoToFirstCountMs: med.goToFirstCount,
      medianAfterRep1EndMs: med.goToFirstCount - FIRST_REP.repEndMs,
    },
  };
  console.log(JSON.stringify(timings.replay));
  // The first number is rep 1 (not 2 or 3: the set opens later, ADR-0010).
  for (const r of runs) expect(r.firstNumber).toBe('1/5');
  // E5: on the screen at most 0.3 s after rep 1 of the clip ends, and never
  // before it ends.
  expect(med.goToFirstCount).toBeGreaterThanOrEqual(FIRST_REP.repEndMs);
  expect(med.goToFirstCount).toBeLessThanOrEqual(
    FIRST_REP.repEndMs + E5_SLACK_MS
  );
});

test('one tap to the camera precheck (fake camera device)', async ({
  browser,
}) => {
  const context = await browser.newContext({ permissions: ['camera'] });
  // Timed for someone who completed the health check before (R30: asked
  // before the first camera workout, tests/health.spec.ts); the model still
  // loads for the first time.
  await context.addInitScript(() =>
    localStorage.setItem('gfe.health.v1', new Date().toISOString().slice(0, 10))
  );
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
  // The first camera workout asks the health check first (R30).
  await passHealthCheck(page);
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
