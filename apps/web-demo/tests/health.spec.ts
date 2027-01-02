/**
 * R30: the health check before the first camera workout, the medical
 * disclaimer, and the terms and privacy pages (in the app and as static
 * files). The camera is Chromium's fake device; every `getUserMedia` call is
 * counted, so that "nothing started before the check" is seen, not assumed.
 */
import { expect, test, type Page } from '@playwright/test';
import { HEALTH_KEY, HEALTH_QUESTIONS } from '../src/lib/healthCheck';
import { passHealthCheck } from './health';
import { NetLog } from './net';

declare global {
  interface Window {
    __gum?: number;
  }
}

/** Counts camera requests; a day `daysAgo` as the last completed check. */
async function prepare(page: Page, daysAgo?: number) {
  await page.addInitScript((ago) => {
    window.__gum = 0;
    const media = navigator.mediaDevices;
    if (media) {
      const open = media.getUserMedia.bind(media);
      media.getUserMedia = (c) => {
        window.__gum!++;
        return open(c);
      };
    }
    // Only on the first load of the test: later loads keep what the page
    // itself wrote or deleted.
    if (ago !== null && !sessionStorage.getItem('test.seeded')) {
      sessionStorage.setItem('test.seeded', '1');
      const d = new Date(Date.now() - ago * 86_400_000);
      localStorage.setItem('gfe.health.v1', d.toISOString().slice(0, 10));
    }
  }, daysAgo ?? null);
}
const cameraCalls = (page: Page) => page.evaluate(() => window.__gum ?? 0);
const healthStored = (page: Page) =>
  page.evaluate((k) => localStorage.getItem(k), HEALTH_KEY);

test.use({ permissions: ['camera'] });

test('first camera workout: the check comes first, once', async ({ page }) => {
  await prepare(page);
  await page.goto('./#/train?go=1');
  // Every screen before the camera is as it was.
  await expect(page.getByTestId('setup')).toBeVisible();
  await expect(page.getByTestId('health-check')).toHaveCount(0);
  await page.getByTestId('setup-start').click();
  const check = page.getByTestId('health-check');
  await expect(check).toBeVisible();
  await expect(check).toHaveAttribute('role', 'dialog');
  // The focus is in the check, and what lies behind cannot be used.
  expect(
    await check.evaluate((el) => el.contains(document.activeElement))
  ).toBe(true);
  await expect(page.locator('header.top')).toHaveAttribute('inert', '');
  await expect(check.getByTestId('disclaimer')).toBeVisible();
  await expect(check.getByTestId('health-terms')).toHaveAttribute(
    'href',
    '#/terms'
  );
  await expect(check.getByTestId('health-privacy')).toHaveAttribute(
    'href',
    '#/privacy'
  );
  // Nothing answered: no way on, and the camera was not asked for.
  await expect(page.getByTestId('health-continue')).toBeDisabled();
  await expect(page.getByTestId('health-hint')).toHaveText(
    'Trả lời đủ 6 câu để tiếp tục.'
  );
  expect(await cameraCalls(page)).toBe(0);
  expect(await healthStored(page)).toBeNull();
  await passHealthCheck(page);
  // The same button's press goes on: the camera starts.
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  expect(await cameraCalls(page)).toBeGreaterThan(0);
  // Only the day is kept.
  expect(await healthStored(page)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const all = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  for (const q of HEALTH_QUESTIONS) expect(all).not.toContain(q);
  // The next camera workout starts without it.
  await page.goto('./#/train?go=1&again=1');
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('health-check')).toHaveCount(0);
});

