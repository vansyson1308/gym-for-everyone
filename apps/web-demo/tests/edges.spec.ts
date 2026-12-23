/**
 * What seven independent reviews broke in the squat journey (R21): pain before
 * the first repetition, a second tap too fast, leaving at the wrong moment,
 * another tab, a storage somebody else wrote. Each test failed before its
 * fix. The script clock stands in for the camera (see drive.ts).
 */
import { expect, test, type Page } from '@playwright/test';
import { Drive, shown, step, stored } from './drive';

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
    (rows) => {
      localStorage.setItem('gfe.history.keep', 'yes');
      for (const w of rows)
        localStorage.setItem(`gfe.workout.${w.id}`, JSON.stringify(w));
    },
    workouts.map((w): Row => ({ version, ...w }))
  );
  await page.reload();
}
const oneKept = (page: Page) =>
  page.evaluate(() => {
    const keys = Object.keys(localStorage);
    const k = keys.find((x) => x.startsWith('gfe.workout.'));
    return k ? localStorage.getItem(k) : null;
  });
/** Two real taps with no time between them, on a screen that has settled. */
async function doubleTap(page: Page, id: string) {
  await page.getByTestId(id).scrollIntoViewIfNeeded();
  await expect(page.locator('body')).not.toHaveClass(/settling/);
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
  expect(await oneKept(page)).toBeNull();
});

test('a history this version did not write', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./#/history');
  await put(page, [{ ...kept(1), mood: 'good' }], 3);
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-damaged')).toHaveCount(0);
  const raw = await oneKept(page);
  expect(raw).toContain('"version":3');
  expect(raw).toContain('mood');
  // Names that every object has are not exercises.
  await put(
    page,
    ['__proto__', 'constructor', 'gone'].map((exercise, i) =>
      kept(i + 1, { id: `x${i}`, exercise })
    )
  );
  await expect(page.getByTestId('history-row')).toHaveCount(4);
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

test('a double tap deletes nothing and opens nothing', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('./#/history');
  await put(page, [kept(1), kept(2)]);
  const rows = page.getByTestId('history-row');
  await doubleTap(page, 'history-delete');
  await expect(page.getByTestId('history-delete-yes')).toBeVisible();
  await expect(rows).toHaveCount(2);
  await page.goto('./#/privacy');
  await doubleTap(page, 'delete-all');
  await expect(page.getByTestId('delete-all-yes')).toBeVisible();
  expect(await oneKept(page)).not.toBeNull();
  // Leaving the summary: the tap must not open the lesson behind it.
  const d = new Drive(page);
  await d.open('reps=3&sets=1');
  await d.to('summary');
  await doubleTap(page, 'change');
  await expect(page.getByTestId('train-choose')).toBeVisible();
  // Skipping the check does not skip the 3-2-1 as well.
  await page.setViewportSize({ width: 844, height: 390 });
  await d.open('reps=3&sets=1');
  await doubleTap(page, 'skip');
  await d.run(250);
  expect(await step(page)).toBe('countdown');
});

test('the next workout does not push out the one that was cut off', async ({
  page,
}) => {
  const d = new Drive(page);
  for (let i = 0; i < 2; i++) {
    await d.open('reps=3&sets=2&rest=15');
    await d.to('rest');
    await page.reload();
  }
  await page.goto('./#/train?exercise=squat');
  const draft = page.getByTestId('draft');
  await expect(draft).toContainText('2 buổi tập chưa lưu');
  await expect(draft.getByTestId('history-row')).toHaveCount(2);
  await page.getByTestId('draft-save').click();
  await expect(draft).toHaveCount(0);
  // Those two were kept, and nothing was said about later ones (R23): the
  // next one asks again.
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  await page.goto('./#/train?exercise=squat');
  await expect(draft).toContainText('Có một buổi tập chưa lưu');
  await page.goto('./#/history');
  await expect(page.getByTestId('history-row')).toHaveCount(2);
  await expect(page.getByTestId('history-row').first()).toContainText(
    'dừng sớm'
  );
  expect(
    await page.evaluate(() => localStorage.getItem('gfe.history.keep'))
  ).not.toBe('yes');
});

