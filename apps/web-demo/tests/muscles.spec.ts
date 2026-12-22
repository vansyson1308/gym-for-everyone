/**
 * "Nhìn cơ" in the page (R20 MV-4): the switch is remembered on the device,
 * reduced motion keeps the colours still, a correction takes the legend's
 * place, and drawing the muscles costs little (MV-4g). Chromium only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { OUT_DIR } from './paths';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
    __gfePaintMs?: number[];
  }
}

test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });

async function openSet(page: Page, set = 'squat-clean') {
  await page.goto(`./#/preview?set=${set}&drive=1`);
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
}
const seek = (page: Page, ms: number) =>
  page.evaluate((t) => window.__gfeSeek!(t), ms);

/** Pixels of the workout picture in a muscle hue (violet, not grey/blue). */
const violet = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.wsAvatar')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (
        d[i + 3]! > 200 &&
        d[i + 2]! - d[i + 1]! > 60 &&
        d[i]! - d[i + 1]! > 25
      )
        n++;
    return n;
  });

/** Most violet frame over the first reps. */
async function sweep(page: Page): Promise<number[]> {
  const out: number[] = [];
  for (let t = 1000; t <= 12_000; t += 250) {
    await seek(page, t);
    out.push(await violet(page));
  }
  return out;
}

test('muscles light with the movement, and not at rest', async ({ page }) => {
  await openSet(page);
  await seek(page, 500);
  await expect(page.getByTestId('muscle-legend')).toBeVisible();
  const n = await sweep(page);
  expect(Math.max(...n)).toBeGreaterThan(500);
  expect(Math.min(...n)).toBe(0);
});

test('the switch turns them off and is remembered', async ({ page }) => {
  await openSet(page);
  await seek(page, 1000);
  const legend = page.getByTestId('muscle-legend');
  const sw = legend.getByTestId('muscle-switch');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  expect(Math.max(...(await sweep(page)))).toBe(0);
  await page.reload();
  await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
  await seek(page, 1000);
  await expect(sw).toHaveAttribute('aria-checked', 'false');
});

test('reduced motion: still colours (MV-4f)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSet(page);
  // Standing still between reps they show too: they never pulse.
  expect(Math.min(...(await sweep(page)))).toBeGreaterThan(200);
});

test('a correction takes the place of the legend', async ({ page }) => {
  await openSet(page, 'pushup-hips');
  let seen = 0;
  for (let t = 500; t <= 15_000; t += 500) {
    await seek(page, t);
    if (await page.getByTestId('correction').isVisible()) {
      seen++;
      await expect(page.getByTestId('muscle-legend')).toBeHidden();
    }
  }
  expect(seen).toBeGreaterThan(0);
});

test('the posture load shows once the set counts (MV-3)', async ({ page }) => {
  const seen = async (set: string, id: string) => {
    await openSet(page, set);
    const out: string[] = [];
    for (let t = 1000; t <= 15_000; t += 250) {
      await seek(page, t);
      const row = page.getByTestId(id);
      if (await row.count()) out.push(await row.innerText());
    }
    return out;
  };
  const hands = await seen('pushup-clean', 'load-hands');
  expect(hands.length).toBeGreaterThan(5);
  for (const line of hands) {
    const n = Number(/khoảng (\d+)% trọng lượng cơ thể/.exec(line)?.[1]);
    expect(n).toBeGreaterThanOrEqual(50);
    expect(n).toBeLessThanOrEqual(90);
  }
  expect((await seen('squat-clean', 'load-joints')).length).toBeGreaterThan(5);
});

test('drawing cost (MV-4g)', async ({ page }) => {
  await openSet(page);
  await seek(page, 500);
  const sw = page.getByTestId('muscle-legend').getByTestId('muscle-switch');
  const ms: Record<'on' | 'off', number[]> = { on: [], off: [] };
  // Off is the drawing of `main`. The two take turns, on the same frames.
  for (const mode of ['on', 'off', 'on', 'off', 'on', 'off'] as const) {
    if ((await sw.getAttribute('aria-checked')) !== String(mode === 'on'))
      await sw.click();
    ms[mode].push(
      ...(await page.evaluate(async () => {
        await window.__gfeSeek!(500);
        const out: number[] = (window.__gfePaintMs = []);
        for (let t = 1000; t <= 12_000; t += 66) await window.__gfeSeek!(t);
        delete window.__gfePaintMs;
        return out;
      }))
    );
    await seek(page, 500);
  }
  const p95 = (v: number[]) =>
    [...v].sort((a, b) => a - b)[Math.floor(0.95 * (v.length - 1))]!;
  const on = p95(ms.on);
  const off = p95(ms.off);

  // Real time: how often the page draws a new picture.
  await page.goto('./#/preview?set=squat-clean');
  await expect(page.getByTestId('muscle-legend')).toBeVisible();
  if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
  const fps = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          n++;
          const dt = performance.now() - t0;
          if (dt >= 4000) done((n * 1000) / dt);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
  mkdirSync(OUT_DIR, { recursive: true });
  const row =
    `muscle drawing: p95 ${on.toFixed(2)} ms on, ${off.toFixed(2)} ms off ` +
    `(${ms.on.length} + ${ms.off.length} frames); ${fps.toFixed(1)} frames/s in real time`;
  writeFileSync(path.join(OUT_DIR, 'muscle-paint.md'), `${row}\n`);
  console.log(row);
  expect(ms.on.length).toBeGreaterThan(300);
  expect(on - off).toBeLessThanOrEqual(1.0);
  expect(fps).toBeGreaterThanOrEqual(30);
});
