/**
 * Emulator smoke test of the Android app (R33, docs/adr/0037-android-package.md).
 * Runs inside reactivecircus/android-emulator-runner with one emulator
 * attached (.github/workflows/android-shell.yml):
 *
 *   yarn tsx tools/device/shell-smoke.ts debug   <debug.apk>   <out-dir>
 *   yarn tsx tools/device/shell-smoke.ts release <release.apk> <out-dir>
 *
 * debug: the page is driven through the WebView's DevTools socket (debuggable
 * builds only) and Android's own permission dialog through `uiautomator`:
 *  1. the home page renders (from the APK, no network);
 *  2. the no-camera sample counts to 5/5 and ends with "5 rep";
 *  3. its result card opens Android's share sheet, and is saved through
 *     Android's "save" screen, byte for byte;
 *  4. a page that does not load shows the load error, not the "WebView too
 *     old" text, and its button leads home;
 *  5. "Thử ngay 5 squat": the health check comes first, with no camera
 *     dialog yet; answered "no", then Android's CAMERA dialog. "Don't allow"
 *     first: the page says how to allow it, and its retry asks again;
 *     allowed then: the emulator's front camera delivers frames and the
 *     precheck shows;
 *  6. system Back goes back in the page's history; the app stays open.
 * release: the store build (R8, signed with a throwaway key in CI) starts,
 * shows its home page to `uiautomator` and does not crash.
 * Fails on any step, a crash or ANR of the app, or a CSP violation.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  allowButton,
  centre,
  crashLines,
  denyButton,
  devtoolsSocket,
  globalConfiguration,
  parseUiDump,
  permissionDialogShowing,
  permissionGranted,
  relaunches,
  saveButton,
  SHELL_PACKAGE as PKG,
  type UiNode,
  webViewVersion,
} from './shellLib';

const [mode, apk, outArg] = process.argv.slice(2);
if ((mode !== 'debug' && mode !== 'release') || !apk || !outArg) {
  console.error('usage: shell-smoke.ts debug|release <apk> <out-dir>');
  process.exit(2);
}
const OUT = path.resolve(outArg);
mkdirSync(path.join(OUT, 'screens'), { recursive: true });
const HEALTH_QUESTIONS = [
  'heart',
  'dizzy',
  'joints',
  'condition',
  'pregnant',
  'recent',
];

const failures: string[] = [];
const facts: Record<string, unknown> = { mode };
const steps: Array<{ step: string; ok: boolean; ms: number; note?: string }> =
  [];
const consoleLines: string[] = [];

const adb = (...args: string[]) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const adbQuiet = (...args: string[]) => {
  try {
    return adb(...args);
  } catch {
    return '';
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function screenshot(name: string): void {
  try {
    const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], {
      maxBuffer: 64 * 1024 * 1024,
    });
    writeFileSync(path.join(OUT, 'screens', `${name}.png`), png);
  } catch {
    /* a missing picture is not a failure */
  }
}

function uiNodes() {
  // A failed dump must not leave the previous screen to be read again.
  adbQuiet('shell', 'rm', '-f', '/sdcard/gfe-ui.xml');
  adbQuiet('shell', 'uiautomator', 'dump', '/sdcard/gfe-ui.xml');
  return parseUiDump(adbQuiet('shell', 'cat', '/sdcard/gfe-ui.xml'));
}

const appPid = () => Number(adbQuiet('shell', 'pidof', PKG).trim() || 0);

