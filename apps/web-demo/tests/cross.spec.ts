/**
 * R13 MS-11 f: the parts that need no camera, in Chromium, WebKit and
 * Firefox at a phone and a desktop size (playwright.config.ts projects).
 * The guided session runs on the fake camera: a preview set's joint data
 * fed as frames (`src=replay:<set>`), on a script clock (`drive=1`).
 * WebKit here is the Safari engine on Linux, an approximation of iPhone
 * Safari, not the same browser.
 */
import { mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { passHealthCheck } from './health';
import { OUT_DIR } from './paths';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
  }
}

async function step(page: Page): Promise<string | null> {
  return page.getByTestId('guided').getAttribute('data-step');
}

/** Drives the script clock until the step is `want` (or fails). */
async function driveTo(page: Page, want: string, from = 0, limit = 180_000) {
  let t = from;
  while (t < limit) {
    t += 250;
    await page.evaluate((ms) => window.__gfeSeek!(ms), t);
    if ((await step(page)) === want) return t;
  }
  throw new Error(`never reached ${want}; last step ${await step(page)}`);
}

async function noSideScroll(page: Page) {
  const w = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    view: window.innerWidth,
  }));
  expect(w.doc).toBeLessThanOrEqual(w.view);
}

test('home: every way in, no sideways scroll', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.getByTestId('home')).toBeVisible();
  for (const id of [
    'home-try5',
    'home-lesson',
    'home-train',
    'home-replay',
    'home-preview',
    'home-video',
  ])
    await expect(page.getByTestId(id)).toBeVisible();
  // The tagline is whole: no "…", at most two lines.
  const tag = await page.locator('.tagline').evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      overflow: cs.textOverflow,
      clipped: el.scrollWidth > el.clientWidth + 1,
      lines: el.getBoundingClientRect().height / parseFloat(cs.lineHeight),
    };
  });
  expect(tag.overflow).not.toBe('ellipsis');
  expect(tag.clipped).toBe(false);
  expect(tag.lines).toBeLessThanOrEqual(2.05);
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('one tap sample is visible without a camera or a saved workout', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    // A visitor who cannot (or will not) give camera permission.
    (window as Window & { sampleCameraCalls?: number }).sampleCameraCalls = 0;
    if (navigator.mediaDevices) {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          (window as Window & { sampleCameraCalls?: number })
            .sampleCameraCalls!++;
          throw new DOMException('Camera declined', 'NotAllowedError');
        },
      });
    }
  });
  await page.goto('./');
  await expect(page.getByTestId('home-try5')).toHaveAttribute(
    'href',
    '#/train?exercise=squat&reps=5&sets=1&quick=1'
  );
  const sample = page.getByTestId('home-replay');
  await expect(sample).toBeInViewport({ ratio: 0.85 });
  await expect(sample).toContainText('không cần camera');
  await expect(sample).toContainText('Không lưu');
  // A sample is not the first completed personal workout for the offer.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(e, {
      prompt: async () => undefined,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(e);
  });
  await sample.click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    'precheck',
    { timeout: 15_000 }
  );
  await expect(page.getByTestId('setup-start')).toHaveCount(0);
  await expect(page.getByTestId('avatar-role')).toHaveText('Phát lại');
  await expect(page.getByTestId('guided')).toHaveAttribute('data-step', 'set', {
    timeout: 20_000,
  });
  await expect(page.getByTestId('set-label')).toHaveText('Hiệp 1/1');
  await noSideScroll(page);
  await expect(page.getByTestId('workout-summary')).toHaveAttribute(
    'data-end',
    'done',
    { timeout: 60_000 }
  );
  await expect(page.getByTestId('workout-counted')).toHaveText('5 rep');
  await expect(page.getByTestId('sample-note')).toContainText(
    'không phải của bạn'
  );
  for (const id of [
    'history-keep',
    'advice',
    'share-panel',
    'effort',
    'install-prompt',
  ])
    await expect(page.getByTestId(id)).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as Window & { sampleCameraCalls?: number }).sampleCameraCalls
    )
  ).toBe(0);
  expect(
    await page.evaluate(() =>
      [localStorage, sessionStorage].flatMap((s) =>
        Object.keys(s).filter((k) =>
          /^gfe\.(workout|draft|history|install)\./.test(k)
        )
      )
    )
  ).toEqual([]);
  await page.reload();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await expect(page.getByTestId('guided')).toHaveCount(0);
  await page.goto('./');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByTestId('home-replay')).toContainText(
    'without a camera'
  );
  await expect(page.getByTestId('home-replay')).toContainText('Not saved');
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('a link followed right after the first paint is not lost', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      if (!document.querySelector('#root')?.firstChild) return;
      seen.disconnect();
      window.location.hash = '#/history';
    });
    seen.observe(document, { childList: true, subtree: true });
  });
  await page.goto('./');
  await expect(page.getByTestId('history')).toBeVisible();
});