test('pain that could not be kept still counts after a reload', async ({
  page,
}) => {
  await page.goto('./#/train?exercise=squat');
  await put(page, [kept(1)]);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === window.localStorage)
        throw new DOMException('full', 'QuotaExceededError');
      write.call(this, k, v);
    };
  });
  await page.reload();
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('keep-result')).toHaveAttribute(
    'data-result',
    'full'
  );
  await page.goto('./#/train?exercise=squat');
  await page.reload();
  await expect(page.getByTestId('draft')).toContainText('dừng vì khó chịu');
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
  await expect(page.getByTestId('advice-use')).toHaveCount(0);
});

test('"keep it" that cannot be written says so, and waits', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === window.localStorage)
        throw new DOMException('no', 'QuotaExceededError');
      write.call(this, k, v);
    };
  });
  const d = new Drive(page);
  await d.open('reps=3&sets=1');
  await d.to('summary');
  await page.getByTestId('history-keep').click();
  await expect(page.getByTestId('keep-result')).toHaveAttribute(
    'data-result',
    'full'
  );
  // Closing the summary does not lose what the person asked to keep.
  await page.getByTestId('change').click();
  await expect(page.getByTestId('draft')).toContainText('3 lần');
});

test('the drawer takes the focus, and makes way for the next step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('set');
  await page.getByTestId('details-toggle').click();
  const inside = () =>
    page.evaluate(() => !!document.activeElement?.closest('.wsDrawer'));
  await expect.poll(inside).toBe(true);
  // What it covers cannot be reached.
  expect(
    await page
      .getByTestId('pause-button')
      .evaluate((e) => !!e.closest('[inert]'))
  ).toBe(true);
  await d.to('rest');
  await expect(page.getByTestId('details')).not.toBeInViewport();
  await expect(page.getByTestId('rest')).toBeFocused();
  expect(
    await page.getByTestId('skip').evaluate((e) => !!e.closest('[inert]'))
  ).toBe(false);
});

test('the keyboard never loses its place', async ({ page }) => {
  await page.goto('./#/history');
  await put(page, [kept(1), kept(2)]);
  const lost: string[] = [];
  /** Presses a button with the keyboard; the focus must rest somewhere. */
  const enter = async (id: string, then?: () => Promise<void>) => {
    const b = page.getByTestId(id).first();
    await b.focus();
    await page.keyboard.press('Enter');
    await then?.();
    await page.waitForTimeout(100);
    if (await page.evaluate(() => document.activeElement === document.body))
      lost.push(id);
  };
  await enter('history-remove');
  await enter('history-remove-yes');
  await enter('history-delete');
  await enter('history-delete-yes');
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await enter('skip', () => d.run(250));
  await enter('skip', () => d.run(250));
  expect(await step(page)).toBe('set');
  await enter('pause-button');
  await enter('resume', () => d.run(3500));
  await d.to('rest');
  await enter('skip', () => d.run(250));
  await enter('stop', () => d.run(250));
  await enter('change');
  expect(lost).toEqual([]);
});

test('half the width: every control of the journey fits', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 206, height: 457 });
  const cut: string[] = [];
  /** Controls and words that reach past the edge of the screen. */
  const look = async (where: string) => {
    const out = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'main button, main input, main a, main p, main h1, main h2, main h3, main li, main dd, main output, [data-testid=rest-clock]'
        ),
      ]
        .filter((e) => {
          const s = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          if (s.visibility === 'hidden' || r.width === 0) return false;
          const text = document.createRange();
          text.selectNodeContents(e);
          const right = Math.max(r.right, text.getBoundingClientRect().right);
          return right > innerWidth + 1 || r.left < -1;
        })
        .map(
          (e) =>
            (e as HTMLElement).dataset.testid ?? e.textContent!.slice(0, 30)
        )
    );
    for (const x of out) cut.push(`${where}: ${x}`);
  };
  await page.goto('./#/learn?exercise=squat');
  await expect(page.getByTestId('view-back')).toBeVisible();
  await look('lesson');
  await page.goto('./#/train?exercise=squat&mode=manual&sets=2&reps=5&go=1');
  const m = page.getByTestId('manual');
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await look('by hand');
  await page.getByTestId('finish-set').click();
  await look('by hand, how many');
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('rest')).toBeVisible();
  await look('by hand, rest');
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await look('precheck');
  await d.to('set');
  await look('set');
  await page.getByTestId('pause-button').click();
  await look('pause');
  await page.getByTestId('resume').click();
  await d.to('rest');
  await look('rest');
  await page.getByTestId('skip').click();
  await d.to('summary');
  await look('summary');
  await page.getByTestId('history-keep').check();
  await page.getByTestId('change').click();
  await look('choose');
  await page.goto('./#/history');
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await look('history');
  expect(cut).toEqual([]);
});

