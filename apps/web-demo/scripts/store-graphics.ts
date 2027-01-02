/**
 * Google Play listing graphics (R35, docs/store/README.md): the 512×512 icon,
 * the 1024×500 feature graphic (vi, en) and phone screenshots (9:16,
 * 1080×1920, vi and en) of the Android app's own page.
 *
 *   GFE_SHELL=android yarn workspace @gfe/web-demo build
 *   GFE_SHELL=android yarn workspace @gfe/web-demo store-graphics
 *
 * Writes docs/store/graphics/ (or $GFE_STORE_OUT). CI runs it in the
 * `store-graphics` job and uploads the folder as `store-graphics-<sha>`.
 *
 * - The icon is rendered from the launcher's adaptive icon
 *   (apps/android-shell/.../ic_launcher_foreground.xml on
 *   ic_launcher_background), so the store shows the drawing the app ships.
 * - The screenshots are the page the APK bundles (dist-android, the build
 *   with GFE_SHELL=android), at a 360×640 phone viewport, device scale 3.
 * - No camera, ever: getUserMedia is replaced before any page script runs,
 *   the browser starts without a fake camera, and every shot fails if a
 *   <video> on the page holds a stream or a file with an address (a clip the
 *   page drew itself, a blob, may be there). The workout and the summary
 *   are the built-in no-camera sample (joint coordinates drawn as the
 *   project's own avatar), driven frame by frame with `drive=1`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { preview } from 'vite';
import { ROOT } from './previewLib';
import {
  addAlpha,
  assetProblems,
  decodePng,
  dropAlpha,
  encodePng,
  parseVector,
  readColor,
  vectorSvg,
} from './storeLib';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
    __gfeNoCamera?: boolean;
  }
}

const OUT = process.env.GFE_STORE_OUT
  ? path.resolve(process.env.GFE_STORE_OUT)
  : path.join(ROOT, 'docs/store/graphics');
const RES = path.join(ROOT, 'apps/android-shell/android/app/src/main/res');
const DIST = path.join(ROOT, 'apps/web-demo/dist-android');
const PORT = 4199;
type Lang = 'vi' | 'en';
/** From a rep's count to the bottom of the next one, in squat-clean. */
const NEXT_BOTTOM_MS = 2000;

function save(
  name: string,
  kind: 'icon' | 'feature' | 'phone',
  png: Buffer
): void {
  const r = decodePng(png);
  const out = encodePng(kind === 'icon' ? addAlpha(r) : dropAlpha(r));
  const bad = assetProblems(kind, out);
  if (bad.length) throw new Error(`${name}: ${bad.join('; ')}`);
  writeFileSync(path.join(OUT, name), out);
  console.log(`${name}  ${r.width}×${r.height}  ${out.length} bytes`);
}

const foreground = () =>
  parseVector(
    readFileSync(path.join(RES, 'drawable/ic_launcher_foreground.xml'), 'utf8')
  );
const background = () =>
  readColor(
    readFileSync(path.join(RES, 'values/ic_launcher_background.xml'), 'utf8'),
    'ic_launcher_background'
  );

