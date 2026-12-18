/**
 * `yarn showcase` (R13 MS-14 v2; R14-web v3; R15-web v4): records the vertical showcase clip,
 * 1080×1920, from the built web demo's guided workout, frame by frame, and
 * mixes the coach voice in by the workout's own event times. Output:
 * docs/showcase/showcase.mp4 (with sound) and showcase.gif (no sound), each
 * ≤ 5 MB.
 *
 * - Every frame is the real page: a guided push-up set on the joint data of
 *   the preview set `pushup-hips` (Mendeley, CC BY 4.0; form labelled, the
 *   hip sag the engine catches), driven by a script
 *   clock (`drive=1`, `window.__gfeSeek`). Scenes are windows of that one
 *   run at real speed, joined by cuts; captions and the title cards are
 *   laid over the page by this script. v3 (R14-web): no title card first,
 *   the first frame is the avatar on its stage with the count; the result
 *   card the page made ends the run. v4 (R15-web, ADR-0020, checklist E9):
 *   the clip opens right after "Bắt đầu!" at 0/8 and the script fails
 *   unless rep 1 is on the screen and spoken ("Một.") within the first 3 s.
 * - Sound: the run's events (`window.__gfeGuided.events`) go through the
 *   page's own voice queue rules (src/lib/voiceCore.ts) on a virtual clock
 *   with each clip's length from the pack's manifest; a clip that starts in
 *   a recorded window is placed at the same moment of the video.
 * - The page shows the avatar and the interface only: no video, no person.
 *   Needs `yarn build` first, and ffmpeg (libx264, aac) on PATH.
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import type { CoachLine } from '@gfe/session';
import { CUES, SESSION_CONTENT } from '../src/lib/content';
import {
  flowToUtterance,
  lineToUtterance,
  VoiceQueue,
  type FlowCueLike,
  type Manifest,
  type Part,
  type Player,
} from '../src/lib/voiceCore';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const ROOT = path.resolve(APP, '../..');
const WORK = path.join(ROOT, '.cache/web-demo/showcase-frames');
const OUT = path.join(ROOT, 'docs/showcase');
const VOICE = path.join(APP, 'public/voice');
const PORT = 4174;
const FPS = 15;
const MAX_BYTES = 5 * 1024 * 1024;
/** 432×768 CSS px at 2.5 = 1080×1920. */
const VIEW = { width: 432, height: 768 };
const SCALE = 2.5;
const SET = 'pushup-hips';
/** E9 (docs/MVP_CHECKLIST.md): rep 1 shown and spoken this early, ms. */
const REP1_WITHIN_MS = 3000;
const URL_RUN = `#/train?src=replay:${SET}&exercise=pushup&sets=1&reps=8&drive=1&go=1&kiosk=1`;

type GuidedEvent =
  | { t: number; kind: 'flow'; cue: FlowCueLike }
  | { t: number; kind: 'line'; line: CoachLine };
type Driven = {
  __gfeSeek?: (ms: number) => Promise<number>;
  __gfeGuided?: { events: GuidedEvent[] };
};

/**
 * A scene: a card (no page), the setup screen, or a window [from, to] of
 * the run's script clock (ms since the start tap), at real speed.
 */
type Scene =
  | { kind: 'card'; seconds: number; title: string; lines: string[] }
  | { kind: 'setup'; seconds: number; caption: string }
  /** The result card the page drew after the run, full screen. */
  | { kind: 'result'; seconds: number }
  | { kind: 'run'; from: number; to: number; caption: string };

/*
 * Times of the run, read from a dry run of this exact URL (deterministic:
 * the same joint data and the same engine give the same events): "go"
 * ~4.35 s; counts "Một." ~6.9 s and "Hai." ~9.55 s (reps the engine still
 * holds: the number alone, ADR-0020); hip sag card from ~6.7 s ("đo được
 * 20° · nên ≤ 15°"); "Ba. Đều lắm." ~12.1 s, "Sáu. Còn hai." ~18.35 s,
 * "Bảy. Cái cuối nào." ~20.3 s, "Tám. Đủ rồi…" ~22.4 s; summary ~23.6 s.
 * The script checks the events it needs are inside their windows.
 */