test('preview: a whole set ends in two separate numbers', async ({ page }) => {
  await page.goto('./#/preview?set=pushup-hips&at=999999');
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('counted')).toHaveText(/^\d+ rep/);
  await expect(page.getByTestId('good-form')).toHaveText(/^\d+ trong \d+/);
  await noSideScroll(page);
});

test('guided session on the fake camera: 2 sets, rest, summary', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(
    './#/train?src=replay:squat-clean&exercise=squat&reps=4&rest=15&drive=1'
  );
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await noSideScroll(page);
  // Every control on the choose screen is at least 48 px tall.
  const small = await page
    .locator('[data-testid=train-choose] button')
    .evaluateAll(
      (els) =>
        els
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.height < 47.5 || r.width < 47.5).length
    );
  expect(small).toBe(0);
  await page.getByTestId('train-next').click();
  await expect(page.getByTestId('setup-sentence')).toContainText('2,5 m');
  await page.getByTestId('setup-start').click();
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  // The camera opens asynchronously ('starting' first); WebKit can be slower.
  await expect.poll(() => step(page), { timeout: 15_000 }).toBe('precheck');
  await expect(page.getByTestId('precheck')).toBeVisible();
  let t = await driveTo(page, 'countdown');
  await expect(page.getByTestId('countdown')).toHaveText(/[1-3]/);
  t = await driveTo(page, 'set', t);
  await expect(page.getByTestId('set-label')).toHaveText('Hiệp 1/2');
  await expect(page.getByTestId('count')).toBeVisible();
  t = await driveTo(page, 'rest', t);
  await expect(page.getByTestId('rest-clock')).toBeVisible();
  t = await driveTo(page, 'set', t);
  await expect(page.getByTestId('set-label')).toHaveText('Hiệp 2/2');
  await driveTo(page, 'summary', t);
  await expect(page.getByTestId('workout-counted')).toHaveText('8 rep');
  await expect(page.getByTestId('workout-per-set')).toHaveText(
    'Hiệp 1/2: 4 trong 4 · Hiệp 2/2: 4 trong 4'
  );
  await noSideScroll(page);
  // History is off until asked for; on, it stays in this browser; delete works.
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.getByTestId('history-keep').check();
  // The workout, and the choice to keep the next ones (R21, ADR-0035).
  const keys = await page.evaluate(() => Object.keys(localStorage).sort());
  expect(keys).toEqual([
    'gfe.history.keep',
    expect.stringMatching(/^gfe\.workout\.\d{4}-.*Z#squat$/),
  ]);
  await page.getByTestId('change').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await page.getByTestId('history-all').click();
  await page.getByTestId('history-delete').click();
  await page.getByTestId('history-delete-yes').click();
  await expect(page.getByTestId('history-empty')).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(errors).toEqual([]);
});

