/**
 * `yarn showcase` (R12 part C, MS-6): records the vertical showcase clip
 * from the built web demo's preview mode, frame by frame, then encodes
 * docs/showcase/showcase.mp4 and showcase.gif (each must stay ≤ 5 MB).
 *
 * Every frame is the real page at a real clip time (Preview `drive=1`
 * seeks the same engine + session forward); only the captions are laid
 * over it by this script. The page shows joints and UI only: no video, no
 * images of people. Needs `yarn build` first and ffmpeg on PATH.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const ROOT = path.resolve(APP, '../..');
const WORK = path.join(ROOT, '.cache/web-demo/showcase-frames');
const OUT = path.join(ROOT, 'docs/showcase');
const PORT = 4174;
const FPS = 15;
const MAX_BYTES = 5 * 1024 * 1024;
const VIEW = { width: 432, height: 768 };

type Moment = { set: string; at: number };
/** The page's seek hook (src/modes/Preview.tsx, `drive=1`). */
type Driven = { __gfeSeek?: (ms: number, restMs?: number) => Promise<number> };
const moments = JSON.parse(
  readFileSync(path.join(ROOT, '.cache/web-demo/moments.json'), 'utf8')
) as Record<string, Moment>;

/** One scene: a preview set played from `from` to `to` (clip ms). */
type Scene = {
  set: string;
  from: number;
  to: number;
  seconds: number;
  caption: string;
  /** Rest time shown after the set (ms at the scene's end). */
  restTo?: number;
  card?: { title: string; lines: string[] };
};

const counting = moments.counting!;
const slowing = moments.slowing!;
const SCENES: Scene[] = [
  {
    set: counting.set,
    from: 0,
    to: 0,
    seconds: 2.8,
    caption: '',
    card: {
      title: 'PT ảo đếm rep và chấm form, ngay trên máy bạn',
      lines: ['Gym for Everyone · miễn phí, mã nguồn mở'],
    },
  },
  {
    set: counting.set,
    from: Math.max(0, counting.at - 7000),
    to: counting.at + 1500,
    seconds: 6.2,
    caption: 'Số rep lớn, nhịp từng rep, lời HLV',
  },
  {
    set: slowing.set,
    from: slowing.at - 4000,
    to: slowing.at + 3000,
    seconds: 6.0,
    caption: 'Nhận ra khi bạn chậm lại',
  },
  {
    set: slowing.set,
    from: 999_999,
    to: 999_999,
    restTo: 3000,
    seconds: 3.6,
    caption: 'Tổng kết: một lời sửa, có số đo',
  },
  {
    set: slowing.set,
    from: 999_999,
    to: 999_999,
    restTo: 3000,
    seconds: 3.4,
    caption: '',
    card: {
      title: 'Không tài khoản. Không đám mây.',
      lines: [
        'Hình ảnh không rời máy bạn.',
        'Xem thử: toạ độ khớp trích từ video công khai (CC BY), chỉ có khung xương.',
      ],
    },
  },
];

async function overlay(page: Page, caption: string, card?: Scene['card']) {
  await page.evaluate(
    ({ caption: text, card: box }) => {
      let cap = document.getElementById('gfe-caption');
      if (!cap) {
        cap = document.createElement('div');
        cap.id = 'gfe-caption';
        Object.assign(cap.style, {
          position: 'fixed',
          left: '0',
          right: '0',
          top: '0',
          zIndex: '10',
          padding: '18px 16px',
          textAlign: 'center',
          fontSize: '26px',
          fontWeight: '800',
          lineHeight: '1.2',
          color: 'var(--c-text)',
          background: 'var(--c-surface)',
          borderBottom: '4px solid var(--c-primary)',
        });
        document.body.appendChild(cap);
      }
      cap.textContent = text;
      cap.style.display = text ? 'block' : 'none';
      let cv = document.getElementById('gfe-card');
      if (!cv) {
        cv = document.createElement('div');
        cv.id = 'gfe-card';
        Object.assign(cv.style, {
          position: 'fixed',
          inset: '0',
          zIndex: '11',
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
          });
          cv.append(p);
        }
      }
    },
    { caption, card }
  );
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
  const server = spawn(
    'yarn',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    {
      cwd: APP,
      stdio: 'ignore',
    }
  );
  try {
    const base = `http://localhost:${PORT}/`;
    await waitForServer(base);
    const browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: VIEW,
      deviceScaleFactor: 2.5,
    });
    let n = 0;
    let loaded = '';
    for (const s of SCENES) {
      if (loaded !== s.set) {
        await page.goto(`${base}#/preview?set=${s.set}&drive=1&kiosk=1`);
        await page.waitForFunction(
          () => typeof (window as Driven).__gfeSeek === 'function'
        );
        loaded = s.set;
      }
      await overlay(page, s.caption, s.card);
      const frames = Math.round(s.seconds * FPS);
      for (let i = 0; i < frames; i++) {
        const k = frames > 1 ? i / (frames - 1) : 1;
        const at = s.from + (s.to - s.from) * k;
        const rest = s.restTo !== undefined ? s.restTo * k : undefined;
        await page.evaluate(
          ([a, r]) => (window as Driven).__gfeSeek!(a!, r ?? undefined),
          [at, rest ?? null]
        );
        await page.screenshot({
          path: path.join(WORK, `f${String(n++).padStart(4, '0')}.png`),
          animations: 'disabled',
        });
      }
      // Next scene of the same set may start earlier: reload resets the clock.
      loaded = s.from === 999_999 ? loaded : '';
    }
    await browser.close();
    console.log(`frames: ${n} (${(n / FPS).toFixed(1)} s at ${FPS} fps)`);
  } finally {
    server.kill();
  }

  const mp4 = path.join(OUT, 'showcase.mp4');
  const gif = path.join(OUT, 'showcase.gif');
  const input = [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(FPS),
    '-i',
    path.join(WORK, 'f%04d.png'),
  ];
  execFileSync('ffmpeg', [
    ...input,
    '-vf',
    'scale=720:1280:flags=lanczos',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '26',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4,
  ]);
  execFileSync('ffmpeg', [
    ...input,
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
