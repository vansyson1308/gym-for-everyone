/**
 * MS-3: after the page loads, nothing leaves the device. Every mode runs
 * here (preview, guided workout on joint data, camera, video); every request is logged (tests/net.ts) and the test fails on any
 * request outside the page's origin, on any CSP violation (an attempt the
 * policy blocked before it reached the network), and on any cookie or
 * stored item. The camera is Chromium's fake device and the video is an
 * ffmpeg test pattern made here: no images of people.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { passHealthCheck } from './health';
import { NetLog } from './net';
import { OUT_DIR } from './paths';

/** Counters the page exposes for this test (src/modes Guided, VideoScore). */
type PageHooks = {
  __gfeCameraStats?: {
    detections: number;
    withPerson: number;
    delegate: string;
  };
  __gfeVideoResult?: {
    frames: number;
    framesWithPerson: number;
    wallMs: number;
    delegate: string;
  };
};

test('no request leaves the page origin in any mode', async ({
  browser,
  baseURL,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const context = await browser.newContext({ permissions: ['camera'] });
  const net = new NetLog(origin);
  await net.attach(context);
  const page = await context.newPage();
  net.watchSockets(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // Load + preview: play one set to its end, then a second set in real time.
  net.mode = 'load';
  await page.goto('./#/preview?set=pushup-hips&at=999999');
  await expect(page.getByTestId('summary')).toBeVisible();
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  net.mode = 'preview';
  await page.goto('./#/preview?set=squat-clean&speed=4');
  // A rep the engine confirmed (the shown number alone could still be held).
  await expect(page.getByTestId('count')).toHaveAttribute(
    'data-confirmed',
    /^[1-9]/,
    { timeout: 30_000 }
  );

  // Guided workout on the fake camera (joint data): no model, no network.
  net.mode = 'guided';
  await page.goto(
    './#/train?src=replay:squat-clean&exercise=squat&reps=3&rest=15&go=1'
  );
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('guided')).toHaveAttribute('data-step', 'set', {
    timeout: 30_000,
  });

  // Result card and avatar clip (R14-web MS-16 d): a whole guided session
  // on joint data, then both card sizes, a download and the clip.
  net.mode = 'share';
  await page.goto(
    './#/train?src=replay:squat-clean&exercise=squat&reps=4&sets=1&drive=1&go=1&c=squat-4x1'
  );
  await page.getByTestId('setup-start').click();
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  for (let t = 500; t < 120_000; t += 500) {
    await page.evaluate((ms) => window.__gfeSeek!(ms), t);
    const s = await page.getByTestId('guided').getAttribute('data-step');
    if (s === 'summary') break;
  }
  await expect(page.getByTestId('card-img')).toBeVisible();
  await page.getByTestId('card-square').click();
  await expect
    .poll(() => page.evaluate(() => window.__gfeShare?.card?.size))
    .toBe('square');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('card-download').click(),
  ]);
  await dl.path();
  await page.getByTestId('clip-make').click();
  await expect(page.getByTestId('clip-video')).toBeVisible({ timeout: 30_000 });
  const share = await page.evaluate(() => window.__gfeShare);

  // Camera: model + wasm load, GPU/CPU pick, detection on the fake camera.
  net.mode = 'camera';
  await page.goto('./#/train?go=1');
  await page.getByTestId('setup-start').click();
  // The first camera workout asks the health check first (R30).
  await passHealthCheck(page);
  await expect(page.getByTestId('precheck')).toBeVisible({ timeout: 120_000 });
  const s0 = await page.evaluate(() => ({
    ...(window as PageHooks).__gfeCameraStats!,
    t: performance.now(),
  }));
  await page.waitForTimeout(8000);
  const s1 = await page.evaluate(() => ({
    ...(window as PageHooks).__gfeCameraStats!,
    t: performance.now(),
  }));
  const fps = ((s1.detections - s0.detections) * 1000) / (s1.t - s0.t);

  // Video: a generated test pattern, scored in the page.
  net.mode = 'video';
  const clip = path.join(OUT_DIR, 'testsrc.webm');
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=640x360:rate=30',
    '-t',
    '3',
    '-c:v',
    'libvpx',
    '-b:v',
    '800k',
    clip,
  ]);
  await page.goto('./#/video');
  await page.getByTestId('video-file').setInputFiles(clip);
  await expect(page.getByTestId('video')).toHaveAttribute('data-done', '1', {
    timeout: 120_000,
  });
  const video = await page.evaluate(() => {
    const r = (window as PageHooks).__gfeVideoResult!;
    return {
      frames: r.frames,
      framesWithPerson: r.framesWithPerson,
      wallMs: r.wallMs,
      delegate: r.delegate,
    };
  });

  // Storage: no cookies; on the device, only the day the health check was
  // completed (R30: the day, never the answers). This tab alone holds
  // the numbers of the workout not yet closed (R21, ADR-0035), so that a
  // reload does not lose it: every field is listed here, none is a picture,
  // a joint or a person.
  const cookies = await context.cookies();
  const stored = await page.evaluate(() => ({
    local: Object.fromEntries(
      Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])
    ),
    session: Object.keys(sessionStorage),
    cookie: document.cookie,
  }));
  const draft = await page.evaluate(() => {
    const names = new Set<string>();
    const walk = (x: unknown) => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object')
        for (const [k, v] of Object.entries(x)) {
          names.add(k);
          walk(v);
        }
    };
    const text = sessionStorage.getItem('gfe.draft.v1') ?? '{}';
    walk(JSON.parse(text));
    return { fields: [...names].sort(), bytes: text.length };
  });
  // "Delete all your data on this page" leaves nothing of the person.
  await page.goto('./#/privacy');
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-yes').click();
  const afterDelete = await page.evaluate(
    () => localStorage.length + sessionStorage.length
  );
  const violations = await page.evaluate(
    () => (window as unknown as { __csp: string[] }).__csp
  );
  await context.close();

  const report = {
    origin,
    requests: net.entries.length,
    // Every mode, with 0 when it made no request (the card step: MS-16 d).
    perMode: Object.fromEntries(
      ['load', 'preview', 'guided', 'share', 'camera', 'video'].map((m) => [
        m,
        {
          all: net.entries.filter((e) => e.mode === m).length,
          outside: net.outside().filter((e) => e.mode === m).length,
        },
      ])
    ),
    outside: net.outside(),
    cspViolations: violations,
    cookies: cookies.length,
    stored,
    draft,
    afterDelete,
    camera: {
      delegate: s1.delegate,
      detectionsPerSecond: Number(fps.toFixed(1)),
      withPerson: s1.withPerson,
      note: 'headless Chromium, fake camera device, report only',
    },
    video,
    share,
    pageErrors: errors,
  };
  writeFileSync(
    path.join(OUT_DIR, 'privacy.json'),
    JSON.stringify(report, null, 2) + '\n'
  );
  writeFileSync(path.join(OUT_DIR, 'privacy-requests.md'), net.table() + '\n');
  console.log(net.table());
  console.log(JSON.stringify(report, null, 2));

  expect(net.outside()).toEqual([]);
  expect(violations).toEqual([]);
  expect(cookies).toEqual([]);
  expect(stored).toEqual({
    local: { 'gfe.health.v1': expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    session: ['gfe.draft.v1'],
    cookie: '',
  });
  expect(draft.bytes).toBeLessThan(1000);
  // R23: `base` (the highest order number seen when the workout began) and,
  // for a hold, `hold` with a share, a time and a yes/no. R24: `mayMiss`, the
  // reps that a gap of the camera may hide.
  const allowed =
    'assessed base blindMs counted danger date effort end exercise faultMs goodForm heldMs hold holdSec hurtAt id older order mayMiss outMs plan repMs reps restMs restSec seen sets shared source unjudged w waits'.split(
      ' '
    );
  expect(draft.fields.filter((f) => !allowed.includes(f))).toEqual([]);
  expect(afterDelete).toBe(0);
  expect(errors).toEqual([]);
  expect(video.frames).toBeGreaterThan(30);
  expect(share?.card?.size).toBe('square');
  expect(share?.clip?.bytes ?? 0).toBeGreaterThan(0);
});
