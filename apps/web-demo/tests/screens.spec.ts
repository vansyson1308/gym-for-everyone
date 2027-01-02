/**
 * Screenshots of the workout screen v2 states (R12 part B, R13 MS-10) at the
 * three sizes of docs/DESIGN.md, each checked for what the state must show
 * inside the screen. Preview states jump to the clip times
 * scripts/moments.ts found in the shipped data; pre-check uses Chromium's
 * fake camera (no person). Chromium only (the fake camera).
 */
import { readFileSync, mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { passHealthCheck } from './health';
import { OUT_DIR } from './paths';

type Moment = {
  set: string;
  at: number;
  fps?: number;
  rest?: number;
  freeze?: number;
};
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
  if (m.freeze !== undefined) q.set('freeze', String(m.freeze));
  if (lang !== 'vi') q.set('lang', lang);
  return `./#/preview?${q.toString()}`;
}

/** What each state must show inside the screen. */
const STATES: Array<{ id: string; must: string[]; lang?: string }> = [
  { id: 'counting', must: ['count', 'coach-line'] },
  { id: 'provisional', must: ['count', 'provisional'] },
  // ADR-0020: one rep, then the person stops; the number was taken back.
  { id: 'recount', must: ['count', 'recount'] },
  { id: 'correction', must: ['count', 'correction'] },
  { id: 'slowing', must: ['count', 'slowdown'] },
  { id: 'summary', must: ['summary', 'main-correction'] },
  { id: 'timer', must: ['big-number', 'timer-reason'] },
  { id: 'counting', must: ['count', 'coach-line'], lang: 'en' },
];

async function shot(page: Page, file: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(OUT_DIR, 'screens', file),
    animations: 'disabled',
  });
}

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
  }
}

/** The avatar on its own (ADR-0014): one frame of each view, no person. */
const AVATARS = [
  { name: 'squat-front', set: 'squat-shallow', at: 4000 },
  { name: 'squat-side', set: 'squat-clean', at: 11133 },
  { name: 'pushup', set: 'pushup-hips', at: 2333 },
  { name: 'plank', set: 'plank', at: 6000 },
];