/** One short workout on the fake camera, to its summary (script clock). */
async function shortWorkout(page: Page, tag: string) {
  await page.goto(
    `./#/train?src=replay:squat-clean&exercise=squat&reps=3&sets=1&drive=1&go=1&case=${tag}`
  );
  await page.getByTestId('setup-start').click();
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  await expect.poll(() => step(page), { timeout: 15_000 }).toBe('precheck');
  await driveTo(page, 'summary');
  await expect(page.getByTestId('workout-summary')).toBeVisible();
}

/**
 * R15-web E10 (ADR-0020): iPhone and iPad Safari have no
 * `beforeinstallprompt`. After the first finished workout they get the
 * written steps, once, with a button to dismiss them; never when the page
 * already runs from the home screen. The browser is told by its user agent
 * (the `webkit-phone` project is Playwright's iPhone 13: WebKit with the
 * iPhone user agent, an approximation of the real Safari).
 */
test('install steps for iPhone Safari: Share → Add to Home Screen, once', async ({
  page,
}) => {
  await page.goto('./');
  const env = await page.evaluate(() => ({
    ua: navigator.userAgent,
    touch: navigator.maxTouchPoints,
    hasEvent: 'onbeforeinstallprompt' in window,
  }));
  const ios =
    (/iPhone|iPad|iPod/.test(env.ua) ||
      (/Macintosh/.test(env.ua) && env.touch > 1)) &&
    !/CriOS|FxiOS|EdgiOS/.test(env.ua);
  const hint = page.locator('[data-testid=install-prompt][data-kind=ios]');
  // Not before a finished workout.
  await expect(hint).toHaveCount(0);
  await shortWorkout(page, 'first');
  if (!ios) {
    // Desktop Safari, Firefox, Chromium: no iPhone steps.
    await expect(hint).toHaveCount(0);
    return;
  }
  // The engine of Safari has no install event: the steps are all there is.
  expect(env.hasEvent).toBe(false);
  await expect(hint).toBeVisible();
  const steps = page.getByTestId('install-ios');
  await expect(steps).toContainText('Chia sẻ');
  await expect(steps).toContainText('→');
  await expect(steps).toContainText('Thêm vào Màn hình chính');
  // Text only: no button that pretends to install.
  await expect(page.getByTestId('install-yes')).toHaveCount(0);
  await noSideScroll(page);
  // For the round log (interface only, no person).
  mkdirSync(path.join(OUT_DIR, 'screens'), { recursive: true });
  await hint.scrollIntoViewIfNeeded();
  await hint.screenshot({
    path: path.join(OUT_DIR, 'screens', 'ios-install-steps.png'),
  });
  // Nothing is stored until the person taps.
  expect(
    await page.evaluate(() => localStorage.getItem('gfe.install.v1'))
  ).toBeNull();
  await page.getByTestId('install-no').click();
  await expect(hint).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem('gfe.install.v1'))
  ).toBe('later');
  // Dismissed: not shown again after the next workout, even after a reload.
  await page.reload();
  await shortWorkout(page, 'second');
  await expect(hint).toHaveCount(0);
});

test('install steps: not when the page already runs from the home screen', async ({
  page,
}) => {
  // iOS Safari's own flag for a page opened from the home screen.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
  });
  await shortWorkout(page, 'standalone');
  await expect(page.getByTestId('install-prompt')).toHaveCount(0);
});