async function icon(browser: Browser): Promise<void> {
  // The adaptive icon is a 108 dp layer; launchers show at least its inner
  // 72 dp. The store icon shows the inner 81 dp (the 66 dp drawing plus a
  // margin) on the full-bleed background; Play rounds the corners itself.
  const svg = vectorSvg(foreground(), {
    size: 512,
    background: background(),
    crop: [13.5, 13.5, 81, 81],
  });
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg}</body></html>`
  );
  save('icon-512.png', 'icon', await page.screenshot({ omitBackground: true }));
  await page.close();
}

const FEATURE: Record<Lang, { line: string; sub: string }> = {
  vi: {
    line: 'Tập tại nhà với camera điện thoại',
    sub: 'Đếm rep, nhắc tư thế, HLV nói tiếng Việt. Hình camera không rời máy.',
  },
  en: {
    line: 'Work out at home with your phone camera',
    sub: 'Rep counts, form cues and a Vietnamese-speaking coach. Camera images stay on the phone.',
  },
};

async function feature(browser: Browser, lang: Lang): Promise<void> {
  const mark = vectorSvg(foreground(), {
    size: 300,
    crop: [13.5, 13.5, 81, 81],
  });
  const t = FEATURE[lang];
  const page = await browser.newPage({
    viewport: { width: 1024, height: 500 },
  });
  // Key elements kept well inside the edges (Play crops and overlays them).
  await page.setContent(`<html lang="${lang}"><body style="margin:0">
    <div style="width:1024px;height:500px;box-sizing:border-box;padding:0 80px;display:flex;align-items:center;gap:48px;
      background:radial-gradient(circle at 24% 50%,#13203A 0,${background()} 62%);color:#F8FAFC;
      font-family:system-ui,'Noto Sans','DejaVu Sans',sans-serif">
      <div style="flex:none;width:300px;height:300px">${mark}</div>
      <div>
        <div style="font-size:60px;font-weight:800;letter-spacing:-0.5px;line-height:1.05">Gym for Everyone</div>
        <div style="margin-top:22px;font-size:32px;font-weight:700;color:#10B981;line-height:1.2">${t.line}</div>
        <div style="margin-top:14px;font-size:22px;color:#CBD5E1;line-height:1.35;max-width:500px">${t.sub}</div>
      </div>
    </div></body></html>`);
  save(`feature-${lang}.png`, 'feature', await page.screenshot());
  await page.close();
}

/**
 * Fails the run if the page is in another language, its camera was not taken
 * away, or a camera stream or a video file is on it.
 */
async function assertPage(page: Page, lang: Lang): Promise<void> {
  const state = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    noCamera: window.__gfeNoCamera === true,
  }));
  if (state.lang !== lang || !state.noCamera)
    throw new Error(`page setup: ${JSON.stringify(state)}, wanted ${lang}`);
  const found = await page.evaluate(() =>
    [...document.querySelectorAll('video')]
      .filter(
        (v) =>
          v.srcObject !== null ||
          (v.currentSrc !== '' && !v.currentSrc.startsWith('blob:'))
      )
      .map((v) => v.className)
  );
  if (found.length)
    throw new Error(`a video with a source is on the page: ${found.join()}`);
}

async function phone(browser: Browser, base: string, lang: Lang) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: lang === 'vi' ? 'vi-VN' : 'en-US',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  // As text, not a function: tsx adds its `__name` helper to functions, which
  // the page does not have, and the whole script would fail there unseen.
  await context.addInitScript({
    content: `
      window.__gfeNoCamera = true;
      if (navigator.mediaDevices)
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          value: () => Promise.reject(new DOMException('no camera here', 'NotAllowedError')),
        });
      // about:blank has no storage.
      try { localStorage.setItem('gfe.lang.v1', '${lang}'); } catch {}
    `,
  });
  const page = await context.newPage();
  const id = (t: string) => page.getByTestId(t);
  // The number is the order on the store page: the workout comes first.
  const shot = async (n: number, name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await assertPage(page, lang);
    save(
      `phone-${lang}-${String(n).padStart(2, '0')}-${name}.png`,
      'phone',
      await page.screenshot()
    );
  };
  let t = 0;
  const run = async (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 250;
      await page.evaluate((x) => window.__gfeSeek!(x), t);
    }
  };
  // A full page load for each screen: no state carried over by a hash change.
  const open = async (hash: string) => {
    await page.goto('about:blank');
    await page.goto(`${base}${hash}`);
  };
  const step = () => id('guided').getAttribute('data-step');
  const to = async (want: string) => {
    for (let i = 0; i < 600 && (await step()) !== want; i++) await run(250);
    if ((await step()) !== want) throw new Error(`never reached ${want}`);
  };

  // The sample workout at the bottom of a rep, then its summary.
  await open(
    '#/train?src=replay:squat-clean&exercise=squat&reps=5&sets=1&drive=1&go=1'
  );
  await id('setup-start').click();
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  await to('set');
  for (
    let i = 0;
    i < 200 && !(await id('count').textContent())?.trim().startsWith('3');
    i++
  )
    await run(250);
  if (!(await id('count').textContent())?.trim().startsWith('3'))
    throw new Error('the sample never counted to 3');
  // A new count comes at the top of the rep; the next bottom is this far on.
  await run(NEXT_BOTTOM_MS);
  await shot(1, 'workout');
  await to('summary');
  if (await id('effort-ok').count()) await id('effort-ok').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(3, 'summary');

  await open('');
  await id('home-replay').waitFor();
  await shot(2, 'home');

  // Where to put the phone for a camera workout, then the health check that
  // comes before the first one. The camera is never opened: nobody answers.
  await open('#/train?go=1');
  await id('setup-start').waitFor();
  await shot(4, 'setup');
  await id('setup-start').click();
  await id('health-check').waitFor();
  await shot(6, 'health-check');

  // The squat lesson (reference movement drawn by the project).
  await open('#/learn?exercise=squat');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(5, 'lesson');

  await context.close();
}

async function main() {
  if (!existsSync(path.join(DIST, 'index.html')))
    throw new Error(
      'no dist-android: run `GFE_SHELL=android yarn workspace @gfe/web-demo build` first'
    );
  if (process.env.GFE_SHELL !== 'android')
    throw new Error('run with GFE_SHELL=android (serves dist-android)');
  mkdirSync(OUT, { recursive: true });
  const server = await preview({
    preview: { port: PORT, strictPort: true },
  });
  // No fake camera flags: there is no camera in this browser at all.
  const browser = await chromium.launch({
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    await icon(browser);
    for (const lang of ['vi', 'en'] as const) await feature(browser, lang);
    const base = `http://localhost:${PORT}/`;
    for (const lang of ['vi', 'en'] as const) await phone(browser, base, lang);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