test.describe('avatar', () => {
  test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  for (const a of AVATARS) {
    test(a.name, async ({ page }) => {
      await page.goto(`./#/preview?set=${a.set}&at=${a.at}`);
      const canvas = page.locator('canvas.wsAvatar');
      await expect(canvas).toBeVisible();
      // Something is drawn: enough non-empty pixels, all of them finite.
      // R15-web: the canvas is in the page before the set's joint data has
      // loaded, so one reading right after it appears could be of an empty
      // canvas (4 of 60 runs on this branch and on its base). Same check,
      // read until the first drawn frame.
      const painted = () =>
        canvas.evaluate((c: HTMLCanvasElement) => {
          const d = c
            .getContext('2d')!
            .getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
          return n / (c.width * c.height);
        });
      await expect.poll(painted).toBeGreaterThan(0.01);
      mkdirSync(path.join(OUT_DIR, 'screens'), { recursive: true });
      await canvas.screenshot({
        path: path.join(OUT_DIR, 'screens', `avatar-${a.name}.png`),
      });
    });
  }
});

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
        if (s.id === 'provisional') {
          // The big number is the rep just done, not 0 (ADR-0020).
          await expect(page.getByTestId('count')).toHaveText(/^1\//);
          await expect(page.getByTestId('count')).toHaveAttribute(
            'data-confirmed',
            '0'
          );
          // A number that went up pulses once.
          await expect(page.locator('.wsNum')).toHaveClass(/pulse/);
          // MVP checklist A6: a number not confirmed yet has its own style:
          // lighter, muted colour, dashed underline.
          await expect(page.getByTestId('count')).toHaveAttribute(
            'data-provisional',
            'true'
          );
          const num = page.locator('.wsNum');
          await expect(num).toHaveClass(/unconfirmed/);
          // The light number is drawn over the unseen bold one (same box).
          const drawn = await num.evaluate((el) => {
            const a = getComputedStyle(el, '::after');
            return {
              content: a.content,
              color: a.color,
              weight: Number(a.fontWeight),
              line: a.textDecorationLine,
              style: a.textDecorationStyle,
              under: getComputedStyle(el).color,
            };
          });
          expect(drawn.content).not.toBe('none');
          expect(drawn.color).toBe('rgb(165, 180, 204)'); // --c-text-muted
          expect(drawn.weight).toBeLessThanOrEqual(500);
          expect(drawn.line).toBe('underline');
          expect(drawn.style).toBe('dashed');
          expect(drawn.under).toBe('rgba(0, 0, 0, 0)');
        }
        if (s.id === 'recount') {
          // Back to the confirmed count, in neutral words, no warning card.
          await expect(page.getByTestId('count')).toHaveText(/^0\//);
          await expect(page.getByTestId('recount')).toHaveText(
            'Chưa rõ nhịp, mình đếm lại nhé.'
          );
          await expect(page.getByTestId('provisional')).toHaveCount(0);
          await expect(page.getByTestId('correction')).toHaveCount(0);
          // A number taken back does not pulse.
          await expect(page.locator('.wsNum')).not.toHaveClass(/pulse/);
          // It is the confirmed count: the normal style (A6).
          await expect(page.getByTestId('count')).toHaveAttribute(
            'data-provisional',
            'false'
          );
          await expect(page.locator('.wsNum')).not.toHaveClass(/unconfirmed/);
          await expect(page.locator('.wsNum')).toHaveCSS(
            'text-decoration-line',
            'none'
          );
          await expect(page.locator('.wsNum')).toHaveCSS(
            'color',
            'rgb(248, 250, 252)'
          );
          // The count that was taken back is not left on the coach strip.
          await expect(page.getByTestId('coach-line')).not.toContainText('Một');
        }
        await shot(page, `${size.name}-${label}.png`);
      });
    }

    test('home: whole tagline in two lines, no sideways scroll', async ({
      page,
    }) => {
      await page.goto('./');
      await expect(page.getByTestId('home')).toBeVisible();
      const m = await page.locator('.tagline').evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          overflow: cs.textOverflow,
          clipped: el.scrollWidth > el.clientWidth + 1,
          lines: el.getBoundingClientRect().height / parseFloat(cs.lineHeight),
          doc: document.documentElement.scrollWidth,
          view: window.innerWidth,
        };
      });
      expect(m.overflow).not.toBe('ellipsis');
      expect(m.clipped).toBe(false);
      expect(m.lines).toBeLessThanOrEqual(2.05);
      expect(m.doc).toBeLessThanOrEqual(m.view);
    });

    test('precheck', async ({ page }) => {
      // `#/camera` is the R12 link: it opens the guided workout now.
      await page.goto('./#/camera?go=1');
      await page.getByTestId('setup-start').click();
      // The first camera workout asks the health check first (R30).
      await passHealthCheck(page);
      const pc = page.getByTestId('precheck');
      await expect(pc).toBeVisible({ timeout: 120_000 });
      await page.waitForTimeout(1500);
      await expect(pc).toBeInViewport({ ratio: 0.9 });
      await expect(page.getByTestId('processor')).toBeAttached();
      await shot(page, `${size.name}-precheck.png`);
    });

    test('cards stay at two lines, icon centred (DESIGN §6.7)', async ({
      page,
    }) => {
      for (const [id, testId] of [
        ['slowing', 'slowdown'],
        ['correction', 'correction'],
      ] as const) {
        await page.goto(previewUrl(moments[id]!));
        const card = page.getByTestId(testId);
        await expect(card).toBeVisible();
        const m = await card.evaluate((el) => {
          const lines = (sel: string) => {
            const e = el.querySelector(sel);
            if (!e) return 0;
            const lh = parseFloat(getComputedStyle(e).lineHeight);
            return Math.round(e.getBoundingClientRect().height / lh);
          };
          const c = el.getBoundingClientRect();
          const i = el.querySelector('svg')!.getBoundingClientRect();
          return {
            title: lines('.wsCardTitle'),
            detail: lines('.wsCardDetail'),
            iconOff: Math.abs(i.top + i.height / 2 - (c.top + c.height / 2)),
          };
        });
        // "Đang chậm lại" is one title line and one measurement line at
        // every size; a correction title may wrap once on a 360 px phone.
        if (id === 'slowing') expect(m.title + m.detail).toBeLessThanOrEqual(2);
        else expect(m.detail).toBe(1);
        expect(m.iconOff).toBeLessThanOrEqual(1);
      }
    });

    test('guided steps on the fake camera', async ({ page }) => {
      await page.goto(
        './#/train?src=replay:squat-clean&exercise=squat&reps=4&rest=15&drive=1'
      );
      await shot(page, `${size.name}-train-choose.png`);
      await page.getByTestId('train-next').click();
      await shot(page, `${size.name}-train-setup.png`);
      await page.getByTestId('setup-start').click();
      await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
      const seen = new Set<string>();
      for (let t = 0; t < 120_000 && !seen.has('summary'); t += 250) {
        await page.evaluate((ms) => window.__gfeSeek!(ms), t);
        const s = await page.getByTestId('guided').getAttribute('data-step');
        if (s && !seen.has(s)) {
          seen.add(s);
          await shot(page, `${size.name}-train-${s}.png`);
        }
      }
      expect([...seen]).toEqual([
        'precheck',
        'countdown',
        'set',
        'rest',
        'summary',
      ]);
    });
  });
}