test('by hand: how it felt survives a reload, too', async ({ page }) => {
  await page.goto('./#/train?exercise=squat&mode=manual&sets=3&reps=5&go=1');
  const m = page.getByTestId('manual');
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await page.getByTestId('finish-set').click();
  await page.getByTestId('manual-save').click();
  await page.getByTestId('effort-hard').click();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('gfe.draft.v1')))
    .toContain('"effort":"hard"');
});

test('after pain the screen no longer opens with the heavy plan', async ({
  page,
}) => {
  const plan = () =>
    Promise.all(
      ['plan-sets', 'plan-reps'].map((id) =>
        page.getByTestId(id).locator('output').innerText()
      )
    );
  const d = new Drive(page);
  await d.open('reps=20&sets=5&rest=15');
  await d.to('set');
  await page.getByTestId('pause-button').click();
  await page.getByTestId('discomfort').click();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
  expect(await plan()).toEqual(['2', '10']);
  // Nor through a link that asks for more, in the same visit.
  await page.goto('./#/train?exercise=squat&mode=manual&sets=5&reps=20&go=1');
  await expect(page.getByTestId('manual')).toContainText('1/2', {
    timeout: 10_000,
  });
});

test('a plank cut off keeps the seconds held so far', async ({ page }) => {
  await page.goto('./');
  const d = new Drive(page);
  await d.open('hold=20&sets=2&rest=15', 'src=replay:plank&exercise=plank');
  await d.to('set');
  await d.run(8000);
  await page.goBack();
  const draft = page.getByTestId('draft');
  await expect(draft).toBeVisible();
  const held = /(\d+) giây/.exec(await draft.innerText())!;
  expect(Number(held[1])).toBeGreaterThanOrEqual(3);
});

async function beginByHand(page: Page, exercise = 'squat', sets = 1) {
  await page.goto(
    `./#/train?exercise=${exercise}&mode=manual&sets=${sets}&go=1&at=${Date.now()}`
  );
  await expect(page.getByTestId('manual')).toHaveAttribute('data-step', 'set', {
    timeout: 10_000,
  });
}
/** One set by hand to its summary, in a tab of its own. */
async function byHand(page: Page, exercise = 'squat') {
  await beginByHand(page, exercise);
  await page.getByTestId('finish-set').click();
  // A plank finished at once is 0 seconds long, and nothing to keep.
  await page.getByTestId('manual-value').getByRole('button').last().click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('history-keep')).toBeVisible();
}
const saved = (page: Page, how: string) =>
  expect(page.getByTestId('keep-result')).toHaveAttribute('data-result', how);

test('two tabs: a deletion there is one here, until asked for again', async ({
  page,
  context,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(3)]);
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  const other = await context.newPage();
  await other.goto('./#/history');
  await expect(other.getByTestId('history-row')).toHaveCount(2);
  // Deleted there while this workout is still on.
  await other.getByTestId('history-remove').first().click();
  await other.getByTestId('history-remove-yes').click();
  await expect(other.getByTestId('history-row')).toHaveCount(1);
  await page.getByTestId('effort-ok').click();
  await page.getByTestId('stop').click();
  await saved(page, 'gone');
  await expect(page.getByTestId('history-keep')).not.toBeChecked();
  await expect(other.getByTestId('history-row')).toHaveCount(1);
  await page.getByTestId('history-keep').check();
  await saved(page, 'saved');
  await expect(other.getByTestId('history-row')).toHaveCount(2);
});

