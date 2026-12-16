/**
 * Screenshots of the workout screen states (R12 part B) at the three sizes
 * of docs/DESIGN.md, each checked for what the state must show inside the
 * screen. Preview states jump to the clip times scripts/moments.ts found in
 * the shipped data; pre-check uses Chromium's fake camera (no person).
 */
import { readFileSync, mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { OUT_DIR } from './paths';

type Moment = { set: string; at: number; fps?: number; rest?: number };
const moments = JSON.parse(
  readFileSync(path.join(OUT_DIR, 'moments.json'), 'utf8')
) as Record<string, Moment>;

const SIZES = [
  { name: 'phone-412x915', width: 412, height: 915, dpr: 2.625 },
  { name: 'small-360x640', width: 360, height: 640, dpr: 2 },
  { name: 'desktop-1440x900', width: 1440, height: 900, dpr: 1 },
] as const;

function previewUrl(m: Moment, lang = 'vi'): string {
  const q = new URLSearchParams({ set: m.set, at: String(m.at) });
  if (m.fps !== undefined) q.set('fps', String(m.fps));
  if (m.rest !== undefined) q.set('rest', String(m.rest));
  if (lang !== 'vi') q.set('lang', lang);
  return `./#/preview?${q.toString()}`;
}

/** What each state must show inside the screen. */
const STATES: Array<{ id: string; must: string[]; lang?: string }> = [
  { id: 'counting', must: ['confirmed', 'coach-line'] },
  { id: 'provisional', must: ['confirmed', 'provisional'] },
  { id: 'correction', must: ['confirmed', 'correction'] },
  { id: 'slowing', must: ['confirmed', 'slowdown'] },
  { id: 'summary', must: ['summary', 'main-correction'] },
  { id: 'timer', must: ['big-number', 'timer-reason'] },
  { id: 'counting', must: ['confirmed', 'coach-line'], lang: 'en' },
];

async function shot(page: Page, file: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(OUT_DIR, 'screens', file),
    animations: 'disabled',
  });
}

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.dpr,
      permissions: ['camera'],
    });
    test.beforeAll(() =>
      mkdirSync(path.join(OUT_DIR, 'screens'), { recursive: true })
    );

    for (const s of STATES) {
      const label = s.lang ? `${s.id}-${s.lang}` : s.id;
      test(label, async ({ page }) => {
        const m = moments[s.id];
        expect(m, `moment ${s.id}`).toBeTruthy();
        await page.goto(previewUrl(m!, s.lang));
        for (const id of s.must) {
          const el = page.getByTestId(id).first();
          await expect(el).toBeVisible();
          // The summary card is taller than a small phone: its top must show.
          await expect(el).toBeInViewport({
            ratio: id === 'summary' ? 0.3 : 0.9,
          });
        }
        await shot(page, `${size.name}-${label}.png`);
      });
    }

    test('precheck', async ({ page }) => {
      await page.goto('./#/camera');
      await page.getByTestId('camera-start').click();
      const pc = page.getByTestId('precheck');
      await expect(pc).toBeVisible({ timeout: 120_000 });
      await page.waitForTimeout(1500);
      await expect(pc).toBeInViewport({ ratio: size.height < 700 ? 0.4 : 0.6 });
      await shot(page, `${size.name}-precheck.png`);
    });
  });
}
