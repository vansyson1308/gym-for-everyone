/**
 * The squat from the lesson to the next workout (R21): learn, set up, pause,
 * rest longer, say how it felt or that something hurts, an honest summary,
 * a suggestion that comes back, recovery after a reload, and deletion.
 * No camera: the fake one feeds a preview set on a script clock.
 */
import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
  }
}

const step = (page: Page) =>
  page.getByTestId('guided').getAttribute('data-step');

/** A driven workout: the script clock moves in frames of 250 ms. */
class Drive {
  t = 0;
  constructor(readonly page: Page) {}
  async open(query = 'reps=4&sets=2&rest=15') {
    this.t = 0;
    await this.page.goto(
      `./#/train?src=replay:squat-clean&exercise=squat&${query}&drive=1&go=1&case=${Date.now()}`
    );
    await this.page.getByTestId('setup-start').click();
    await this.page.waitForFunction(
      () => typeof window.__gfeSeek === 'function'
    );
    await expect
      .poll(() => step(this.page), { timeout: 15_000 })
      .toBe('precheck');
  }
  async run(ms: number) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 250;
      await this.page.evaluate((x) => window.__gfeSeek!(x), this.t);
    }
  }
  async to(want: string, limit = 120_000) {
    for (const end = this.t + limit; this.t < end;) {
      await this.run(250);
      if ((await step(this.page)) === want) return;
    }
    throw new Error(`never reached ${want}; at ${await step(this.page)}`);
  }
}

const shown = async (page: Page) =>
  parseInt(await page.getByTestId('count').innerText(), 10) || 0;
const stored = (page: Page) =>
  page.evaluate(() =>
    [localStorage, sessionStorage].flatMap((s) =>
      Array.from({ length: s.length }, (_, i) => s.key(i)!)
    )
  );

test('lesson: purpose, reference movement, stance, muscles, limits', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.getByTestId('home-lesson').click();
  await expect(page.getByTestId('lesson')).toBeVisible();
  // Whose figure this is, and that nobody has reviewed it yet.
  await expect(page.getByTestId('avatar-role')).toHaveText('Động tác mẫu');
  await expect(page.getByTestId('reference-review')).toContainText(
    'chưa được huấn luyện viên duyệt'
  );
  const player = page.getByTestId('player');
  await page.getByTestId('phase-bottom').click();
  await expect(player).toHaveAttribute('data-phase', 'bottom');
  await expect(player).toHaveAttribute('data-playing', 'false');
  const at = await player.getAttribute('data-t');
  await page.waitForTimeout(300);
  expect(await player.getAttribute('data-t')).toBe(at);
  // Four sides, each its own picture; the figure stays in sight.
  const pictures = new Set<string>();
  for (const v of ['side', 'half', 'front', 'back']) {
    await page.getByTestId(`view-${v}`).click();
    await expect(player).toHaveAttribute('data-view', v);
    await expect(page.getByTestId('reference')).toBeInViewport({ ratio: 0.9 });
    await page.waitForTimeout(80);
    pictures.add(
      await page
        .locator('.refCanvas')
        .evaluate((c) => (c as HTMLCanvasElement).toDataURL())
    );
  }
  expect(pictures.size).toBe(4);
  await page.getByTestId('play').click();
  await expect.poll(() => player.getAttribute('data-phase')).not.toBe('bottom');
  // A stance to try, not a rule.
  const feet = () => page.getByTestId('feet-top').innerHTML();
  const before = await feet();
  await page.getByTestId('width-wide').click();
  expect(await feet()).not.toBe(before);
  await expect(page.getByTestId('stance')).toContainText(
    'Không có một độ rộng hay một góc đúng cho mọi người'
  );
  await expect(page.getByTestId('muscles-main')).toHaveText('Đùi trước');
  await expect(page.getByTestId('muscles-support')).toContainText('Mông');
  await expect(page.getByTestId('scope')).toContainText('độ sâu');
  const text = await page.getByTestId('lesson').innerText();
  // Scenario 10, and no invented measurement of a muscle.
  expect(text).toMatch(/Camera không thể cho biết bạn có bị vẹo cột sống/);
  expect(text).toMatch(/nhân viên y tế/);
  expect(text).not.toMatch(/kích hoạt cơ|\d+\s*%/);
  await page.getByTestId('lesson-train').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
  await expect(page.getByTestId('avatar-role')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('lesson in English, and still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#/learn?exercise=squat');
  await expect(page.getByTestId('player')).toHaveAttribute(
    'data-playing',
    'false'
  );
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByTestId('avatar-role')).toHaveText(
    'Reference movement'
  );
  const text = await page.getByTestId('lesson').innerText();
  expect(text).not.toMatch(
    /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i
  );
});

