/**
 * What two independent reviews broke in the squat journey (R21): pain before
 * the first repetition, a second tap too fast, leaving at the wrong moment,
 * another tab, a storage somebody else wrote. Each test failed before its
 * fix. The script clock stands in for the camera (see drive.ts).
 */
import { expect, test, type Page } from '@playwright/test';
import { Drive, shown, step } from './drive';

const HISTORY = 'gfe.history.v2';
type Row = Record<string, unknown>;
const PLAN = { sets: 2, reps: 10, holdSec: null, restSec: 60 };
/** One kept workout, as the page itself writes it. */
const kept = (daysAgo: number, over: Row = {}): Row => {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const set = {
    counted: 10,
    assessed: 10,
    goodForm: 10,
    heldMs: null,
    durationMs: 30_000,
    source: 'camera',
    effort: 'easy',
    restMs: null,
  };
  return {
    id: `${date}#squat`,
    date,
    exercise: 'squat',
    source: 'camera',
    end: 'done',
    plan: PLAN,
    sets: [set, set],
    ...over,
  };
};
async function put(page: Page, workouts: Row[], version = 2) {
  await page.evaluate(
    ([k, v]) => {
      localStorage.setItem('gfe.history.keep', 'yes');
      localStorage.setItem(k!, v!);
    },
    [HISTORY, JSON.stringify({ version, workouts })]
  );
  await page.reload();
}
/** Two real taps with no time between them. */
async function doubleTap(page: Page, id: string) {
  const box = (await page.getByTestId(id).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(60);
  await page.mouse.click(x, y);
}

test('pain before the first repetition still changes what comes next', async ({
  page,
}) => {
  await page.goto('./#/train?exercise=squat');
  await put(page, [kept(1)]);
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'more');
  const d = new Drive(page);
  await d.open('reps=10&sets=2');
  await d.to('set');
  await page.getByTestId('pause-button').click();
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
  await expect(page.getByTestId('advice-use')).toHaveCount(0);
  // The other exercise asks for nothing more, either; nothing is preset big.
  await page.goto('./#/train?exercise=squat&again=1');
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
  const sets = await page.getByTestId('plan-sets').innerText();
  expect(Number(/\d+/.exec(sets)![0])).toBeLessThanOrEqual(2);
});

test('pain told on the summary: the card is what the person sees', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const d = new Drive(page);
  await d.open('reps=3&sets=1');
  await d.to('summary');
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeInViewport({
    ratio: 0.3,
  });
  // The same in the workout logged by hand, which lies in the page.
  await page.goto('./#/train?exercise=squat&mode=manual&sets=1&reps=5&go=1');
  await expect(page.getByTestId('manual')).toHaveAttribute('data-step', 'set', {
    timeout: 10_000,
  });
  await page.getByTestId('finish-set').click();
  await page.getByTestId('manual-save').click();
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeInViewport({
    ratio: 0.3,
  });
});

test('a second tap too fast presses nothing on the next screen', async ({
  page,
}) => {
  const d = new Drive(page);
  await d.open();
  await d.to('set');
  while ((await shown(page)) < 2) await d.run(250);
  await doubleTap(page, 'pause-button');
  await expect(page.getByTestId('pause')).toBeVisible();
  expect(await step(page)).toBe('set');
  await page.getByTestId('resume').click();
  await d.run(3500);
  await doubleTap(page, 'finish-set');
  await expect(page.getByTestId('rest')).toBeVisible();
  expect(await step(page)).toBe('rest');
  await expect(page.getByTestId('discomfort-card')).toHaveCount(0);
});

test('the back button in the middle of a set keeps the set', async ({
  page,
}) => {
  await page.goto('./');
  const d = new Drive(page);
  await d.open();
  await d.to('set');
  while ((await shown(page)) < 3) await d.run(250);
  const at = await shown(page);
  await page.goBack();
  await expect(page.getByTestId('guided')).toHaveCount(0);
  // Offered at once, on the page they came back to.
  const draft = page.getByTestId('draft');
  await expect(draft).toBeVisible();
  expect(await draft.innerText()).toMatch(new RegExp(`(${at - 1}|${at}) lần`));
});

