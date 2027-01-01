/**
 * A guided workout on a script clock (`drive=1`): a preview set stands in
 * for the camera, and the test moves the time.
 */
import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __gfeSeek?: (ms: number) => Promise<number>;
  }
}

export const step = (page: Page) =>
  page.getByTestId('guided').getAttribute('data-step');

/** A driven workout: the script clock moves in frames of 250 ms. */
export class Drive {
  t = 0;
  constructor(readonly page: Page) {}
  async open(
    query = 'reps=4&sets=2&rest=15',
    set = 'src=replay:squat-clean&exercise=squat'
  ) {
    this.t = 0;
    await this.page.goto(
      `./#/train?${set}&${query}&drive=1&go=1&case=${Date.now()}`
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

export const shown = async (page: Page) =>
  parseInt(await page.getByTestId('count').innerText(), 10) || 0;
/** Every key in the page's two stores. */
export const stored = (page: Page) =>
  page.evaluate(() =>
    [localStorage, sessionStorage].flatMap((s) =>
      Array.from({ length: s.length }, (_, i) => s.key(i)!)
    )
  );

/**
 * Back in a Chromium tab to the page before `url`, kept by the browser or
 * not. The browser does it, as with its own button: a script that calls
 * `history.go` may lose its page before it has answered (109 of 300 times
 * under load).
 */
export async function backBefore(page: Page, url: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const { entries } = await cdp.send('Page.getNavigationHistory');
  const at = entries.findIndex((e) => e.url.includes(url));
  await cdp.send('Page.navigateToHistoryEntry', {
    entryId: entries[at - 1]!.id,
  });
  await cdp.detach();
}