test('pause, a longer rest, how it felt, summary, next time', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const d = new Drive(page);
  await d.open();
  await d.to('set');
  await expect(page.getByTestId('avatar-role')).toHaveText('Phát lại');
  while ((await shown(page)) < 2) await d.run(250);
  await page.getByTestId('pause-button').click();
  await expect(page.getByTestId('pause')).toHaveAttribute('data-reason', 'tap');
  await expect(page.getByTestId('pause-done')).toHaveText(
    'Hiệp này đã đếm 2 lần.'
  );
  // Nothing counts while paused, however long it lasts.
  await d.run(12_000);
  await expect(page.getByTestId('pause-done')).toHaveText(
    'Hiệp này đã đếm 2 lần.'
  );
  await page.getByTestId('resume').click();
  await d.run(500);
  await expect(page.getByTestId('countdown')).toHaveText(/[1-3]/);
  await d.to('rest');
  await expect(page.getByTestId('last-set')).toContainText('Đếm được 4 lần.');
  // More rest is one tap, and it is there in the clock.
  await page.getByTestId('rest-more').click();
  await d.run(250);
  await expect(page.getByTestId('rest-clock')).toHaveText(/00:4[45]/);
  await page.getByTestId('effort-ok').click();
  await d.run(5_000);
  await page.getByTestId('skip').click();
  await d.run(250);
  // "Not ready" goes back to rest instead of pushing on.
  expect(await step(page)).toBe('countdown');
  await page.getByTestId('not-ready').click();
  await d.run(250);
  expect(await step(page)).toBe('rest');
  await page.getByTestId('skip').click();
  await d.to('summary');
  const sum = page.getByTestId('workout-summary');
  await expect(sum).toHaveAttribute('data-end', 'done');
  await expect(page.getByTestId('workout-counted')).toHaveText('8 rep');
  await expect(sum).toContainText('Quan sát đủ để nhận xét 8 lần.');
  // Nothing seen is not praise for perfect form.
  await expect(page.getByTestId('workout-correction')).toContainText(
    'chưa thấy điều gì cần nhắc'
  );
  await page.getByTestId('effort-ok').click();
  await expect(page.getByTestId('advice')).toHaveAttribute('data-kind', 'same');
  await page.getByTestId('history-keep').check();
  await expect(page.getByTestId('keep-result')).toHaveText(
    'Đã lưu trên máy này.'
  );
  await page.getByTestId('change').click();
  // Back on the choose screen, and after a new visit, the suggestion stands.
  await page.goto('./#/train?exercise=squat');
  await page.reload();
  await expect(page.getByTestId('draft')).toHaveCount(0);
  await expect(page.getByTestId('advice')).toContainText('Gợi ý từ buổi trước');
  await page.getByTestId('advice-use').click();
  await expect(page.getByTestId('advice')).toHaveCount(0);
  await page.getByTestId('history-all').click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-row')).toContainText('Vừa sức');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('history-export').click(),
  ]);
  expect(file.suggestedFilename()).toBe('gym-for-everyone.json');
  // Deleting asks once, then nothing is left, and the page still works.
  await page.getByTestId('history-delete').click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await page.getByTestId('history-delete-yes').click();
  await expect(page.getByTestId('history-delete-result')).toHaveAttribute(
    'data-result',
    'gone'
  );
  await expect(page.getByTestId('history-empty')).toBeVisible();
  expect(await stored(page)).toEqual([]);
  await page.goto('./#/train?exercise=squat');
  await expect(page.getByTestId('advice')).toHaveCount(0);
  await expect(page.getByTestId('train-next')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('something hurts: the workout ends, no cheer, no target', async ({
  page,
}) => {
  const d = new Drive(page);
  await d.open();
  await d.to('rest');
  await page.getByTestId('discomfort').click();
  const card = page.getByTestId('discomfort-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('115');
  await expect(card).toContainText('App không chẩn đoán được');
  for (const id of [
    'share-panel',
    'install-prompt',
    'again',
    'effort',
    'workout-correction',
    'advice',
  ])
    await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId('history-keep').check();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('advice')).toContainText(
    'Chưa đặt mục tiêu cho buổi sau'
  );
  await expect(page.getByTestId('advice-use')).toHaveCount(0);
});

test('leaving in the middle keeps what was done', async ({ page }) => {
  const d = new Drive(page);
  await d.open();
  await d.to('set');
  while ((await shown(page)) < 2) await d.run(250);
  await page.getByTestId('exit').click();
  await expect(page.getByTestId('workout-summary')).toHaveAttribute(
    'data-end',
    'early'
  );
  await expect(page.getByTestId('workout-counted')).toHaveText('2 rep');
  // With nothing done yet, leaving just leaves.
  await page.getByTestId('change').click();
  await d.open();
  await d.to('countdown');
  await page.getByTestId('exit').click();
  await expect(page.getByTestId('train-choose')).toBeVisible();
});

test('a reload in the middle: the sets are there, once', async ({ page }) => {
  const d = new Drive(page);
  await d.open();
  await d.to('rest');
  await page.reload();
  await page.goto('./');
  const draft = page.getByTestId('draft');
  await expect(draft).toContainText('4 lần');
  await page.getByTestId('draft-save').click();
  await expect(draft).toHaveCount(0);
  await page.reload();
  await expect(draft).toHaveCount(0);
  await page.getByTestId('home-history').click();
  await expect(page.getByTestId('history-row')).toHaveCount(1);
  await expect(page.getByTestId('history-row')).toContainText('dừng sớm');
  await page.getByTestId('history-remove').click();
  await expect(page.getByTestId('history-empty')).toBeVisible();
});

test('damaged history and a full storage are said, not hidden', async ({
  page,
}) => {
  await page.goto('./');
  await page.evaluate(() =>
    localStorage.setItem('gfe.history.v2', '{"version":2,"workouts":[')
  );
  await page.goto('./#/history');
  await page.reload();
  await expect(page.getByTestId('history-damaged')).toBeVisible();
  // The browser refuses to write: the result stays on the screen.
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith('gfe.history.v2'))
        throw new DOMException('full', 'QuotaExceededError');
      set.call(this, k, v);
    };
  });
  await page.reload();
  const d = new Drive(page);
  await d.open('reps=3&sets=1');
  await d.to('summary');
  await page.getByTestId('history-keep').check();
  await expect(page.getByTestId('keep-result')).toHaveAttribute(
    'data-result',
    'full'
  );
  await expect(page.getByTestId('workout-counted')).toHaveText('3 rep');
});