async function step(name: string, fn: () => Promise<string | void>) {
  const t0 = Date.now();
  try {
    const note = (await fn()) ?? undefined;
    steps.push({ step: name, ok: true, ms: Date.now() - t0, note });
    console.log(`ok   ${name}${note ? `: ${note}` : ''}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    steps.push({ step: name, ok: false, ms: Date.now() - t0, note: msg });
    failures.push(`${name}: ${msg}`);
    console.log(`FAIL ${name}: ${msg}`);
    screenshot(`fail-${steps.length}`);
    throw e;
  }
}

/** A minimal Chrome DevTools Protocol client over the WebView's socket. */
class Cdp {
  private id = 0;
  private waiting = new Map<
    number,
    { ok: (v: unknown) => void; ko: (e: Error) => void }
  >();
  private constructor(private ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as {
        id?: number;
        method?: string;
        params?: Record<string, unknown>;
        result?: unknown;
        error?: { message: string };
      };
      if (msg.id !== undefined) {
        const w = this.waiting.get(msg.id);
        this.waiting.delete(msg.id);
        if (msg.error) w?.ko(new Error(msg.error.message));
        else w?.ok(msg.result);
      } else if (msg.method) this.event(msg.method, msg.params ?? {});
    });
  }

  static async open(url: string): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise<void>((ok, ko) => {
      ws.onopen = () => ok();
      ws.onerror = () => ko(new Error('CDP socket error'));
    });
    ws.onerror = null;
    const c = new Cdp(ws);
    await c.send('Runtime.enable');
    await c.send('Log.enable');
    return c;
  }

  private event(method: string, p: Record<string, unknown>) {
    if (method === 'Runtime.consoleAPICalled') {
      const args = (p.args as Array<{ value?: unknown; description?: string }>)
        .map((a) => String(a.value ?? a.description ?? ''))
        .join(' ');
      consoleLines.push(`console.${String(p.type)}: ${args}`);
    } else if (method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails as {
        text?: string;
        exception?: { description?: string };
      };
      consoleLines.push(
        `exception: ${d.exception?.description ?? d.text ?? '?'}`
      );
    } else if (method === 'Log.entryAdded') {
      const e = p.entry as { level: string; source: string; text: string };
      consoleLines.push(`log.${e.level} [${e.source}]: ${e.text}`);
    }
  }

  send(method: string, params: Record<string, unknown> = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise<unknown>((ok, ko) => {
      this.waiting.set(id, { ok, ko });
      setTimeout(() => {
        if (this.waiting.delete(id)) ko(new Error(`CDP ${method} timed out`));
      }, 30_000);
    });
  }

  async eval<T>(expr: string): Promise<T> {
    const r = (await this.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    })) as {
      result: { value?: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (r.exceptionDetails)
      throw new Error(
        r.exceptionDetails.exception?.description ?? r.exceptionDetails.text
      );
    return r.result.value as T;
  }

  async until(expr: string, ms: number, what: string): Promise<void> {
    const end = Date.now() + ms;
    for (;;) {
      if (await this.eval<boolean>(`!!(${expr})`).catch(() => false)) return;
      if (Date.now() > end)
        throw new Error(`${what}: not after ${Math.round(ms / 1000)} s`);
      await sleep(250);
    }
  }

  /**
   * A tap on an element by data-testid: a real (trusted) mouse click at its
   * centre when the element is what is there, otherwise element.click().
   */
  async tap(testId: string): Promise<'input' | 'click'> {
    const sel = JSON.stringify(`[data-testid="${testId}"]`);
    const at = await this.eval<{ x: number; y: number; hit: boolean } | null>(
      `(() => {
        const el = document.querySelector(${sel});
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        return { x, y, hit: !!top && (el === top || el.contains(top)) };
      })()`
    );
    if (!at) throw new Error(`no element ${testId}`);
    if (at.hit) {
      for (const type of ['mousePressed', 'mouseReleased'])
        await this.send('Input.dispatchMouseEvent', {
          type,
          x: at.x,
          y: at.y,
          button: 'left',
          clickCount: 1,
        });
      return 'input';
    }
    await this.eval(`document.querySelector(${sel}).click()`);
    return 'click';
  }
}

const q = (testId: string) =>
  `document.querySelector('[data-testid="${testId}"]')`;

async function connect(): Promise<Cdp> {
  let pid = 0;
  let socket: string | null = null;
  const end = Date.now() + 60_000;
  while (!socket) {
    pid = appPid();
    if (pid)
      socket = devtoolsSocket(adbQuiet('shell', 'cat', '/proc/net/unix'), pid);
    if (socket) break;
    if (Date.now() > end)
      throw new Error('no WebView DevTools socket after 60 s');
    await sleep(500);
  }
  facts.pid = pid;
  adb('forward', 'tcp:9333', `localabstract:${socket}`);
  for (;;) {
    try {
      const list = (await (
        await fetch('http://127.0.0.1:9333/json/list')
      ).json()) as Array<{
        type: string;
        url: string;
        webSocketDebuggerUrl: string;
      }>;
      const page = list.find(
        (t) => t.type === 'page' && t.url.startsWith('https://localhost')
      );
      if (page) {
        facts.pageUrl = page.url;
        return await Cdp.open(page.webSocketDebuggerUrl);
      }
    } catch {
      /* the page is still starting */
    }
    if (Date.now() > end)
      throw new Error('no https://localhost page after 60 s');
    await sleep(500);
  }
}

/** Waits for a button of one of Android's own screens. */
async function waitForButton(
  find: (nodes: UiNode[]) => UiNode | null,
  ms: number,
  what: string
): Promise<UiNode> {
  const end = Date.now() + ms;
  for (;;) {
    const b = find(uiNodes());
    if (b) return b;
    if (Date.now() > end) throw new Error(`no ${what} after ${ms / 1000} s`);
    await sleep(1000);
  }
}

function tapNode(n: UiNode): void {
  const c = centre(n.bounds);
  adb('shell', 'input', 'tap', String(c.x), String(c.y));
}

const cameraGranted = () =>
  permissionGranted(
    adbQuiet('shell', 'dumpsys', 'package', PKG),
    'android.permission.CAMERA'
  );

/** The activity on top, as `dumpsys activity activities` names it. */
const resumed = () =>
  adbQuiet('shell', 'dumpsys', 'activity', 'activities')
    .split('\n')
    .filter((l) => /ResumedActivity/.test(l))
    .join(' ')
    .trim();

async function waitForTop(want: RegExp, ms: number, what: string) {
  const end = Date.now() + ms;
  for (;;) {
    const top = resumed();
    if (want.test(top)) return top;
    if (Date.now() > end) throw new Error(`${what} not on top (${top})`);
    await sleep(500);
  }
}

async function debugRun() {
  let cdp!: Cdp;
  await step('app starts, WebView DevTools reachable', async () => {
    cdp = await connect();
    return String(facts.pageUrl);
  });
  await step('home page renders from the APK', async () => {
    await cdp.until(q('home'), 60_000, 'home page');
    await cdp.until(q('home-replay'), 10_000, 'no-camera sample card');
    screenshot('01-home');
    const env = await cdp.eval<Record<string, unknown>>(`(async () => ({
      href: location.href,
      secure: isSecureContext,
      csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
      swRegistrations: navigator.serviceWorker
        ? (await navigator.serviceWorker.getRegistrations()).length : -1,
      wakeLock: 'wakeLock' in navigator,
      share: 'share' in navigator,
      webgl2: !!document.createElement('canvas').getContext('webgl2'),
      userAgent: navigator.userAgent,
    }))()`);
    facts.page = env;
    if (!String(env.href).startsWith('https://localhost/'))
      throw new Error(`page at ${String(env.href)}`);
    if (!env.secure) throw new Error('not a secure context');
    if (!env.csp) throw new Error('no CSP meta');
    if (env.swRegistrations !== 0 && env.swRegistrations !== -1)
      throw new Error(
        `${String(env.swRegistrations)} service worker(s) registered`
      );
  });

  await step('no-camera sample counts to 5/5', async () => {
    const how = await cdp.tap('home-replay');
    await cdp.until(
      `${q('guided')}?.getAttribute('data-step') === 'set'`,
      60_000,
      'sample set'
    );
    screenshot('02-sample-set');
    const seen = new Set<string>();
    const end = Date.now() + 180_000;
    for (;;) {
      const r = await cdp.eval<{ count: string | null; done: boolean }>(
        `({ count: ${q('count')}?.textContent ?? null,
            done: ${q('workout-summary')}?.getAttribute('data-end') === 'done' })`
      );
      if (r.count) seen.add(r.count.trim());
      if (r.done) break;
      if (Date.now() > end)
        throw new Error(
          `no summary after 180 s (counts seen: ${[...seen].join(', ')})`
        );
      await sleep(150);
    }
    screenshot('03-sample-done');
    const counted = await cdp.eval<string>(
      `${q('workout-counted')}?.textContent ?? ''`
    );
    facts.sampleCounts = [...seen];
    facts.sampleCounted = counted;
    if (!seen.has('5/5'))
      throw new Error(`5/5 never shown (seen: ${[...seen].join(', ')})`);
    if (counted.trim() !== '5 rep')
      throw new Error(`summary says "${counted}"`);
    if (permissionDialogShowing(uiNodes()))
      throw new Error('a permission dialog opened during the no-camera sample');
    return `tap by ${how}; counts ${[...seen].join(' → ')}`;
  });

  await step('result card: share sheet, then saved by Android', async () => {
    // The home page's sample has no card on purpose ("not your workout"). The
    // same data driven by hand (drive=1, as the page's own tests do) has one.
    await cdp.eval(`void (location.hash = '#/')`);
    await cdp.until(q('home-replay'), 20_000, 'home again');
    await cdp.eval(
      `void (location.hash = '#/train?src=replay:squat-clean&exercise=squat&reps=3&sets=1&drive=1&go=1')`
    );
    await cdp.until(q('setup-start'), 30_000, 'setup');
    await cdp.tap('setup-start');
    await cdp.until(
      `typeof window.__gfeSeek === 'function'`,
      30_000,
      'driven workout'
    );
    const isSummary = `${q('guided')}?.getAttribute('data-step') === 'summary'`;
    for (let t = 500; !(await cdp.eval<boolean>(isSummary)); t += 500) {
      if (t > 120_000) throw new Error('driven workout never ended');
      await cdp.eval(`void window.__gfeSeek(${t})`);
    }
    await cdp.until(q('card-img'), 30_000, 'result card');
    const reset = `window.__gfeShare = { ...window.__gfeShare, outcome: undefined }`;
    const outcome = (want: string) =>
      cdp.until(
        `window.__gfeShare?.outcome === '${want}'`,
        20_000,
        `outcome "${want}"`
      );
    await cdp.eval(reset);
    await cdp.tap('card-share');
    const sheet = await waitForTop(
      /ChooserActivity|intentresolver/,
      20_000,
      'share sheet'
    );
    await sleep(2000);
    screenshot('03b-share-sheet');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await waitForTop(new RegExp(`${PKG}/`), 20_000, 'the app');
    await outcome('shared');

    await cdp.eval(reset);
    await cdp.tap('card-download');
    const save = await waitForButton(saveButton, 30_000, 'Save button');
    screenshot('03c-save-screen');
    tapNode(save);
    await waitForTop(new RegExp(`${PKG}/`), 20_000, 'the app');
    await outcome('downloaded');
    const bytes = await cdp.eval<number>(`window.__gfeShare.card.bytes`);
    const files = adbQuiet(
      'shell',
      `find /sdcard/ -name 'gfe-*.png' -exec stat -c '%s %n' {} + 2>/dev/null; true`
    )
      .trim()
      .split('\n')
      .filter(Boolean);
    facts.savedCard = { bytes, files };
    if (files.length !== 1 || Number(files[0]!.split(' ')[0]) !== bytes)
      throw new Error(
        `card of ${bytes} bytes, on the phone: ${files.join(', ') || 'nothing'}`
      );
    return `${sheet.match(/[\w.]+\/[\w.]+/)?.[0] ?? 'share sheet'}; saved ${files[0]}`;
  });

  await step('“delete everything” deletes the copies too', async () => {
    // `end`: an adb that failed must not read as "no copies".
    const copies = () => {
      const out = adb(
        'shell',
        `run-as ${PKG} sh -c 'find cache/shared cache/saving -type f 2>/dev/null; echo end'`
      )
        .trim()
        .split(/\s*\n/);
      if (out.pop() !== 'end') throw new Error('copies could not be listed');
      return out;
    };
    const before = copies();
    // The shared card waits for an app that reads late; the saved one is gone.
    if (before.length !== 1 || !before[0]!.startsWith('cache/shared/'))
      throw new Error(`copies before: ${before.join(', ') || 'none'}`);
    await cdp.eval(`void (location.hash = '#/privacy')`);
    await cdp.until(q('delete-all'), 30_000, 'privacy page');
    await cdp.tap('delete-all');
    await cdp.until(q('delete-all-yes'), 10_000, 'confirm button');
    // The answers ignore taps for a moment (Confirm in HistoryPanel.tsx).
    await sleep(1500);
    await cdp.tap('delete-all-yes');
    await cdp.until(
      `${q('delete-all-result')}?.dataset.result === 'gone'`,
      10_000,
      'deleted'
    );
    const after = copies();
    if (after.length) throw new Error(`copies left: ${after.join(', ')}`);
    return `${before[0]} deleted`;
  });

  await step('a page that does not load: load error, then home', async () => {
    await cdp.eval(
      `void (location.href = 'https://localhost/no-such-page.html')`
    );
    await cdp.until(q('load-error'), 30_000, 'load error page');
    const shown = await cdp.eval<{ error: boolean; old: boolean }>(
      `({ error: !${q('load-error')}.hidden, old: !${q('old-webview')}.hidden })`
    );
    screenshot('03d-load-error');
    if (!shown.error || shown.old)
      throw new Error(`wrong reason shown (${JSON.stringify(shown)})`);
    await cdp.tap('error-home');
    await cdp.until(q('home'), 60_000, 'home page after the error');
  });

  await step(
    'camera workout: health check before any camera dialog',
    async () => {
      await cdp.eval(`location.hash = '#/'`);
      await cdp.until(q('home-try5'), 20_000, 'home again');
      await cdp.tap('home-try5');
      await cdp.until(q('health-check'), 20_000, 'health check');
      await sleep(1500);
      screenshot('04-health-check');
      if (permissionDialogShowing(uiNodes()))
        throw new Error(
          'camera dialog showed before the health check was answered'
        );
      if (cameraGranted())
        throw new Error('CAMERA already granted before the dialog');
      for (const k of HEALTH_QUESTIONS)
        await cdp.eval(`${q(`health-${k}-no`)}.click()`);
      await cdp.until(
        `!${q('health-continue')}.disabled`,
        10_000,
        'Continue enabled'
      );
      await cdp.tap('health-continue');
      await cdp.until(`!${q('health-check')}`, 20_000, 'health check closes');
    }
  );

  await step('Android CAMERA dialog, denied: the page says so', async () => {
    const b = await waitForButton(denyButton, 60_000, 'camera dialog');
    screenshot('05-camera-permission');
    tapNode(b);
    await cdp.until(q('camera-denied'), 30_000, 'denied page');
    const why = await cdp.eval<string>(`${q('camera-why')}.textContent`);
    screenshot('05b-camera-denied');
    if (cameraGranted()) throw new Error('CAMERA granted by "Don\'t allow"');
    if (!/Cài đặt|Settings/.test(why))
      throw new Error(`no way out named: "${why}"`);
    return `tapped "${b.text || b.resourceId}"`;
  });

  await step('try again: CAMERA dialog once more, allowed', async () => {
    await cdp.tap('camera-retry');
    await cdp.until(q('setup-start'), 20_000, 'setup after the retry');
    await cdp.tap('setup-start');
    const b = await waitForButton(allowButton, 60_000, 'camera dialog');
    tapNode(b);
    const end = Date.now() + 15_000;
    while (!cameraGranted()) {
      if (Date.now() > end) throw new Error('CAMERA not granted after the tap');
      await sleep(500);
    }
    return `tapped "${b.text || b.resourceId}"`;
  });

  await step('camera frames reach the page, precheck shows', async () => {
    await cdp.until(
      `[...document.querySelectorAll('video')].some(v => v.videoWidth > 0 && v.readyState >= 2)`,
      90_000,
      'a playing camera video'
    );
    const video = await cdp.eval<string>(
      `[...document.querySelectorAll('video')].filter(v => v.videoWidth > 0).map(v => v.videoWidth + 'x' + v.videoHeight).join(',')`
    );
    facts.cameraVideo = video;
    await cdp.until(
      `${q('guided')}?.getAttribute('data-step') === 'precheck' || ${q('precheck')}`,
      240_000,
      'camera precheck'
    );
    await sleep(3000);
    screenshot('06-camera-precheck');
    const stored = await cdp.eval<string | null>(
      `localStorage.getItem('gfe.health.v1')`
    );
    facts.healthStored = stored;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(stored ?? ''))
      throw new Error(`health check date not kept (${String(stored)})`);
    return `video ${video}`;
  });

  await step('system Back stays in the app', async () => {
    const before = await cdp.eval<string>('location.hash');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await sleep(2500);
    if (!appPid()) throw new Error('the app closed on Back');
    const top = resumed();
    if (!top.includes(PKG))
      throw new Error(`the app left the screen on Back (${top})`);
    const after = await cdp.eval<string>('location.hash');
    screenshot('07-after-back');
    facts.back = { before, after };
    return `${before || '#/'} → ${after || '#/'}`;
  });
}

async function releaseRun() {
  await step('release build starts and shows its home page', async () => {
    const end = Date.now() + 90_000;
    for (;;) {
      const nodes = uiNodes();
      if (
        nodes.some(
          (n) => n.packageName === PKG && /Thử ngay 5 squat/.test(n.text)
        )
      )
        break;
      if (Date.now() > end)
        throw new Error('"Thử ngay 5 squat" not on the screen after 90 s');
      await sleep(2000);
    }
    screenshot('01-release-home');
    await sleep(10_000);
    if (!appPid()) throw new Error('process gone 10 s after the home page');
  });
}

/**
 * Waits until the emulator has finished starting. It boots from a snapshot,
 * and the system may still be applying its theme: a configuration change then
 * rebuilds the app's activity under the test (#33, run 53269617736: the
 * launcher was rebuilt too), and DevTools stays on the page that is gone.
 */
async function systemSettled(): Promise<void> {
  try {
    execFileSync('adb', ['shell', 'am', 'wait-for-broadcast-idle'], {
      stdio: 'ignore',
      timeout: 60_000,
    });
  } catch {
    /* the configuration below decides */
  }
  const read = () =>
    globalConfiguration(adbQuiet('shell', 'dumpsys', 'window'));
  const t0 = Date.now();
  let last = read();
  let since = Date.now();
  while (!last || Date.now() - since < 8_000) {
    if (Date.now() - t0 > 90_000)
      throw new Error(`the emulator did not settle in 90 s (${last})`);
    await sleep(1000);
    const now = read();
    if (now !== last) since = Date.now();
    last = now;
  }
  facts.systemConfiguration = last;
}

async function main() {
  adb('wait-for-device');
  adbQuiet('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  const wv = webViewVersion(adbQuiet('shell', 'dumpsys', 'webviewupdate'));
  facts.webView = wv;
  facts.android = adbQuiet(
    'shell',
    'getprop',
    'ro.build.version.release'
  ).trim();
  adb('install', '-r', apk!);
  await systemSettled();
  adbQuiet('logcat', '-b', 'all', '-c');
  const logcat = spawn('adb', ['logcat', '-v', 'threadtime'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let log = '';
  logcat.stdout.on('data', (d: Buffer) => (log += d.toString()));
  adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
  try {
    if (mode === 'debug') await debugRun();
    else await releaseRun();
  } catch {
    /* recorded in failures */
  }
  await sleep(1000);
  logcat.kill();
  writeFileSync(path.join(OUT, 'logcat.txt'), log);
  facts.relaunches = relaunches(
    adbQuiet('logcat', '-b', 'events', '-d', '-v', 'threadtime')
  );
  writeFileSync(path.join(OUT, 'console.txt'), consoleLines.join('\n') + '\n');
  for (const l of crashLines(log)) failures.push(`crash: ${l}`);
  const csp = consoleLines.filter((l) => /Content Security Policy/i.test(l));
  if (csp.length)
    failures.push(`CSP violations: ${csp.slice(0, 3).join(' | ')}`);
  facts.cspViolations = csp.length;
  const report = { ok: failures.length === 0, failures, steps, facts };
  writeFileSync(
    path.join(OUT, 'report.json'),
    JSON.stringify(report, null, 2) + '\n'
  );
  const md = [
    `## Android app smoke (${mode})`,
    '',
    `WebView: ${wv ? `${wv.pkg} ${wv.version}` : 'unknown'} · Android ${String(facts.android)}`,
    '',
    '| Step | Result | Time | Note |',
    '|---|---|---|---|',
    ...steps.map(
      (s) =>
        `| ${s.step} | ${s.ok ? 'PASS' : 'FAIL'} | ${(s.ms / 1000).toFixed(1)} s | ${(s.note ?? '').replace(/\|/g, '/').slice(0, 200)} |`
    ),
    '',
    failures.length
      ? `**Failures:**\n\n${failures.map((f) => `- ${f}`).join('\n')}`
      : '**All steps passed.**',
    '',
    '```json',
    JSON.stringify(facts, null, 2),
    '```',
    '',
  ].join('\n');
  writeFileSync(path.join(OUT, 'report.md'), md);
  console.log(md);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
