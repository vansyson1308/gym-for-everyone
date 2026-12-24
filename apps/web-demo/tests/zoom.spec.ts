/**
 * A phone at 200 % zoom (R23, second independent review): the big number lay
 * over the card that says what is wrong. Held poses are the preview set's
 * real joints with the hips lowered, or without the feet.
 */
import { expect, test, type Page } from '@playwright/test';
import { Drive } from './drive';

// Its worker would answer for the bent set below.
test.use({ serviceWorkers: 'block' });

type Set = { frames: number[][] };
type Bend = (at: (i: number) => { x: number; y: number; v: number }) => void;

/** Hips and knees `by` lower. */
const sag =
  (by: number): Bend =>
  (at) => {
    for (const i of [23, 24]) at(i).y += by;
    for (const i of [25, 26]) at(i).y += by / 2;
  };
/** Down on the knees, straight from the shoulders to them, shins back. */
const onKnees: Bend = (at) => {
  const floor = Math.max(at(13).y, at(31).y);
  for (const [s, h, k, a] of [
    [11, 23, 25, 27],
    [12, 24, 26, 28],
  ] as const) {
    const [S, H, K] = [at(s), at(h), at(k)];
    K.y = floor - 0.01;
    H.y = S.y + ((K.y - S.y) * (H.x - S.x)) / (K.x - S.x);
    at(a).y = floor - 0.02;
  }
};
const noFeet: Bend = (at) => {
  for (const i of [27, 28, 29, 30, 31, 32]) Object.assign(at(i), { v: 0.05 });
};

/** The plank preview set, bent after three seconds and 60 s long. */
async function bend(page: Page, how: Bend) {
  await page.route('**/data/preview/plank.json', async (route) => {
    const set = (await (await route.fetch()).json()) as Set;
    const src = set.frames;
    const frames = Array.from({ length: 1500 }, (_, n) => {
      const k = n % (2 * (src.length - 1));
      const f = [...src[k < src.length ? k : 2 * (src.length - 1) - k]!];
      f[0] = n * 40;
      if (n < 75) return f;
      how((i) => ({
        get x() {
          return f[1 + 3 * i]!;
        },
        get y() {
          return f[2 + 3 * i]!;
        },
        set y(to: number) {
          f[2 + 3 * i] = to;
        },
        get v() {
          return f[3 + 3 * i]!;
        },
        set v(to: number) {
          f[3 + 3 * i] = to;
        },
      }));
      return f;
    });
    await route.fulfill({ json: { ...set, frames } });
  });
}

for (const size of [
  { width: 195, height: 422 },
  { width: 180, height: 320 },
])
  for (const [name, how, sel, stopped] of [
    ['hips low (about 20°)', sag(0.04), '[data-kind=form]', false],
    ['hips far too low (28°)', sag(0.06), '[data-kind=safety]', true],
    // The knees come down with them, and the safety line stays (QC-R23 S1).
    ['hips sunk to the floor', sag(0.2), '[data-kind=safety]', true],
    // No sag there, only why the clock stands.
    ['down on the knees', onKnees, '[data-testid=hint]', true],
    ['feet out of the picture', noFeet, '[data-testid=hint]', true],
  ] as const)
    test(`${size.width} x ${size.height}, ${name}: everything can be read`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await bend(page, how);
      const d = new Drive(page);
      await d.open(
        'sets=1&hold=120&rest=15',
        'src=replay:plank&exercise=plank'
      );
      await d.to('set');
      const card = page.locator(sel);
      for (let i = 0; i < 80 && !(await card.count()); i++) await d.run(250);
      await d.run(1500);
      await expect(card).toBeVisible();
      await expect(page.getByTestId('clock-stopped')).toHaveCount(
        stopped ? 1 : 0
      );
      const box = async (of: string) =>
        (await page.locator(of).first().boundingBox())!;
      const [top, big, text] = [
        await box(sel),
        await box('.wsCount'),
        await box('.wsBig'),
      ];
      const over = stopped ? await box('[data-testid=clock-stopped]') : big;
      expect(top.y + top.height).toBeLessThanOrEqual(over.y);
      expect(text.x + text.width).toBeLessThanOrEqual(size.width);
      expect(big.x + big.width).toBeLessThanOrEqual(size.width);
      const actions = await box('.wsActions');
      expect(actions.y + actions.height).toBeLessThanOrEqual(size.height);
      // Nothing is cut off inside the number, either.
      expect(
        await page
          .locator('.wsCount')
          .evaluate((e) => e.scrollWidth <= e.clientWidth)
      ).toBe(true);
    });

test('the check before the first set can be scrolled to its top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 195, height: 422 });
  const d = new Drive(page);
  await d.open('sets=1&hold=120&rest=15', 'src=replay:plank&exercise=plank');
  await d.run(250);
  const sheet = page.locator('.wsOverlay > *').first();
  await expect(sheet).toBeVisible();
  const top = await page.locator('.wsOverlay').evaluate((e) => {
    e.scrollTop = 0;
    const first = e.firstElementChild!.getBoundingClientRect();
    return first.top - e.getBoundingClientRect().top;
  });
  expect(top).toBeGreaterThanOrEqual(0);
});