test('without the camera: typed in, and never shown as measured', async ({
  page,
}) => {
  await page.goto(
    './#/train?exercise=squat&mode=manual&sets=2&reps=10&rest=15'
  );
  await page.getByTestId('train-next').click();
  const m = page.getByTestId('manual');
  await expect(m).toBeVisible();
  await expect(page.getByTestId('manual-badge')).toHaveText(
    'Tự ghi, camera không đo'
  );
  for (const [set, taps] of [
    [1, 0],
    [2, 2],
  ] as const) {
    await expect(m).toHaveAttribute('data-step', 'set', { timeout: 10_000 });
    if (set === 1) {
      await page.getByTestId('pause-button').click();
      await expect(page.getByTestId('pause')).toBeVisible();
      await page.getByTestId('resume').click();
      await expect(page.getByTestId('pause')).toHaveCount(0);
      await expect(page.getByTestId('finish-set')).toBeVisible({
        timeout: 6_000,
      });
      await expect(page.locator('.wsOverlay')).toHaveCount(0, {
        timeout: 6_000,
      });
    }
    await page.getByTestId('finish-set').click();
    for (let i = 0; i < taps; i++)
      await page
        .getByTestId('manual-value')
        .getByRole('button', { name: 'Bớt' })
        .click();
    await page.getByTestId('manual-save').click();
    if (set === 1) {
      await expect(page.getByTestId('rest')).toBeVisible();
      await page.getByTestId('skip').click();
    }
  }
  await expect(m).toHaveAttribute('data-step', 'summary');
  await expect(page.getByTestId('manual-set')).toHaveText(['10 lần', '8 lần']);
  await expect(page.getByTestId('manual-badge')).toBeVisible();
  // No form number, no share card with a count nobody measured.
  const text = await m.innerText();
  expect(text).not.toMatch(/Đạt form|Quan sát đủ/);
  await expect(page.getByTestId('share-panel')).toHaveCount(0);
  await page.getByTestId('history-keep').check();
  await page.getByTestId('change').click();
  await expect(page.getByTestId('history-row')).toContainText('tự ghi');
});

