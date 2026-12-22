/**
 * The squat journey in pictures (R21, SQ-8): the eighteen states a person
 * meets, from the home page to the history, taken from the built page with
 * joint data in place of a camera.
 *
 *   yarn workspace @gfe/web-demo journey-showcase
 *
 * Writes docs/showcase/r21-journey-{learn,train,small}.png. Only figures
 * drawn by the project and its own interface: no camera, no person.
 */
import * as path from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { preview } from 'vite';
import { ROOT } from './previewLib';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
  }
}

const OUT = path.join(ROOT, 'docs/showcase');
type Shot = { caption: string; png: Buffer };
type Size = { width: number; height: number };

const id = (page: Page, testId: string) => page.getByTestId(testId);

async function walk(
  browser: Browser,
  base: string,
  size: Size
): Promise<Shot[]> {
  const shots: Shot[] = [];
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1.25,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const shot = async (caption: string) => {
    await page.waitForTimeout(120);
    shots.push({
      caption: `${shots.length + 1}. ${caption}`,
      png: await page.screenshot(),
    });
  };
  let t = 0;
  const run = async (ms: number) => {
    for (const end = t + ms; t < end;) {
      t += 250;
      await page.evaluate((x) => window.__gfeSeek!(x), t);
    }
  };
  const step = () => id(page, 'guided').getAttribute('data-step');
  const to = async (want: string) => {
    for (let i = 0; i < 600 && (await step()) !== want; i++) await run(250);
  };
  const open = async (set: string, exercise: string, query: string) => {
    t = 0;
    await page.goto(
      `${base}#/train?src=replay:${set}&exercise=${exercise}&${query}&drive=1&go=1`
    );
  };
  const start = async () => {
    await id(page, 'setup-start').click();
    await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  };

  // Learn.
  await page.goto(base);
  await shot('Trang đầu');
  await page.goto(`${base}#/train`);
  await shot('Chọn bài');
  await page.goto(`${base}#/learn?exercise=squat`);
  await id(page, 'phase-stand').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('Bài học squat');
  await id(page, 'lesson-muscle-roles').scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document
      .querySelector('[data-testid=lesson-muscle-roles]')!
      .scrollIntoView()
  );
  await shot('Nhóm cơ');
  await page.evaluate(() => window.scrollTo(0, 190));
  for (const [ms, name] of [
    [0, 'Tư thế bắt đầu'],
    [1500, 'Giữa đường xuống'],
    [2800, 'Điểm thấp nhất'],
    [3900, 'Giữa đường lên'],
    [5100, 'Đứng lại'],
  ] as const) {
    await id(page, 'scrub').fill(String(ms));
    await page.evaluate(() => window.scrollTo(0, 190));
    await shot(name);
  }

  // Train.
  await open('squat-clean', 'squat', 'reps=4&sets=2&rest=30');
  await shot('Đặt máy');
  // Feet out of the picture for a while in the first set.
  await page.route('**/data/preview/squat-clean.json', async (route) => {
    const res = await route.fetch();
    const set = (await res.json()) as { frames: number[][] };
    for (const f of set.frames)
      if (f[0]! > 3000 && f[0]! < 8000)
        for (const j of [29, 30, 31, 32]) f[3 + j * 3] = 0.05;
    await route.fulfill({ response: res, json: set });
  });
  await start();
  await to('set');
  await run(1500);
  await shot('Đang tập');
  for (let i = 0; i < 60 && !(await id(page, 'hint').count()); i++)
    await run(250);
  await shot('Camera chưa thấy đủ');
  await to('rest');
  await shot('Nghỉ');
  await id(page, 'effort-ok').click();
  await id(page, 'effort').scrollIntoViewIfNeeded();
  await shot('Cảm nhận sau hiệp');
  await id(page, 'skip').click();
  await to('summary');
  await id(page, 'effort-ok').click();
  await shot('Tổng kết');
  await id(page, 'history-keep').check();
  await id(page, 'change').click();
  await page.goto(`${base}#/history`);
  await shot('Các buổi đã tập');
  await open('pushup-hips', 'pushup', 'reps=8&sets=1');
  await start();
  await to('set');
  for (let i = 0; i < 80 && !(await id(page, 'correction').count()); i++)
    await run(250);
  await shot('Lời sửa form');
  await id(page, 'pause-button').click();
  await id(page, 'discomfort').click();
  await shot('Báo đau: dừng lại');
  await context.close();
  return shots;
}

async function sheet(
  browser: Browser,
  shots: Shot[],
  size: Size,
  columns: number,
  file: string
) {
  const w = 300;
  const cells = shots
    .map(
      (s) =>
        `<figure><img src="data:image/png;base64,${s.png.toString('base64')}" width="${w}" height="${Math.round((w * size.height) / size.width)}"><figcaption>${s.caption}</figcaption></figure>`
    )
    .join('');
  const page = await browser.newPage({
    viewport: { width: columns * (w + 16) + 16, height: 800 },
    deviceScaleFactor: 1.25,
  });
  await page.setContent(
    `<style>body{margin:0;padding:16px 0 0 16px;background:#1E293B;color:#F8FAFC;font:600 15px system-ui,sans-serif;display:flex;flex-wrap:wrap}
     figure{margin:0 16px 16px 0;width:${w}px}img{display:block;border-radius:12px}figcaption{padding:6px 2px}</style>${cells}`
  );
  await page.screenshot({ path: path.join(OUT, file), fullPage: true });
  await page.close();
  console.log(file);
}

async function main() {
  const server = await preview({ preview: { port: 4197, strictPort: true } });
  const browser = await chromium.launch();
  try {
    const base = 'http://localhost:4197/';
    const tall = { width: 390, height: 844 };
    const small = { width: 360, height: 640 };
    const [a, b] = await Promise.all([
      walk(browser, base, tall),
      walk(browser, base, small),
    ]);
    await sheet(browser, a.slice(0, 9), tall, 5, 'r21-journey-learn.png');
    await sheet(browser, a.slice(9), tall, 5, 'r21-journey-train.png');
    await sheet(browser, b, small, 6, 'r21-journey-small.png');
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
