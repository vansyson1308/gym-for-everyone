/** Throwaway WebKit diagnosis of the voice pack load (not for ms-showcase). */
import { expect, test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

const out: Record<string, unknown> = {};
test.afterAll(() => {
  mkdirSync('../../.cache/web-demo', { recursive: true });
  writeFileSync('../../.cache/web-demo/diag.json', JSON.stringify(out, null, 2));
  console.log('DIAG', JSON.stringify(out, null, 2));
});

function watch(page: import('@playwright/test').Page, log: string[]) {
  page.on('crash', () => log.push('CRASH'));
  page.on('console', (m) => log.push(`console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) log.push(`nav ${f.url()}`);
  });
}

async function engineTrace(page: import('@playwright/test').Page, ms: number) {
  const seen: string[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const e = await page
      .getByTestId('voice-engine')
      .getAttribute('data-engine', { timeout: 2000 })
      .catch((x) => `ERR ${String(x).slice(0, 80)}`);
    if (seen[seen.length - 1] !== e) seen.push(String(e));
    await page.waitForTimeout(200);
  }
  return seen;
}

test('A: voice page as the test does it', async ({ page }) => {
  const log: string[] = [];
  watch(page, log);
  await page.goto('./voice.html');
  await page.getByTestId('voice-load').click();
  const trace = await engineTrace(page, 20_000);
  out[`A-${test.info().project.name}`] = { trace, log };
});

test('B: after the worker controls the page', async ({ page }) => {
  const log: string[] = [];
  watch(page, log);
  await page.goto('./voice.html');
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.waitForTimeout(3000);
  const controlled = await page.evaluate(
    () => !!navigator.serviceWorker?.controller
  );
  await page.getByTestId('voice-load').click();
  const trace = await engineTrace(page, 20_000);
  out[`B-${test.info().project.name}`] = { controlled, trace, log };
});

for (const mode of ['parallel', 'serial'] as const) {
  test(`C: raw decode ${mode}, no worker`, async ({ browser }) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const log: string[] = [];
    watch(page, log);
    await page.goto('./voice.html');
    const r = await page
      .evaluate(async (m) => {
        const res: string[] = [];
        const man = (await (await fetch('voice/manifest.json')).json()) as {
          clips: Record<string, { file: string }>;
        };
        const ac = new AudioContext();
        res.push(`ctx ${ac.state} ${ac.sampleRate}`);
        const one = async (f: string) => {
          const buf = await (await fetch(`voice/${f}`)).arrayBuffer();
          const t0 = performance.now();
          try {
            await crypto.subtle.digest('SHA-256', buf);
          } catch (e) {
            res.push(`${f} digest ${String(e)}`);
          }
          try {
            const b = await ac.decodeAudioData(buf);
            return `${f} ok ${b.duration.toFixed(2)}s ${(performance.now() - t0).toFixed(0)}ms`;
          } catch (e) {
            return `${f} decode ${String(e)}`;
          }
        };
        const files = Object.values(man.clips).map((c) => c.file);
        if (m === 'parallel') res.push(...(await Promise.all(files.map(one))));
        else for (const f of files) res.push(await one(f));
        return res;
      }, mode)
      .catch((e) => [`evaluate failed: ${String(e).slice(0, 300)}`]);
    out[`C-${mode}-${test.info().project.name}`] = {
      bad: r.filter((x) => !/ ok /.test(x)),
      okCount: r.filter((x) => / ok /.test(x)).length,
      sample: r.slice(0, 4),
      log,
    };
    await ctx.close();
    expect(true).toBe(true);
  });
}