test('no screen of the journey scrolls sideways at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const wide = () =>
    page.evaluate(() => {
      const over = [...document.querySelectorAll('main *')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1);
        })
        .map((e) => `${e.tagName}.${(e as HTMLElement).className}`);
      return document.documentElement.scrollWidth > innerWidth
        ? ['page', ...over]
        : over.filter((x) => x.startsWith('BUTTON'));
    });
  await page.goto('./#/learn?exercise=squat');
  await expect(page.getByTestId('lesson')).toBeVisible();
  expect(await wide()).toEqual([]);
  const d = new Drive(page);
  await d.open('reps=3&sets=2&rest=15');
  expect(await wide()).toEqual([]);
  await d.to('set');
  await page.getByTestId('pause-button').click();
  expect(await wide()).toEqual([]);
  await page.getByTestId('resume').click();
  await d.to('rest');
  expect(await wide()).toEqual([]);
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('workout-summary')).toBeVisible();
  expect(await wide()).toEqual([]);
});

/**
 * Hard pictures, made from the same joint data: the page asks for a preview
 * set and gets one with the damage a bad camera place does. Nothing in the
 * page knows about it.
 */
test.describe('what the camera cannot see', () => {
  test.use({ serviceWorkers: 'block' });
  /** One frame: `[ms, x, y, visibility, x, y, visibility, …]`. */
  type Frame = number[];
  const vis = (f: Frame, joint: number, v: number) => {
    f[1 + joint * 3 + 2] = v;
  };
  async function damage(page: Page, change: (f: Frame, i: number) => void) {
    await page.route('**/data/preview/squat-clean.json', async (route) => {
      const res = await route.fetch();
      const set = (await res.json()) as { frames: Frame[] };
      set.frames.forEach(change);
      await route.fulfill({ response: res, json: set });
    });
  }
  /** To the summary; every correction and hint seen on the way. */
  async function watch(d: Drive) {
    const seen = { corrections: new Set<string>(), hints: new Set<string>() };
    for (let i = 0; i < 480; i++) {
      await d.run(250);
      const now = await d.page.evaluate(() => ({
        step: document
          .querySelector('[data-testid=guided]')
          ?.getAttribute('data-step'),
        hint: document.querySelector('[data-testid=hint]')?.textContent,
        fix: document.querySelector('[data-testid=correction]')?.textContent,
      }));
      if (now.hint) seen.hints.add(now.hint);
      if (now.fix) seen.corrections.add(now.fix);
      if (now.step === 'summary') return seen;
    }
    throw new Error('no summary');
  }

  test('feet out of the picture: said, and no verdict on heels', async ({
    page,
  }) => {
    await damage(page, (f) => {
      for (const j of [27, 28, 29, 30, 31, 32]) vis(f, j, 0.05);
    });
    const d = new Drive(page);
    await d.open('reps=4&sets=1');
    await page.getByTestId('skip').click();
    // The set ends by hand: what is counted without ankles is the engine's.
    await d.to('set');
    await d.run(12_000);
    await expect(page.getByTestId('hint')).toContainText(
      /Chưa thấy rõ (cổ chân|bàn chân)/
    );
    await page.getByTestId('exit').click();
    // Nothing could be measured, so there is nothing to sum up or to keep.
    await expect(page.getByTestId('train-choose')).toBeVisible();
    await expect(page.getByTestId('draft')).toHaveCount(0);
  });

  test('heels hidden only: counted, but not called good form', async ({
    page,
  }) => {
    await damage(page, (f) => {
      for (const j of [29, 30, 31, 32]) vis(f, j, 0.05);
    });
    const d = new Drive(page);
    await d.open('reps=4&sets=1');
    await d.to('countdown').catch(async () => {
      await page.getByTestId('skip').click();
    });
    const seen = await watch(d);
    expect([...seen.hints].join()).toContain('bàn chân');
    await expect(page.getByTestId('workout-counted')).toHaveText('4 rep');
    const sum = page.getByTestId('workout-summary');
    await expect(sum).toContainText('4 lần chưa rõ bàn chân');
    await expect(sum).toContainText('Camera chưa quan sát đủ để nhận xét');
    await expect(sum).not.toContainText('4/4');
  });

  test('low light: joints lost again and again, no false accusation', async ({
    page,
  }) => {
    // A third of every second without a person.
    await damage(page, (f) => {
      if (f[0]! % 1000 < 330) for (let j = 0; j < 33; j++) vis(f, j, 0.02);
    });
    const d = new Drive(page);
    await d.open('reps=4&sets=1');
    await page.getByTestId('skip').click();
    await d.to('set');
    await d.run(20_000);
    if ((await step(page)) !== 'summary')
      await page.getByTestId('exit').click();
    await expect(page.getByTestId('correction')).toHaveCount(0);
    const text = await page.getByTestId('guided').innerText();
    expect(text).not.toMatch(/Cần sửa|4\/4/);
  });

  test('someone else walks in: the rep is not judged as one person', async ({
    page,
  }) => {
    // In the fourth rep's way up the tracker jumps to a smaller figure on
    // the other side for a second, then back.
    await damage(page, (f) => {
      if (f[0]! < 10_000 || f[0]! > 11_000) return;
      for (let j = 0; j < 33; j++) {
        f[1 + j * 3] = 0.1 + f[1 + j * 3]! * 0.4;
        f[2 + j * 3] = 0.3 + f[2 + j * 3]! * 0.4;
      }
    });
    const d = new Drive(page);
    await d.open('reps=4&sets=1');
    await d.to('set');
    const seen = await watch(d);
    const sum = page.getByTestId('workout-summary');
    expect([...seen.hints].join()).toContain('Đang nhận lại bạn');
    await expect(page.getByTestId('workout-counted')).toHaveText('4 rep');
    await expect(sum).toContainText(
      'Quan sát đủ để nhận xét 3 lần. 1 lần bị mất dấu giữa chừng.'
    );
    await expect(page.getByTestId('workout-per-set')).toHaveText(
      'Hiệp 1/1: 3/3'
    );
    // Not the green card: one rep was not seen.
    await expect(page.getByTestId('workout-correction')).toHaveClass(/info/);
    expect(seen.corrections.size).toBe(0);
  });
});