const SCENES: Scene[] = [
  {
    // Opens just after "Bắt đầu!": 0/8, then rep 1 about 2.2 s in.
    kind: 'run',
    from: 4700,
    to: 10200,
    caption: 'Đếm ngay từ rep đầu tiên',
  },
  {
    kind: 'run',
    from: 18000,
    to: 23500,
    caption: 'HLV đếm bằng giọng nói',
  },
  { kind: 'result', seconds: 3.2 },
  {
    kind: 'card',
    seconds: 3.4,
    title: 'Thách bạn bè bằng một liên kết',
    lines: [
      'vansyson1308.github.io/gym-for-everyone/?c=squat-20x1',
      'Không tài khoản. Không đám mây. Hình ảnh không rời máy bạn.',
      'Ở đây: toạ độ khớp trích từ video công khai (Mendeley, CC BY 4.0), chỉ có avatar.',
    ],
  },
];

/** Events the story needs, and the window each must fall in. */
const MUST: Array<{
  what: string;
  test: (e: GuidedEvent) => boolean;
  scene: number;
}> = [
  {
    what: 'count 1',
    test: (e) => e.kind === 'line' && e.line.rep === 1,
    scene: 0,
  },
  {
    what: 'count 2',
    test: (e) => e.kind === 'line' && e.line.rep === 2,
    scene: 0,
  },
  {
    what: 'count 8',
    test: (e) => e.kind === 'line' && e.line.rep === 8,
    scene: 1,
  },
];

async function overlay(
  page: Page,
  caption: string,
  card?: { title: string; lines: string[] }
) {
  await page.evaluate(
    ({ caption: text, card: box }) => {
      let cap = document.getElementById('gfe-caption');
      if (!cap) {
        cap = document.createElement('div');
        cap.id = 'gfe-caption';
        // Over the workout screen's top bar (same height), above the page.
        Object.assign(cap.style, {
          position: 'fixed',
          left: '0',
          right: '0',
          top: '0',
          height: 'var(--ws-top)',
          zIndex: '1000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 12px',
          boxSizing: 'border-box',
          textAlign: 'center',
          fontSize: '21px',
          fontWeight: '800',
          lineHeight: '1.15',
          color: 'var(--c-text)',
          background: 'var(--c-surface)',
          borderBottom: '3px solid var(--c-primary)',
        });
        document.body.appendChild(cap);
      }
      cap.textContent = text;
      cap.style.display = text ? 'flex' : 'none';
      let cv = document.getElementById('gfe-card');
      if (!cv) {
        cv = document.createElement('div');
        cv.id = 'gfe-card';
        Object.assign(cv.style, {
          position: 'fixed',
          inset: '0',
          zIndex: '1001',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '22px',
          padding: '36px',
          textAlign: 'center',
          background: 'var(--c-background)',
        });
        document.body.appendChild(cv);
      }
      cv.style.display = box ? 'flex' : 'none';
      if (box) {
        cv.replaceChildren();
        const brand = document.createElement('div');
        brand.textContent = 'Gym for Everyone';
        Object.assign(brand.style, {
          color: 'var(--c-primary)',
          fontSize: '30px',
          fontWeight: '800',
        });
        const h = document.createElement('div');
        h.textContent = box.title;
        Object.assign(h.style, {
          color: 'var(--c-text)',
          fontSize: '40px',
          fontWeight: '800',
          lineHeight: '1.15',
        });
        cv.append(brand, h);
        for (const l of box.lines) {
          const p = document.createElement('div');
          p.textContent = l;
          Object.assign(p.style, {
            color: 'var(--c-text-muted)',
            fontSize: '22px',
            lineHeight: '1.35',
            // Keep "20x1" a plain x: the font's contextual alternates draw ×,
            // which is not what the link contains.
            fontFeatureSettings: '"calt" 0, "liga" 0',
            fontVariantLigatures: 'none',
          });
          cv.append(p);
        }
      }
    },
    { caption, card }
  );
}

/**
 * The clips the page would play for these events (its queue rules), with
 * start times on the script clock. Clip lengths come from the manifest.
 */
function voiceTimeline(events: GuidedEvent[], manifest: Manifest) {
  let now = 0;
  const ends: Array<{ t: number; done: () => void }> = [];
  const player: Player = {
    play(part: Part, onEnd: () => void) {
      const c = manifest.clips[part.clip];
      if (!c) throw new Error(`clip ${part.clip} not in the pack`);
      ends.push({ t: now + c.ms, done: onEnd });
    },
    stop() {
      ends.length = 0;
    },
  };
  const q = new VoiceQueue(player, () => now);
  const flush = (until: number) => {
    for (;;) {
      ends.sort((a, b) => a.t - b.t);
      const next = ends[0];
      if (!next || next.t > until) return;
      ends.shift();
      now = next.t;
      next.done();
    }
  };
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    flush(e.t);
    now = e.t;
    q.say(
      e.kind === 'flow'
        ? flowToUtterance(e.cue, e.t)
        : lineToUtterance(e.line, SESSION_CONTENT, CUES)
    );
  }
  flush(Infinity);
  return q.log.map((l) => ({ clip: l.clip, t: l.t }));
}