test('two tabs: "keep it" speaks of one workout, not of the other', async ({
  page,
  context,
}) => {
  // This tab: done, not to be kept, its summary still open.
  await byHand(page);
  await expect(page.getByTestId('history-keep')).not.toBeChecked();
  const other = await context.newPage();
  await byHand(other, 'plank');
  await other.getByTestId('history-keep').check();
  await saved(other, 'saved');
  await expect(page.getByTestId('history-keep')).not.toBeChecked();
  const names = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('gfe.workout.'))
        .map((k) => k.split('#')[1])
        .sort()
    );
  expect(await names()).toEqual(['plank']);
  // Now both kept; unticked there, only that one goes.
  await page.getByTestId('history-keep').check();
  await saved(page, 'saved');
  expect(await names()).toEqual(['plank', 'squat']);
  await other.getByTestId('history-keep').uncheck();
  await expect(page.getByTestId('history-keep')).toBeChecked();
  await page.getByTestId('effort-hard').click();
  await expect.poll(() => oneKept(page)).toContain('"effort":"hard"');
  expect(await names()).toEqual(['squat']);
  await page.getByTestId('change').click();
  expect(await names()).toEqual(['squat']);
});

test('two tabs: everything deleted there, nothing is left here', async ({
  page,
  context,
}) => {
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  await page.goto('./#/train?exercise=squat');
  await expect(page.getByTestId('draft')).toBeVisible();
  const other = await context.newPage();
  await other.goto('./#/privacy');
  await other.getByTestId('delete-all').click();
  await other.getByTestId('delete-all-yes').click();
  await expect(page.getByTestId('draft')).toHaveCount(0);
  await expect(page.getByTestId('advice')).toHaveCount(0);
  expect(await stored(page)).toEqual([]);
});

test('a duplicated tab does not undo what the first one kept', async ({
  page,
  context,
}) => {
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  const [copy] = await Promise.all([
    context.waitForEvent('page'),
    page.evaluate(() => {
      window.open('./#/train?exercise=squat');
    }),
  ]);
  await expect(copy.getByTestId('draft')).toBeVisible();
  await d.to('summary');
  await page.getByTestId('history-keep').check();
  await saved(page, 'saved');
  // Nothing to ask about there any more (R23).
  await expect(copy.getByTestId('draft')).toHaveCount(0);
  await copy.goto('./#/history');
  await expect(copy.getByTestId('history-row')).toHaveCount(1);
  await expect(copy.getByTestId('history-row')).not.toContainText('dừng sớm');
  await saved(page, 'saved');
});

test('pain stays known when its draft is let go', async ({ page }) => {
  await page.goto('./#/train?exercise=squat');
  await put(page, [kept(1, { plan: { ...PLAN, sets: 5, reps: 18 } })]);
  await page.evaluate(() => localStorage.setItem('gfe.history.keep', 'no'));
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  await page.goto('./#/train?exercise=squat');
  await page.reload();
  await page.getByTestId('draft-drop').click();
  await expect(page.getByTestId('draft')).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    await expect(page.getByTestId('advice')).toHaveAttribute(
      'data-kind',
      'rest'
    );
    await expect(page.getByTestId('advice-use')).toHaveCount(0);
    await page.reload();
  }
});

test('by hand: it hurts, and nothing starts again by itself', async ({
  page,
}) => {
  for (const at of ['countdown', 'set']) {
    await page.goto(
      `./#/train?exercise=squat&mode=manual&sets=5&reps=20&go=1&at=${at}`
    );
    const m = page.getByTestId('manual');
    await expect(m).toHaveAttribute('data-step', at, { timeout: 10_000 });
    await page.getByTestId('pause-button').click();
    await page.getByTestId('discomfort').click();
    await expect(page.getByTestId('discomfort-card')).toBeVisible();
    await page.waitForTimeout(1_500);
    await expect(page.getByTestId('discomfort-card')).toBeVisible();
    await expect(m).toHaveAttribute('data-step', 'summary');
    await page.getByTestId('change').click();
    await expect(page.getByTestId('plan-reps')).toContainText('10');
  }
});

