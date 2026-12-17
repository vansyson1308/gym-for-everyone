// Throwaway diagnosis (not for ms-showcase): why the WebKit voice page reloads.
import { expect, test } from '@playwright/test';

test('diag3 voice', async ({ page }) => {
  const t0 = Date.now();
  const log: string[] = [];
  const L = (m: string) => log.push(`${Date.now() - t0} ${m}`);
  await page.addInitScript(() => {
    const T = (m: string) => {
      const a = JSON.parse(sessionStorage.getItem('tr') ?? '[]') as string[];
      a.push(`${Math.round(performance.timeOrigin + performance.now())} ${m}`);
      sessionStorage.setItem('tr', JSON.stringify(a));
    };
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    T(`init nav=${nav?.type} ctl=${!!navigator.serviceWorker?.controller}`);
    navigator.serviceWorker?.addEventListener('controllerchange', () =>
      T('controllerchange')
    );
    addEventListener('pagehide', (e) => T(`pagehide persisted=${e.persisted}`));
    addEventListener('beforeunload', () => T('beforeunload'));
    addEventListener('error', (e) => T(`error ${e.message}`));
    addEventListener('unhandledrejection', (e) => T(`rej ${String(e.reason)}`));
    void navigator.serviceWorker?.getRegistration().then((r) => {
      if (!r) return;
      T(`reg waiting=${!!r.waiting} active=${!!r.active}`);
    });
  });
  page.on('crash', () => L('CRASH'));
  page.on('close', () => L('CLOSE'));
  page.on('console', (m) => L(`console.${m.type()} ${m.text()}`));
  page.on('pageerror', (e) => L(`pageerror ${e.message}`));
  page.on('request', (r) => {
    if (r.isNavigationRequest())
      L(`navreq ${r.url()} from=${r.redirectedFrom()?.url() ?? '-'} sw=${r.serviceWorker() ? 'y' : 'n'}`);
  });
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) L(`framenavigated ${f.url()}`);
  });
  await page.goto('./voice.html');
  await expect(page.getByTestId('voice-page')).toBeVisible();
  L('visible');
  await page.getByTestId('voice-load').click();
  L('clicked');
  let last = '';
  const end = Date.now() + 40_000;
  while (Date.now() < end) {
    const e = await page
      .getByTestId('voice-engine')
      .getAttribute('data-engine', { timeout: 2000 })
      .catch((x: Error) => `ERR ${x.message.split('\n')[0]}`);
    if (e !== last) {
      L(`engine ${e}`);
      last = e ?? 'null';
    }
    if (e === 'pack') break;
    await page.waitForTimeout(150);
  }
  const tr = await page
    .evaluate(() => sessionStorage.getItem('tr'))
    .catch(() => 'n/a');
  console.log(`DIAG3 ${test.info().project.name}\n${log.join('\n')}\nTRACE ${tr} t0=${t0}`);
});