test('a "yes" asks for a doctor first and a tick to go on', async ({
  page,
}) => {
  await prepare(page);
  await page.goto('./');
  // The one-tap camera workout: the check is the page, before the camera.
  await page.getByTestId('home-try5').click();
  await expect(page.getByTestId('health-check')).toBeVisible();
  await expect(page.getByTestId('guided')).toHaveCount(0);
  for (const q of HEALTH_QUESTIONS)
    await page
      .getByTestId(`health-${q}-${q === 'heart' ? 'yes' : 'no'}`)
      .check();
  const advice = page.getByTestId('health-advice');
  await expect(advice).toContainText(
    'Hãy nói chuyện với bác sĩ hoặc chuyên viên vật lý trị liệu'
  );
  await expect(page.getByTestId('health-continue')).toBeDisabled();
  await expect(page.getByTestId('health-hint')).toHaveText(
    'Đánh dấu ô xác nhận ở trên để tiếp tục.'
  );
  // Changing the answer to "no" and back asks for the tick again.
  await page.getByTestId('health-accept').check();
  await expect(page.getByTestId('health-continue')).toBeEnabled();
  await page.getByTestId('health-heart-no').check();
  await page.getByTestId('health-heart-yes').check();
  await expect(page.getByTestId('health-accept')).not.toBeChecked();
  await expect(page.getByTestId('health-continue')).toBeDisabled();
  expect(await cameraCalls(page)).toBe(0);
  expect(await healthStored(page)).toBeNull();
  await page.getByTestId('health-accept').check();
  await page.getByTestId('health-continue').click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    'precheck',
    { timeout: 120_000 }
  );
  // The answers, the "yes" included, are nowhere.
  expect(await healthStored(page)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }])
  );
  expect(stored).not.toMatch(/heart|dizzy|joints|pregnant|accept/);
});

test('going back starts nothing', async ({ page }) => {
  await prepare(page);
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  await page.getByTestId('health-back').click();
  await expect(page.getByTestId('health-check')).toHaveCount(0);
  await expect(page.getByTestId('setup')).toBeVisible();
  // Escape closes it too; the focus is back on the start button.
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('health-check')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('health-check')).toHaveCount(0);
  await expect(page.getByTestId('setup-start')).toBeFocused();
  // From the one-tap page: back home.
  await page.goto('./');
  await page.getByTestId('home-try5').click();
  await page.getByTestId('health-back').click();
  await expect(page.getByTestId('home')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await cameraCalls(page)).toBe(0);
  expect(await healthStored(page)).toBeNull();
});

test('the no-camera sample is never interrupted', async ({ page }) => {
  await prepare(page);
  await page.goto('./');
  await page.getByTestId('home-replay').click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    'precheck',
    { timeout: 15_000 }
  );
  await expect(page.getByTestId('health-check')).toHaveCount(0);
  // A replayed workout from its setup screen as well.
  await page.goto('./#/train?src=replay:squat-clean&exercise=squat&go=1');
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    'precheck',
    { timeout: 15_000 }
  );
  await expect(page.getByTestId('health-check')).toHaveCount(0);
  expect(await cameraCalls(page)).toBe(0);
  expect(await healthStored(page)).toBeNull();
});

test('asked again after 180 days, and after "delete all"', async ({ page }) => {
  await prepare(page, 181);
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  await passHealthCheck(page);
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  const today = await healthStored(page);
  expect(today).toBe(new Date().toISOString().slice(0, 10));
  await page.goto('./#/privacy');
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-yes').click();
  expect(await healthStored(page)).toBeNull();
  await page.goto('./#/train?go=1&after=delete');
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('health-check')).toBeVisible();
});

test('a check 10 days old still counts', async ({ page }) => {
  await prepare(page, 10);
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('health-check')).toHaveCount(0);
});

test('the check fits a 320×568 phone and every control is big enough', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await prepare(page);
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  const check = page.getByTestId('health-check');
  await expect(check).toBeVisible();
  const m = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    view: window.innerWidth,
    small: [
      ...document.querySelectorAll(
        '[data-testid=health-check] label, [data-testid=health-check] button'
      ),
    ]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.height < 44 || r.width < 44).length,
  }));
  expect(m.doc).toBeLessThanOrEqual(m.view);
  expect(m.small).toBe(0);
  // Every radio has its words as its name.
  await expect(
    page.getByRole('group', { name: /bệnh tim/ }).getByRole('radio', {
      name: 'Có',
    })
  ).toHaveCount(1);
  // Reachable by scrolling inside the check, to its last control.
  await page.getByTestId('health-back').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('health-back')).toBeInViewport();
  await passHealthCheck(page);
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
});