test('pain in another tab goes for the plan already on the screen', async ({
  page,
  context,
}) => {
  const reps = page.getByTestId('plan-reps').locator('output');
  await page.goto('./#/train?exercise=squat');
  await put(page, [kept(1, { plan: { ...PLAN, sets: 5, reps: 18 } })]);
  await expect(reps).toHaveText('18');
  // This plan was raised by hand; a workout in progress there changes it
  // no sooner than it hurts.
  await page.getByTestId('plan-reps').getByRole('button').last().click();
  await expect(reps).toHaveText('19');
  const other = await context.newPage();
  await other.goto('./#/train?exercise=squat&mode=manual&sets=1&go=1');
  await other.getByTestId('pause-button').click();
  await expect(reps).toHaveText('19');
  await other.getByTestId('discomfort').click();
  await expect(other.getByTestId('discomfort-card')).toBeVisible();
  await expect(reps).toHaveText('10');
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
});

test('by hand: a set of nothing leaves no line in the history', async ({
  page,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(1)]);
  await page.goto('./#/train?exercise=squat&mode=manual&sets=3&reps=1&go=1');
  await expect(page.getByTestId('manual')).toHaveAttribute('data-step', 'set', {
    timeout: 10_000,
  });
  await page.getByTestId('finish-set').click();
  const less = page
    .getByTestId('manual-value')
    .getByRole('button', { name: 'Bớt' });
  while (await less.isEnabled()) await less.click();
  await page.getByTestId('manual-save').click();
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await page.goto('./#/history');
  await expect(page.getByTestId('history-row')).toHaveCount(1);
});

test('a row deleted: nothing that moves under the finger takes a tap', async ({
  page,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(1), kept(2)]);
  await page.getByTestId('history-remove').last().click();
  await expect(page.locator('body')).not.toHaveClass(/settling/);
  // The links under the list move up as the row goes: they wait, too.
  const taken = await page.evaluate(() => {
    const yes = '[data-testid=history-remove-yes]';
    document.querySelector<HTMLElement>(yes)!.click();
    return [...document.querySelectorAll('a[href], button')].filter(
      (e) => getComputedStyle(e).pointerEvents !== 'none'
    ).length;
  });
  expect(taken).toBe(0);
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.locator('body')).not.toHaveClass(/settling/);
  await page.getByRole('link', { name: 'Riêng tư' }).click();
  await expect(page).toHaveURL(/#\/privacy$/);
});

test('it hurts: the box to keep this workout stays as it was', async ({
  page,
  context,
}) => {
  // Not to be kept, while another tab begins to keep its own.
  await byHand(page);
  const other = await context.newPage();
  await byHand(other, 'plank');
  await other.getByTestId('history-keep').check();
  await saved(other, 'saved');
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  await expect(page.getByTestId('history-keep')).not.toBeChecked();
  await other.goto('./#/history');
  await expect(other.getByTestId('history-row')).toHaveCount(1);
});

/** From now on the browser has no room for this page. */
const noRoom = (page: Page) =>
  page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (this === window.localStorage)
        throw new DOMException('full', 'QuotaExceededError');
      write.call(this, k, v);
    };
  });

test('it hurts, and there is no room: said, and the workout waits', async ({
  page,
}) => {
  await byHand(page);
  await noRoom(page);
  await page.getByTestId('history-keep').check();
  await saved(page, 'full');
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  await expect(page.getByTestId('history-keep')).toBeChecked();
  await saved(page, 'full');
  await page.getByTestId('change').click();
  await expect(page.getByTestId('draft')).toContainText('dừng vì khó chịu');
});