test('nothing behind a sheet can be reached, Escape closes the drawer', async ({
  page,
}) => {
  // Where the panel is a drawer.
  await page.setViewportSize({ width: 390, height: 844 });
  const d = new Drive(page);
  await d.open();
  // The page lies under the workout: no tap, no Tab key, no screen reader.
  const free = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('a[href], button')].filter(
          (e) => !e.closest('[inert]') && !e.closest('.ws')
        ).length
    );
  expect(await free()).toBe(0);
  await d.to('set');
  await page.getByTestId('details-toggle').click();
  const details = page.getByTestId('details');
  await expect(details).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).not.toBeInViewport();
  await expect(page.getByTestId('details-toggle')).toBeFocused();
  await page.getByTestId('pause-button').click();
  await expect(page.getByTestId('pause')).toHaveAttribute('role', 'dialog');
  await expect(page.getByTestId('pause')).toBeFocused();
  // Nothing done yet: straight back to the page.
  await page.getByTestId('end-now').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  expect(await free()).toBeGreaterThan(5);
});

test('stopped early: the sets that were planned, not only those done', async ({
  page,
}) => {
  const d = new Drive(page);
  await d.open('reps=3&sets=4&rest=15');
  await d.to('rest');
  await page.getByTestId('stop').click();
  const sum = page.getByTestId('workout-summary');
  await expect(sum).toHaveAttribute('data-end', 'early');
  await expect(page.getByTestId('ended-early')).toBeVisible();
  await expect(page.getByTestId('workout-per-set')).toHaveText(/^Hiệp 1\/4: /);
  await expect(page.getByTestId('advice')).toHaveCount(1);
  // Educational colours come with words, never with a share of a muscle.
  await expect(page.getByTestId('set-muscles')).toBeVisible();
  expect(await page.getByTestId('set-muscles').innerText()).not.toMatch(
    /\d+\s*%/
  );
});

