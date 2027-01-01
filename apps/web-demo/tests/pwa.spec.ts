/**
 * MS-13 (R13): installable, offline after the first load, version update.
 * Chromium only (the project with the fake camera). The service worker is
 * the one the build wrote (dist/sw.js); the test reads its file list.
 *
 * - First load online: the worker installs and caches the core files, each
 *   checked against its sha256; the camera mode then loads the model and
 *   wasm through it (checked and cached on first use).
 * - Offline (`context.setOffline`): preview, guided workout, voice page and
 *   camera mode all load from the cache; nothing reaches the network.
 * - Update: a changed sw.js installs next to the running one, the page
 *   shows the update banner and reloads into the new version on tap.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { passHealthCheck } from './health';
import { NetLog } from './net';
import { OUT_DIR } from './paths';

const DIST = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../dist'
);

type List = {
  version: string;
  core: Record<string, string>;
  camera: Record<string, string>;
};

function swList(): List {
  const sw = readFileSync(path.join(DIST, 'sw.js'), 'utf8');
  const m = /const PRECACHE = (\{.*?\});\n/.exec(sw);
  if (!m) throw new Error('no file list in dist/sw.js');
  return JSON.parse(m[1]!) as List;
}

async function controlled(page: Page): Promise<void> {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {
    timeout: 60_000,
  });
}

async function cacheCounts(page: Page) {
  return page.evaluate(async () => {
    const out: Record<string, number> = {};
    for (const name of await caches.keys()) {
      out[name] = (await (await caches.open(name)).keys()).length;
    }
    return out;
  });
}

test('offline after the first load, camera included (MS-13)', async ({
  browser,
  baseURL,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const list = swList();
  const origin = new URL(baseURL!).origin;
  const context = await browser.newContext({ permissions: ['camera'] });
  const net = new NetLog(origin);
  await net.attach(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Page requests answered by the worker, per phase.
  const fromSw: Record<string, number> = {};
  const failed: string[] = [];
  page.on('response', (r) => {
    if (r.fromServiceWorker()) fromSw[net.mode] = (fromSw[net.mode] ?? 0) + 1;
  });
  page.on('requestfailed', (r) =>
    failed.push(`${net.mode} ${r.url()} ${r.failure()?.errorText}`)
  );

  // 1. First load, online.
  net.mode = 'first-load';
  await page.goto('./');
  await expect(page.getByTestId('home')).toBeVisible();
  await controlled(page);
  const afterInstall = await cacheCounts(page);
  expect(afterInstall[`gfe-core-${list.version}`]).toBe(
    Object.keys(list.core).length
  );
  // 2. Camera once, online: model and wasm go through the worker.
  net.mode = 'camera-online';
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  // The first camera workout asks the health check first (R30); offline
  // below, it is done already.
  await passHealthCheck(page);
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  const afterCamera = await cacheCounts(page);
  expect(afterCamera['gfe-camera']).toBeGreaterThanOrEqual(3);

  // 3. Offline: every mode that needs no file outside the page.
  await context.setOffline(true);
  net.mode = 'offline-preview';
  await page.goto('./#/preview?set=pushup-hips&at=999999');
  await page.reload();
  await expect(page.getByTestId('summary')).toBeVisible();
  net.mode = 'offline-guided';
  await page.goto(
    './#/train?src=replay:squat-clean&exercise=squat&sets=1&reps=3&go=1'
  );
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('guided')).toHaveAttribute(
    'data-step',
    /set|rest|summary/,
    { timeout: 30_000 }
  );
  // A challenge link opened offline (R14-web MS-17 b).
  net.mode = 'offline-challenge';
  await page.goto('./?c=squat-20x1');
  await expect(page.getByTestId('challenge')).toContainText(
    'Thử thách 20 squat'
  );
  net.mode = 'offline-voice';
  await page.goto('./voice.html');
  await page.getByTestId('voice-load').click();
  await expect(page.getByTestId('voice-engine')).toHaveAttribute(
    'data-engine',
    'pack',
    { timeout: 60_000 }
  );
  net.mode = 'offline-camera';
  await page.goto('./');
  await page.goto('./#/train?go=1');
  await page.reload();
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  await context.setOffline(false);

  const offline = net.entries.filter((e) => e.mode.startsWith('offline'));
  const report = {
    version: list.version,
    coreFiles: Object.keys(list.core).length,
    cameraFiles: Object.keys(list.camera).length,
    cachesAfterInstall: afterInstall,
    cachesAfterCamera: afterCamera,
    networkRequests: net.entries.length,
    networkRequestsOffline: offline.length,
    answeredByWorker: fromSw,
    failed,
    outside: net.outside(),
    pageErrors: errors,
  };
  writeFileSync(
    path.join(OUT_DIR, 'pwa.json'),
    JSON.stringify(report, null, 2) + '\n'
  );
  writeFileSync(path.join(OUT_DIR, 'pwa-requests.md'), net.table() + '\n');
  console.log(net.table());
  console.log(JSON.stringify(report, null, 2));
  await context.close();

  expect(net.outside()).toEqual([]);
  expect(offline).toEqual([]);
  expect(failed).toEqual([]);
  expect(errors).toEqual([]);
  for (const m of [
    'offline-preview',
    'offline-guided',
    'offline-challenge',
    'offline-voice',
    'offline-camera',
  ]) {
    expect(fromSw[m] ?? 0).toBeGreaterThan(0);
  }
});

test('first visit: the worker takes over without a reload or a banner', async ({
  page,
}) => {
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('./');
  await expect(page.getByTestId('home')).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __first: boolean }).__first = true;
  });
  await controlled(page);
  await page.waitForTimeout(1000);
  expect(
    await page.evaluate(
      () => (window as unknown as { __first?: boolean }).__first
    )
  ).toBe(true);
  expect(loads).toBe(1);
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
});

test('a new version installs and the page offers a reload (MS-13)', async ({
  page,
}) => {
  const file = path.join(DIST, 'sw.js');
  const original = readFileSync(file, 'utf8');
  try {
    await page.goto('./');
    await controlled(page);
    await expect(page.getByTestId('update-banner')).toHaveCount(0);
    writeFileSync(file, `${original}\n// update test ${Date.now()}\n`);
    await page.evaluate(() => {
      (window as unknown as { __before: boolean }).__before = true;
      return navigator.serviceWorker.getRegistration().then((r) => r?.update());
    });
    await expect(page.getByTestId('update-banner')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId('update-banner')).toContainText('Có bản mới');
    await Promise.all([
      page.waitForEvent('load'),
      page.getByTestId('update-reload').click(),
    ]);
    await expect(page.getByTestId('home')).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { __before?: boolean }).__before
      )
    ).toBeUndefined();
    await expect(page.getByTestId('update-banner')).toHaveCount(0);
  } finally {
    writeFileSync(file, original);
  }
});

test('manifest, icons and share image (MS-13, MS-14)', async ({ page }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url()).href;
  const m = (await (await page.request.get(manifestUrl)).json()) as {
    name: string;
    start_url: string;
    display: string;
    orientation: string;
    icons: Array<{ src: string; sizes: string; purpose: string }>;
  };
  expect(m.name).toBe('Gym for Everyone');
  expect(m.display).toBe('standalone');
  expect(m.orientation).toBe('portrait');
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of m.icons) {
    const url = new URL(icon.src, manifestUrl).href;
    const size = await page.evaluate(async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      return `${img.naturalWidth}x${img.naturalHeight}`;
    }, url);
    if (icon.sizes !== 'any') expect(size).toBe(icon.sizes);
  }
  for (const rel of ['icon', 'apple-touch-icon']) {
    const h = await page.locator(`link[rel="${rel}"]`).getAttribute('href');
    expect((await page.request.get(new URL(h!, page.url()).href)).ok()).toBe(
      true
    );
  }
  const og = await page
    .locator('meta[property="og:image"]')
    .getAttribute('content');
  const ogSize = await page.evaluate(async (u) => {
    const img = new Image();
    img.src = u;
    await img.decode();
    return `${img.naturalWidth}x${img.naturalHeight}`;
  }, new URL(og!, page.url()).href);
  expect(ogSize).toBe('1200x630');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image'
  );
});