test('two tabs: deleted during the first set, nothing is kept unasked', async ({
  page,
  context,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(2)]);
  await beginByHand(page);
  const other = await context.newPage();
  await other.goto('./#/history');
  await other.getByTestId('history-delete').click();
  await other.getByTestId('history-delete-yes').click();
  await expect(other.getByTestId('history-empty')).toBeVisible();
  await page.getByTestId('finish-set').click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('history-keep')).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await expect(other.getByTestId('history-empty')).toBeVisible();
});

test('a copy of the tab hears of the pain told in the first one', async ({
  page,
  context,
}) => {
  await byHand(page);
  await page.getByTestId('effort-easy').click();
  const mine = await page.evaluate(() =>
    sessionStorage.getItem('gfe.draft.v1')
  );
  const copy = await context.newPage();
  await copy.goto('./');
  await copy.evaluate((x) => sessionStorage.setItem('gfe.draft.v1', x!), mine);
  await copy.goto('./#/train?exercise=squat');
  await copy.reload();
  await expect(copy.getByTestId('draft')).toBeVisible();
  await page.getByTestId('discomfort').click();
  await page.getByTestId('history-keep').check();
  await saved(page, 'saved');
  const advice = copy.getByTestId('advice');
  await expect(advice).toHaveAttribute('data-kind', 'rest');
  // Kept there: nothing to ask here any more (R23).
  await expect(copy.getByTestId('draft')).toHaveCount(0);
  await copy.reload();
  await expect(advice).toHaveAttribute('data-kind', 'rest');
});

test('pain told late: a workout done before that is no answer to it', async ({
  page,
  context,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(2)]);
  await byHand(page);
  const other = await context.newPage();
  await byHand(other);
  await other.getByTestId('effort-easy').click();
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  await saved(page, 'saved');
  await page.getByTestId('change').click();
  for (const p of [page, other]) {
    await p.goto('./#/train?exercise=squat');
    await expect(p.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
  }
});

test('the history deleted to make room: what did not fit still waits', async ({
  page,
}) => {
  await page.goto('./#/history');
  await put(page, [kept(2)]);
  await beginByHand(page, 'squat', 2);
  await page.getByTestId('finish-set').click();
  await page.getByTestId('manual-save').click();
  await expect(page.getByTestId('manual')).toHaveAttribute('data-step', 'rest');
  await noRoom(page);
  await page.getByTestId('stop').click();
  await page.getByTestId('discomfort').click();
  await saved(page, 'full');
  await page.getByTestId('change').click();
  await page.goto('./#/history');
  await page.getByTestId('history-delete').click();
  await page.getByTestId('history-delete-yes').click();
  await expect(page.getByTestId('history-row')).toHaveCount(0);
  await page.goto('./#/train?exercise=squat');
  await expect(page.getByTestId('draft')).toContainText('dừng vì khó chịu');
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'rest');
});

test('a reload is not a tap: no workout starts by itself', async ({ page }) => {
  const m = page.getByTestId('manual');
  await page.goto('./#/train?exercise=squat&mode=manual&sets=5&reps=20&go=1');
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await page.getByTestId('pause-button').click();
  await page.getByTestId('discomfort').click();
  await expect(page.getByTestId('discomfort-card')).toBeVisible();
  const calm = async () => {
    await expect(page.getByTestId('train-choose')).toBeVisible();
    await expect(page.getByTestId('plan-reps')).toContainText('10');
    await expect(page.getByTestId('draft')).toContainText('dừng vì khó chịu');
  };
  await page.reload();
  await calm();
  await page.goto('./#/history');
  await expect(page.getByTestId('history')).toBeVisible();
  await page.goBack();
  await calm();
  // The one tap on the home page: the same.
  await page.goto('./');
  await page.getByTestId('home-replay').waitFor();
  await page.evaluate(() => {
    window.location.hash = '#/train?src=replay:squat-clean&quick=1&sets=1';
  });
  await expect(page.getByTestId('guided')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('guided')).toHaveCount(0);
});

