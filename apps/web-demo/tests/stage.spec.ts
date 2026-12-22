/**
 * R14-web (MS-15 a): the stage frames the avatar. Measured on screenshots:
 * at each step of a preview set the overlays are hidden for one shot, the
 * page is photographed, and the avatar's solid pixels (fill colours, not the
 * floor line, the shadow or faint parts) give its bounding box.
 *
 * - standing (squat side-on, squat front-on): the tallest box over the set
 *   is 60–75 % of the screen height;
 * - lying (push-up, plank): the longest box is ≥ 80 % of the screen width;
 * - at no step does a solid avatar pixel lie under the count, the provisional
 *   count, the tier-2 card or the coach strip;
 * - the view moves smoothly: once settled, the scale changes < 3 % a step.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FramingInfo } from '../src/components/AvatarCanvas';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
    __gfeFraming?: FramingInfo;
  }
}

const OUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../.cache/web-demo'
);

/** The interface, hidden for one screenshot (the avatar canvas stays). */
const HIDE =
  '.wsTop, .wsBottom, .wsMain > .wsCard, .wsMuscle, .wsOverlay, .wsDrawer';

async function setHidden(page: Page, on: boolean) {
  await page.evaluate(
    ({ sel, on }) => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel)))
        el.style.visibility = on ? 'hidden' : '';
    },
    { sel: HIDE, on }
  );
}

/** Screenshots are decoded on a blank page (the demo's CSP is strict). */
async function measure(page: Page, lab: Page) {
  const cards = await page.evaluate(() => {
    const out: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const sel of [
      '.wsCount',
      '.wsProv',
      '.wsMain > .wsCard',
      '.wsCoach',
      '.wsMuscle',
    ]) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width && r.height)
          out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
      }
    }
    return out;
  });
  await setHidden(page, true);
  const png = await page.screenshot({ animations: 'disabled' });
  await setHidden(page, false);
  const vw = page.viewportSize()!.width;
  // Shares of the picture area (the whole screen on a phone; the picture
  // left of the details panel on a desktop, DESIGN §6.2).
  const area = await page.evaluate(() => {
    const r = document.querySelector('.wsAvatar')!.getBoundingClientRect();
    return { x0: r.left, y0: r.top, w: r.width, h: r.height };
  });
  const shot = await lab.evaluate(
    async ({ b64, cards, vw, area }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const k = img.width / vw;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      let under = 0;
      for (let y = 0; y < c.height; y++) {
        let row = 0;
        for (let x = 0; x < c.width; x++) {
          const i = (y * c.width + x) * 4;
          // Avatar fills are bright (max channel ≥ 120); the stage (floor
          // #334155, shadow, faint parts at 35 %) stays below.
          if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) < 120) continue;
          row++;
          const px = x / k;
          const py = y / k;
          for (const r of cards)
            if (
              px > r.x0 + 1 &&
              px < r.x1 - 1 &&
              py > r.y0 + 1 &&
              py < r.y1 - 1
            )
              under++;
        }
        if (row >= 2) {
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
          for (let x = 0; x < c.width; x++) {
            const i = (y * c.width + x) * 4;
            if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) >= 120) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
            }
          }
        }
      }
      return {
        found: Number.isFinite(x0),
        h: (y1 - y0 + 1) / k / area.h,
        w: (x1 - x0 + 1) / k / area.w,
        under,
      };
    },
    { b64: png.toString('base64'), cards, vw, area }
  );
  const s = await page.evaluate(() => window.__gfeFraming?.placement.s ?? 0);
  return { ...shot, s };
}

const CASES = [
  { set: 'squat-clean', posture: 'standing', view: 'side' },
  { set: 'squat-shallow', posture: 'standing', view: 'front' },
  { set: 'pushup-hips', posture: 'lying', view: 'side' },
  { set: 'plank', posture: 'lying', view: 'side' },
] as const;

const SIZES = [
  { name: 'phone', width: 412, height: 915 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

for (const size of SIZES) {
  for (const c of CASES) {
    test(`stage framing: ${c.set} (${c.view}) at ${size.name}`, async ({
      page,
      context,
      browserName,
    }) => {
      const lab = await context.newPage();
      test.skip(browserName !== 'chromium', 'screenshots on Chromium');
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`./#/preview?set=${c.set}&drive=1`);
      await page.waitForFunction(() => typeof window.__gfeSeek === 'function');
      const rows: Awaited<ReturnType<typeof measure>>[] = [];
      for (let t = 300; t <= 9300; t += 300) {
        await page.evaluate((ms) => window.__gfeSeek!(ms), t);
        rows.push(await measure(page, lab));
      }
      const seen = rows.filter((r) => r.found);
      expect(seen.length).toBeGreaterThan(20);
      const tall = Math.max(...seen.map((r) => r.h));
      const long = Math.max(...seen.map((r) => r.w));
      const under = Math.max(...seen.map((r) => r.under));
      // Scale steps once settled (after 3 s: the extent's window is full).
      const settled = rows.slice(10).map((r) => r.s);
      let jump = 0;
      for (let i = 1; i < settled.length; i++)
        jump = Math.max(jump, Math.abs(settled[i]! / settled[i - 1]! - 1));
      const row =
        `| ${c.set} | ${c.view} | ${size.width}×${size.height} | ${c.posture} | ` +
        `${(tall * 100).toFixed(1)} % | ${(long * 100).toFixed(1)} % | ${under} | ${(jump * 100).toFixed(2)} % |`;
      mkdirSync(path.join(OUT, 'stage-framing'), { recursive: true });
      writeFileSync(
        path.join(OUT, 'stage-framing', `${size.name}-${c.set}.md`),
        row
      );
      if (c.posture === 'standing') {
        expect(tall).toBeGreaterThanOrEqual(0.6);
        expect(tall).toBeLessThanOrEqual(0.75);
      } else {
        expect(long).toBeGreaterThanOrEqual(0.8);
      }
      expect(under).toBe(0);
      expect(jump).toBeLessThan(0.03);
    });
  }
}

test.afterAll(() => {
  const dir = path.join(OUT, 'stage-framing');
  let rows: string[] = [];
  try {
    rows = readdirSync(dir)
      .sort()
      .map((f) => readFileSync(path.join(dir, f), 'utf8'));
  } catch {
    return;
  }
  writeFileSync(
    path.join(OUT, 'stage-framing.md'),
    [
      '| set | view | screen | posture | tallest box / picture height | longest box / picture width | avatar px under cards | largest scale step (settled) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rows,
    ].join('\n') + '\n'
  );
});
