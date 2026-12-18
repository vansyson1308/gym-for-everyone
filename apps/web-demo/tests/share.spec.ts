/**
 * R14-web MS-16: the result card (1080×1920, 1080×1080) and the avatar
 * clip, made in the page after a guided session on the fake camera (joint
 * data of a preview set). Saves the files the share panel hands out (they
 * show only the avatar) to .cache/web-demo/share/ for the round log.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { OUT_DIR } from './paths';

const SHARE_DIR = path.join(OUT_DIR, 'share');

async function driveTo(page: Page, want: string, limit = 240_000) {
  let t = 0;
  while (t < limit) {
    t += 500;
    await page.evaluate((ms) => window.__gfeSeek!(ms), t);
    const s = await page.getByTestId('guided').getAttribute('data-step');
    if (s === want) return t;
    // The precheck is advice: a clip whose first frames are not the start
    // pose goes on with "Bỏ qua", as a person would.
    if (s === 'precheck' && t >= 5000)
      await page.getByTestId('skip').first().click();
  }
  throw new Error(`never reached ${want}`);
}

/** PNG width and height from its header. */
function pngSize(b: Buffer): { w: number; h: number } {
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const RUNS = [
  { set: 'squat-clean', exercise: 'squat', reps: 6, c: 'squat-6x1' },
  { set: 'pushup-clean', exercise: 'pushup', reps: 6, c: null },
];

for (const r of RUNS) {
  test(`result card and clip: ${r.exercise}`, async ({ page }) => {
    mkdirSync(SHARE_DIR, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(
      `./#/train?src=replay:${r.set}&exercise=${r.exercise}&reps=${r.reps}&sets=1&drive=1&go=1${r.c ? `&c=${r.c}` : ''}`
    );
    await page.getByTestId('setup-start').click();
    await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
    await driveTo(page, 'summary');
    const panel = page.getByTestId('share-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('card-img')).toBeVisible();

    const save = async (button: string, name: string) => {
      const [dl] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId(button).click(),
      ]);
      const file = path.join(SHARE_DIR, name);
      await dl.saveAs(file);
      return { file, suggested: dl.suggestedFilename() };
    };
    const portrait = await save(
      'card-download',
      `${r.exercise}-card-portrait.png`
    );
    expect(pngSize(readFileSync(portrait.file))).toEqual({ w: 1080, h: 1920 });
    expect(portrait.suggested).toMatch(/^gfe-[a-z]+-portrait-\d{8}\.png$/);

    await page.getByTestId('card-square').click();
    await expect
      .poll(() => page.evaluate(() => window.__gfeShare?.card?.size))
      .toBe('square');
    const square = await save('card-download', `${r.exercise}-card-square.png`);
    expect(pngSize(readFileSync(square.file))).toEqual({ w: 1080, h: 1080 });

    // The clip: recorded in real time from the joint numbers.
    await page.getByTestId('clip-make').click();
    await expect(page.getByTestId('clip-video')).toBeVisible({
      timeout: 30_000,
    });
    const clip = await page.evaluate(() => window.__gfeShare!.clip!);
    expect(clip.ms).toBeGreaterThanOrEqual(4999);
    expect(clip.ms).toBeLessThanOrEqual(8000);
    expect(clip.bytes).toBeGreaterThan(10_000);
    const ext = clip.type.includes('mp4') ? 'mp4' : 'webm';
    const saved = await save('clip-download', `${r.exercise}-clip.${ext}`);
    expect(readFileSync(saved.file).length).toBe(clip.bytes);
    await panel.screenshot({
      path: path.join(SHARE_DIR, `${r.exercise}-panel.png`),
    });
    console.log(
      JSON.stringify({
        exercise: r.exercise,
        portrait: portrait.file,
        square: square.file,
        clip,
      })
    );
    expect(errors).toEqual([]);
  });
}