async function waitForServer(url: string) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no server at ${url}`);
}

async function main() {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const manifest = JSON.parse(
    readFileSync(path.join(VOICE, 'manifest.json'), 'utf8')
  ) as Manifest;
  const server = spawn(
    'yarn',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    // Its own process group: yarn starts vite as a child, and killing yarn
    // alone left the server running (R15-web).
    { cwd: APP, stdio: 'ignore', detached: true }
  );
  let n = 0;
  /** Recorded windows: script clock [from, to] → video time `at` (ms). */
  const windows: Array<{ from: number; to: number; at: number }> = [];
  let events: GuidedEvent[] = [];
  /** The count on the screen at each frame of the first run scene. */
  const counts: Array<{ ms: number; text: string }> = [];
  const shot = async (page: Page) =>
    page.screenshot({
      path: path.join(WORK, `f${String(n++).padStart(4, '0')}.png`),
      animations: 'disabled',
    });
  try {
    const base = `http://localhost:${PORT}/`;
    await waitForServer(base);
    const browser = await chromium.launch();
    // No service worker: frames come straight from the build.
    const context = await browser.newContext({
      viewport: VIEW,
      deviceScaleFactor: SCALE,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.goto(`${base}${URL_RUN}`);
    await page.getByTestId('setup').waitFor();
    let started = false;
    for (const s of SCENES) {
      if (s.kind === 'card') {
        await overlay(page, '', { title: s.title, lines: s.lines });
        for (let i = 0; i < Math.round(s.seconds * FPS); i++) await shot(page);
        continue;
      }
      if (s.kind === 'result') {
        // Run to the summary, then show the card the page drew (blob URL).
        let t = windows.length ? windows[windows.length - 1]!.to : 0;
        for (;;) {
          t += 250;
          await page.evaluate((a) => (window as Driven).__gfeSeek!(a), t);
          const step = await page
            .getByTestId('guided')
            .getAttribute('data-step');
          if (step === 'summary' || t > 60_000) break;
        }
        await page.getByTestId('card-img').waitFor();
        await overlay(page, '');
        await page.evaluate(() => {
          const src = document.querySelector<HTMLImageElement>(
            '[data-testid=card-img]'
          )!.src;
          const d = document.createElement('div');
          d.id = 'gfe-result';
          Object.assign(d.style, {
            position: 'fixed',
            inset: '0',
            zIndex: '1002',
            background: 'var(--c-background)',
          });
          const img = document.createElement('img');
          img.src = src;
          Object.assign(img.style, {
            width: '100%',
            height: '100%',
            objectFit: 'contain',
          });
          d.append(img);
          document.body.append(d);
        });
        await page.waitForTimeout(300);
        for (let i = 0; i < Math.round(s.seconds * FPS); i++) await shot(page);
        await page.evaluate(() =>
          document.getElementById('gfe-result')?.remove()
        );
        continue;
      }
      if (s.kind === 'setup') {
        await overlay(page, s.caption);
        for (let i = 0; i < Math.round(s.seconds * FPS); i++) await shot(page);
        continue;
      }
      if (!started) {
        await overlay(page, '');
        await page.getByTestId('setup-start').click();
        await page.waitForFunction(
          () => typeof (window as Driven).__gfeSeek === 'function'
        );
        started = true;
      }
      await overlay(page, s.caption);
      windows.push({ from: s.from, to: s.to, at: (n * 1000) / FPS });
      const frames = Math.round(((s.to - s.from) / 1000) * FPS);
      const first = windows.length === 1;
      for (let i = 0; i < frames; i++) {
        const at = s.from + (i * 1000) / FPS;
        await page.evaluate((a) => (window as Driven).__gfeSeek!(a), at);
        if (first)
          counts.push({
            ms: Math.round((n * 1000) / FPS),
            text: (await page.getByTestId('count').textContent()) ?? '',
          });
        await shot(page);
      }
    }
    events = await page.evaluate(() => (window as Driven).__gfeGuided!.events);
    await browser.close();
  } finally {
    try {
      if (server.pid) process.kill(-server.pid);
    } catch {
      server.kill();
    }
  }
  console.log(`frames: ${n} (${(n / FPS).toFixed(1)} s at ${FPS} fps)`);

  // The story's events must be inside their windows.
  const runScenes = SCENES.map((s, i) => ({ s, i })).filter(
    (x) => x.s.kind === 'run'
  );
  for (const m of MUST) {
    const e = events.find(m.test);
    const w = windows[runScenes.findIndex((x) => x.i === m.scene)];
    if (!e || !w || e.t < w.from || e.t >= w.to)
      throw new Error(`${m.what} (t=${e?.t}) is not in scene ${m.scene}`);
  }

  // Voice: clips that start inside a recorded window, at the same moment.
  const placed: Array<{ clip: string; ms: number }> = [];
  for (const c of voiceTimeline(events, manifest)) {
    const w = windows.find((x) => c.t >= x.from && c.t < x.to - 250);
    if (w) placed.push({ clip: c.clip, ms: Math.round(w.at + c.t - w.from) });
  }

  // E9 (ADR-0020): the clip starts at 0, counts 1 then 2 (never a jump),
  // and rep 1 is on the screen and spoken within the first 3 s.
  const shown = counts.map((c) => ({ ms: c.ms, n: parseInt(c.text, 10) }));
  if (windows[0]?.at !== 0) throw new Error('the clip must open on the run');
  if (shown[0]?.n !== 0)
    throw new Error(`the clip must open at 0, not "${counts[0]?.text}"`);
  for (let i = 1; i < shown.length; i++) {
    const d = shown[i]!.n - shown[i - 1]!.n;
    if (d !== 0 && d !== 1)
      throw new Error(`count steps by ${d} at ${shown[i]!.ms} ms of the clip`);
  }
  const rep1ShownMs = shown.find((c) => c.n === 1)?.ms;
  const rep1SpokenMs = placed.find((p) => p.clip === 'num.1')?.ms;
  if (rep1ShownMs === undefined || rep1ShownMs > REP1_WITHIN_MS)
    throw new Error(`rep 1 shown at ${rep1ShownMs} ms (> ${REP1_WITHIN_MS})`);
  if (rep1SpokenMs === undefined || rep1SpokenMs > REP1_WITHIN_MS)
    throw new Error(`"Một." at ${rep1SpokenMs} ms (> ${REP1_WITHIN_MS})`);
  console.log(
    `E9: rep 1 shown at ${rep1ShownMs} ms, spoken at ${rep1SpokenMs} ms of the clip (limit ${REP1_WITHIN_MS} ms)`
  );
  writeFileSync(
    path.join(OUT, 'showcase-voice.json'),
    JSON.stringify(
      {
        set: SET,
        fps: FPS,
        windows,
        clips: placed,
        e9: { rep1ShownMs, rep1SpokenMs, limitMs: REP1_WITHIN_MS },
      },
      null,
      1
    ) + '\n'
  );
  console.log(
    `voice: ${placed.map((p) => `${p.clip}@${(p.ms / 1000).toFixed(2)}`).join(', ')}`
  );

  const mp4 = path.join(OUT, 'showcase.mp4');
  const gif = path.join(OUT, 'showcase.gif');
  const seconds = n / FPS;
  const frames = [
    '-framerate',
    String(FPS),
    '-i',
    path.join(WORK, 'f%04d.png'),
  ];
  const audioIn = placed.flatMap((p) => [
    '-i',
    path.join(VOICE, manifest.clips[p.clip]!.file),
  ]);
  const delays = placed
    .map((p, i) => `[${i + 1}:a]adelay=${p.ms}:all=1[a${i}]`)
    .join(';');
  const mixIn = placed.map((_, i) => `[a${i}]`).join('');
  const filter = `${delays};${mixIn}amix=inputs=${placed.length}:normalize=0:dropout_transition=0,apad,atrim=0:${seconds.toFixed(3)}[aout]`;
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    ...frames,
    ...audioIn,
    '-filter_complex',
    filter,
    '-map',
    '0:v',
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '28',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '64k',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-movflags',
    '+faststart',
    '-t',
    seconds.toFixed(3),
    mp4,
  ]);
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    ...frames,
    '-vf',
    'fps=10,scale=360:640:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    gif,
  ]);
  for (const f of [mp4, gif]) {
    const size = statSync(f).size;
    console.log(
      `${path.relative(ROOT, f)}: ${(size / 1024 / 1024).toFixed(2)} MB`
    );
    if (size > MAX_BYTES) throw new Error(`${f} is over 5 MB`);
  }
  rmSync(WORK, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