test('after pain a link says why its plan is lower', async ({ page }) => {
  await page.goto('./#/history');
  await put(page, [kept(1, { exercise: 'plank', end: 'discomfort' })]);
  await page.goto('./#/train?exercise=squat&sets=5&reps=20&go=1');
  await expect(page.getByTestId('setup')).toContainText('Bạn đã báo đau');
  await page.goto('./#/train?exercise=squat');
  const note = page.getByTestId('plan-after-pain');
  await expect(note).toBeVisible();
  // Raised by hand, it is the person's own plan.
  await page.getByTestId('plan-reps').getByRole('button').last().click();
  await expect(note).toHaveCount(0);
});

test('pain in another tab does not renumber the sets of this one', async ({
  page,
  context,
}) => {
  const d = new Drive(page);
  await d.open('reps=3&sets=5&rest=15');
  await d.to('set');
  const other = await context.newPage();
  await byHand(other);
  await other.getByTestId('discomfort').click();
  await expect(other.getByTestId('discomfort-card')).toBeVisible();
  await other.getByTestId('history-keep').check();
  await d.run(500);
  await expect(page.getByTestId('guided')).toContainText('1/5');
});

test('a history that cannot be read is not an empty one', async ({ page }) => {
  await page.goto('./#/history');
  await put(page, [
    kept(1),
    // What the version before R21 kept of a plank: no seconds.
    kept(2, {
      exercise: 'plank',
      plan: null,
      sets: [{ counted: 0, goodForm: 0 }],
    }),
  ]);
  const plank = page.getByTestId('history-row').last();
  await expect(plank).toContainText('không ghi số giây');
  await expect(plank).not.toContainText('0 lần');
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k: string) {
      if (k.startsWith('gfe.workout.')) throw new DOMException('no');
      return read.call(this, k);
    };
  });
  await page.reload();
  await expect(page.getByTestId('history-unreadable')).toBeVisible();
  await expect(page.getByTestId('history-empty')).toHaveCount(0);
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

test('two tabs: everything deleted there, the voice page here hears it', async ({
  page,
  context,
}) => {
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  await d.to('rest');
  const held = () =>
    page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.startsWith('gfe.'))
    );
  await page.goto('./voice.html');
  await expect(page.getByRole('button').first()).toBeVisible();
  expect(await held()).toEqual(['gfe.draft.v1']);
  const other = await context.newPage();
  await other.goto('./#/privacy');
  await other.getByTestId('delete-all').click();
  await other.getByTestId('delete-all-yes').click();
  await expect.poll(held).toEqual([]);
});

test('two tabs: pain unticked there is still known here', async ({
  page,
  context,
}) => {
  await page.goto('./#/train?exercise=squat');
  await put(page, [kept(1, { plan: { ...PLAN, sets: 4, reps: 18 } })]);
  const reps = page.getByTestId('plan-reps').locator('output');
  await expect(reps).toHaveText('18');
  const other = await context.newPage();
  await other.goto('./#/train?exercise=squat&mode=manual&sets=1&go=1');
  await other.getByTestId('pause-button').click();
  await other.getByTestId('discomfort').click();
  await expect(reps).toHaveText('10');
  await other.getByTestId('history-keep').uncheck();
  await expect
    .poll(async () =>
      (await stored(page)).filter((k) => k.startsWith('gfe.workout.'))
    )
    .toHaveLength(1);
  // Opened anew, the choose screen would take up the plan of the day before.
  await page.reload();
  await expect(reps).toHaveText('10');
  await expect(page.getByTestId('draft')).toHaveCount(0);
});

test('after pain, "once more" does not go above the start', async ({
  page,
  context,
}) => {
  await page.goto('./#/train?exercise=squat&mode=manual&sets=1&reps=20&go=1');
  const m = page.getByTestId('manual');
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await expect(page.getByTestId('manual-target')).toContainText('20');
  const other = await context.newPage();
  await other.goto('./');
  await put(other, [kept(0, { end: 'discomfort', exercise: 'plank' })]);
  await page.getByTestId('finish-set').click();
  await page.getByTestId('manual-save').click();
  await page.getByTestId('again').click();
  await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
  await expect(page.getByTestId('manual-target')).toContainText('10');
});