test('guided session: stop and skip at every step', async ({ page }) => {
  const url =
    './#/train?src=replay:pushup-hips&exercise=pushup&reps=3&rest=15&drive=1&go=1';
  for (const at of ['precheck', 'countdown', 'set', 'rest']) {
    // A new query each time: the same hash would not reload the screen.
    await page.goto(`${url}&case=${at}`);
    await page.getByTestId('setup-start').click();
    await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
    // R14-web (QC-R13 flake): read the step once per move, act on that
    // reading, then wait until the page has left it. The old loop read the
    // step twice and could skip past `at` (then wait for a skip button that
    // the summary does not have).
    let s = await step(page);
    expect(s).toBe('precheck');
    let t = 0;
    while (s !== at) {
      if (s === 'set') await page.getByTestId('finish-set').click();
      else await page.getByTestId('skip').click();
      t += 100;
      await page.evaluate((ms) => window.__gfeSeek!(ms), t);
      const was = s;
      await expect.poll(() => step(page)).not.toBe(was);
      s = await step(page);
    }
    if (at === 'set') await page.getByTestId('exit').click();
    else await page.getByTestId('stop').click();
    await expect(page.getByTestId('train-choose')).toBeVisible();
  }
});

test('camera refused: how to allow it, retry, and the way to the preview', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const deny = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'));
    if (navigator.mediaDevices)
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: deny,
      });
  });
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  // The first camera workout asks the health check first (R30); the retry
  // below does not ask again.
  await passHealthCheck(page);
  await expect(page.getByTestId('camera-denied')).toBeVisible();
  await expect(page.getByTestId('camera-denied')).toContainText(
    'Chưa có quyền dùng camera'
  );
  await page.getByTestId('camera-retry').click();
  await expect(page.getByTestId('setup')).toBeVisible();
  await page.getByTestId('setup-start').click();
  await page.getByRole('link', { name: 'Xem thử không cần camera' }).click();
  await expect(page.getByTestId('workout-screen')).toBeVisible();
});

test('voice page: the whole VieNeu pack decodes here (sha256 checked)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./voice.html');
  await expect(page.getByTestId('voice-page')).toBeVisible();
  const manifest = (await (
    await page.request.get('./voice/manifest.json')
  ).json()) as { clips: Record<string, unknown> };
  const n = Object.keys(manifest.clips).length;
  // A reload would lose this marker (and the loaded pack with it).
  await page.evaluate(() => {
    (window as unknown as { __first: boolean }).__first = true;
  });
  await page.getByTestId('voice-load').click();
  await expect(page.getByTestId('voice-engine')).toHaveAttribute(
    'data-engine',
    'pack',
    { timeout: 60_000 }
  );
  await expect(page.getByTestId('voice-engine')).toContainText(`${n} câu`);
  expect(
    await page.evaluate(
      () => (window as unknown as { __first?: boolean }).__first
    )
  ).toBe(true);
  await page.getByTestId('voice-clip-num.15').click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            __gfeVoice: { log(): ReadonlyArray<{ clip: string }> };
          }
        ).__gfeVoice
          .log()
          .map((l) => l.clip)
      )
    )
    .toContain('num.15');
  expect(errors).toEqual([]);
});

test('voice page: lines remade this round and lines still in doubt are marked', async ({
  page,
}) => {
  const manifest = (await (
    await page.request.get('./voice/manifest.json')
  ).json()) as {
    clips: Record<string, { rev?: string; asr?: { match: boolean } }>;
  };
  const ids = Object.keys(manifest.clips);
  const remade = ids.filter((id) => manifest.clips[id]!.rev);
  const doubt = ids.filter((id) => manifest.clips[id]!.asr?.match === false);
  await page.goto('./voice.html');
  await expect(page.getByTestId('voice-page')).toBeVisible();
  // The list of lines is drawn once the pack is loaded (after a tap).
  await page.getByTestId('voice-load').click();
  await expect(page.getByTestId('voice-engine')).toHaveAttribute(
    'data-engine',
    'pack',
    { timeout: 60_000 }
  );
  await expect(page.locator('[data-testid^="voice-new-"]')).toHaveCount(
    remade.length
  );
  await expect(page.locator('[data-testid^="voice-suspect-"]')).toHaveCount(
    doubt.length
  );
  for (const id of remade)
    await expect(page.getByTestId(`voice-new-${id}`)).toBeVisible();
  for (const id of doubt)
    await expect(page.getByTestId(`voice-suspect-${id}`)).toBeVisible();
});