test('the check works from the keyboard alone', async ({ page }) => {
  await prepare(page);
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('health-check')).toBeVisible();
  // Into each group with Tab, "Không" with the arrow key.
  for (const q of HEALTH_QUESTIONS) {
    await page.keyboard.press('Tab');
    await expect(page.getByTestId(`health-${q}-yes`)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId(`health-${q}-no`)).toBeChecked();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('health-continue')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
});

test('home: the disclaimer line and the links', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('disclaimer-short')).toContainText(
    'không phải thiết bị y tế'
  );
  await expect(page.getByTestId('disclaimer-terms')).toHaveAttribute(
    'href',
    '#/terms'
  );
  const foot = page.locator('footer .footLinks');
  await expect(foot.getByRole('link', { name: 'Điều khoản' })).toHaveAttribute(
    'href',
    '#/terms'
  );
  await expect(foot.getByRole('link', { name: 'Riêng tư' })).toHaveAttribute(
    'href',
    '#/privacy'
  );
  // A link's language is read when the page loads, not on a hash change.
  await page.goto('./#/?lang=en');
  await page.reload();
  await expect(page.getByTestId('disclaimer-short')).toContainText(
    'not a medical device'
  );
});

for (const [lang, terms, privacy] of [
  ['vi', 'Điều khoản sử dụng', 'Chính sách riêng tư'],
  ['en', 'Terms of use', 'Privacy policy'],
] as const) {
  test(`terms and privacy pages in ${lang}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`./#/terms?lang=${lang}`);
    const t = page.getByTestId('terms');
    await expect(t.getByRole('heading', { level: 2 })).toHaveText(terms);
    await expect(t.getByTestId('disclaimer')).toBeVisible();
    await expect(t.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
      'href',
      'https://github.com/vansyson1308/gym-for-everyone/issues'
    );
    await expect(t.locator('a[href="#/sources"]')).toHaveCount(1);
    await expect(t.locator('a[href="#/privacy"]')).toHaveCount(1);
    await page.goto(`./#/privacy?lang=${lang}`);
    const p = page.getByTestId('privacy');
    await expect(p.getByRole('heading', { level: 2 })).toHaveText(privacy);
    await expect(p.getByTestId('disclaimer')).toBeVisible();
    await expect(p.getByTestId('delete-all')).toBeVisible();
    await expect(p.locator('a[href="#/terms"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test.describe('static copies', () => {
  test.use({ serviceWorkers: 'block' });
  for (const [file, vi, en] of [
    ['privacy.html', 'Chính sách riêng tư', 'Privacy policy'],
    ['terms.html', 'Điều khoản sử dụng', 'Terms of use'],
  ] as const) {
    test(`${file}: both languages, nothing loaded`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext();
      const net = new NetLog(new URL(baseURL!).origin);
      await net.attach(context);
      const page = await context.newPage();
      await page.goto(`./${file}`);
      await expect(page.locator('section[lang=vi] h1')).toHaveText(vi);
      await expect(page.locator('section[lang=en] h1')).toHaveText(en);
      await expect(page.locator('section[lang=en] .note')).toContainText(
        'not a medical device'
      );
      // One request: the file itself (a browser's own favicon aside).
      const paths = net.entries
        .map((e) => new URL(e.url).pathname)
        .filter((p) => !p.endsWith('/favicon.ico'));
      expect(paths).toEqual([expect.stringMatching(new RegExp(`/${file}$`))]);
      expect(net.outside()).toEqual([]);
      // The links: the app, the other page, and the issues page.
      await expect(page.locator('a[href="./"]')).toHaveCount(1);
      await context.close();
    });
  }
});