test('one rep, then stop: said that it does not count, and why', async ({
  page,
}) => {
  const d = new Drive(page);
  await d.open('reps=10&sets=1');
  await d.to('set');
  while ((await shown(page)) < 1) await d.run(250);
  await page.getByTestId('exit').click();
  await expect(page.getByTestId('workout-counted')).toHaveText('0 rep');
  await expect(page.getByTestId('unconfirmed')).toContainText(
    'Màn hình đã hiện 1 rep nhưng chưa tính'
  );
  for (const id of ['share-panel', 'history-keep', 'advice'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId('change').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
});

test('sample data in real time is nobody’s workout', async ({ page }) => {
  await page.goto(
    './#/train?src=replay:squat-clean&exercise=squat&reps=20&sets=1&go=1'
  );
  await page.getByTestId('setup-start').click();
  await expect.poll(() => step(page), { timeout: 30_000 }).toBe('set');
  await expect.poll(() => shown(page), { timeout: 30_000 }).toBeGreaterThan(1);
  await page.getByTestId('exit').click();
  await expect(page.getByTestId('sample-note')).toBeVisible();
  for (const id of ['history-keep', 'advice', 'share-panel', 'effort'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  await page.reload();
  await page.goto('./');
  await expect(page.getByTestId('draft')).toHaveCount(0);
});

test('deleted in one tab, gone in the other', async ({ page, context }) => {
  await page.goto('./#/history');
  await put(page, [kept(1), kept(2)]);
  await expect(page.getByTestId('history-row')).toHaveCount(2);
  const other = await context.newPage();
  await other.goto('./#/history');
  await other.getByTestId('history-delete').click();
  await other.getByTestId('history-delete-yes').click();
  await expect(page.getByTestId('history-row')).toHaveCount(0);
  await page.goto('./#/train?exercise=squat');
  await expect(page.getByTestId('advice')).toHaveCount(0);
  // Nothing the first tab does afterwards brings it back.
  await page.goto('./#/history');
  expect(await page.evaluate((k) => localStorage.getItem(k), HISTORY)).toBe(
    null
  );
});

test('a history this version did not write', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./#/history');
  await put(page, [{ ...kept(1), mood: 'good' }], 3);
  await expect(page.getByTestId('history-newer')).toBeVisible();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-remove')).toHaveCount(0);
  const raw = await page.evaluate((k) => localStorage.getItem(k), HISTORY);
  expect(raw).toContain('"version":3');
  expect(raw).toContain('mood');
  // Names that every object has are not exercises.
  await put(
    page,
    ['__proto__', 'constructor', 'gone'].map((exercise, i) =>
      kept(i + 1, { id: `x${i}`, exercise })
    )
  );
  await expect(page.getByTestId('history-row')).toHaveCount(3);
  await page.goto('./#/train?exercise=constructor');
  await expect(page.getByTestId('pick-squat')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(errors).toEqual([]);
});

test('a long history opens in parts', async ({ page }) => {
  await page.goto('./#/history');
  await put(
    page,
    Array.from({ length: 45 }, (_, i) => kept(i + 1))
  );
  const rows = page.getByTestId('history-row');
  await expect(rows).toHaveCount(20);
  await page.getByTestId('history-more').click();
  await page.getByTestId('history-more').click();
  await expect(rows).toHaveCount(45);
  await expect(page.getByTestId('history-more')).toHaveCount(0);
});

test('no room to keep an interrupted workout: said, and still there', async ({
  page,
}) => {
  const d = new Drive(page);
  await d.open();
  await d.to('rest');
  await page.goto('./');
  await expect(page.getByTestId('draft')).toBeVisible();
  await page.evaluate(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.getByTestId('draft-save').click();
  await expect(page.getByTestId('draft-failed')).toBeVisible();
  await expect(page.getByTestId('draft')).toBeVisible();
});

test('by hand: stopping in the middle asks for the number first', async ({
  page,
}) => {
  await page.goto('./#/train?exercise=squat&mode=manual&sets=3&reps=10&go=1');
  const m = page.getByTestId('manual');
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('manual-ask')).toBeVisible();
  // Changed their mind: back to the same set.
  await page.getByTestId('manual-back').click();
  await expect(page.getByTestId('finish-set')).toBeVisible();
  await page.getByTestId('stop').click();
  const more = page
    .getByTestId('manual-value')
    .getByRole('button', { name: 'Thêm' });
  for (let i = 0; i < 4; i++) await more.click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('workout-summary')).toHaveAttribute(
    'data-end',
    'early'
  );
  await expect(page.getByTestId('manual-set')).toHaveText(['4 lần']);
});

test('the language stays as chosen; a link’s own language wins', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'English' }).click();
  await page.goto('./#/learn?exercise=squat');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('./#/learn?exercise=squat&lang=vi');
  await page.reload();
  await expect(page.getByTestId('avatar-role')).toHaveText('Động tác mẫu');
});

test('larger text makes everything larger, and nothing is cut off', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('./#/train?exercise=squat');
  const size = () =>
    page
      .getByTestId('train-next')
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const before = await size();
  await page.addStyleTag({ content: 'html { font-size: 32px }' }).catch(() => {
    // The page's own policy forbids added styles; set it as a script would.
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '32px';
  });
  expect(await size()).toBeCloseTo(before * 2, 0);
  // Half the width is what 200 % zoom leaves.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await page.setViewportSize({ width: 206, height: 457 });
  const d = new Drive(page);
  await d.open('reps=3&sets=1');
  const boxes = await page.evaluate(() =>
    ['mute', 'details-toggle', 'exit'].map((id) => {
      const r = document
        .querySelector(`[data-testid=${id}]`)!
        .getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0;
    })
  );
  expect(boxes).toEqual([true, true, true]);
});

test('leaving while the camera is starting turns it off', async ({ page }) => {
  test.skip(test.info().project.name !== 'chromium', 'needs a fake camera');
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as { __tracks: unknown }).__tracks = tracks;
    media.getUserMedia = async (c) => {
      await new Promise((r) => setTimeout(r, 700));
      const s = await open(c);
      tracks.push(...s.getTracks());
      return s;
    };
  });
  await page.goto('./#/train?exercise=squat&go=1');
  await page.getByTestId('setup-start').click();
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    location.hash = '#/';
  });
  const states = () =>
    page.evaluate(() =>
      (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map(
        (t) => t.readyState
      )
    );
  await expect.poll(async () => (await states()).length).toBeGreaterThan(0);
  await expect
    .poll(async () => (await states()).every((s) => s === 'ended'))
    .toBe(true);
});
