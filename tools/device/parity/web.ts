/**
 * C2 parity study (diagnostic, docs/parity/C2.md): the browser side. Runs
 * page.mjs (the web demo's detector settings) in headless Chromium on the
 * runs of web.json (plan.ts) and writes, per run, joint coordinates only:
 *
 *   <out>/<exercise>/<clip>.pw-<variant>[-deg-dark].landmarks.json
 *   <out>/pixels-<shard>.jsonl   (vcanvas runs: how the browser's frame
 *                                 differs from the app's conversion)
 *
 * The raw-frame variants (`nearest`, `bilinear`) and the pixel comparison
 * read a reference decode of the clip (ffmpeg rawvideo, the decoder's own
 * pixel format) from a scratch file that is deleted after the run. Clips
 * are only read from the clips cache; no image leaves the runner.
 *
 *   yarn tsx tools/device/parity/web.ts <web.json> <clips dir> <out> [shard] [shards]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { coeffs, type Coeffs } from '../colourRange';
import type { ParityRun } from './plan';

/** The part of Playwright this script uses (the package is the web demo's). */
type Page = {
  on(
    event: 'console',
    cb: (m: { type(): string; text(): string }) => void
  ): void;
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: () => boolean): Promise<unknown>;
  evaluate(fn: (arg: unknown) => unknown, arg: unknown): Promise<unknown>;
  close(): Promise<void>;
};
type Browser = { newPage(): Promise<Page>; close(): Promise<void> };

const HERE = __dirname;
const ROOT = path.resolve(HERE, '../../..');
const APP = path.join(ROOT, 'apps/web-demo');
const PORT = 4176;
/** Pages in parallel per runner (the wasm detector uses one thread). */
const PAGES = 3;
/** vcanvas: compare the pixels of every n-th frame. */
const PIXEL_EVERY = 5;

type Probe = {
  width: number;
  height: number;
  pixFmt: string;
  range: string | null;
  space: string | null;
  times: number[];
};

function probe(file: string): Probe {
  const s = (
    JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height,pix_fmt,color_range,color_space:stream_side_data=rotation',
          '-of',
          'json',
          file,
        ],
        { encoding: 'utf8' }
      )
    ) as {
      streams: Array<{
        width: number;
        height: number;
        pix_fmt: string;
        color_range?: string;
        color_space?: string;
        side_data_list?: Array<{ rotation?: number }>;
      }>;
    }
  ).streams[0]!;
  if (Math.abs(s.side_data_list?.[0]?.rotation ?? 0) % 360 !== 0) {
    throw new Error(`${file}: rotated clips are not handled`);
  }
  const times = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'frame=pts_time',
      '-of',
      'csv=p=0',
      file,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  )
    .split('\n')
    .map((l) => Number.parseFloat(l))
    .filter((x) => Number.isFinite(x))
    .map((x) => x * 1000)
    .sort((a, b) => a - b);
  return {
    width: s.width,
    height: s.height,
    pixFmt: s.pix_fmt,
    range: s.color_range ?? null,
    space: s.color_space ?? null,
    times,
  };
}

/**
 * The app's coefficients for a clip with a declared range (ADR-0017). A
 * clip that declares none goes through the app's rule (c), which this
 * study does not copy: null, and the raw-frame variants are skipped.
 */
export function clipCoeffs(p: Pick<Probe, 'range' | 'space'>): Coeffs | null {
  if (p.range !== 'pc' && p.range !== 'tv') return null;
  return coeffs(p.range === 'pc', p.space === 'bt709' ? 'bt709' : 'bt601');
}

/** Reference decode to a scratch file: frames of w*h*3/2 bytes. */
function decodeRaw(file: string, p: Probe, out: string): number {
  if (p.pixFmt !== 'yuv420p' && p.pixFmt !== 'yuvj420p') {
    throw new Error(`${file}: ${p.pixFmt}`);
  }
  const r = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-i',
      file,
      '-map',
      '0:v:0',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      '-pix_fmt',
      p.pixFmt,
      out,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  );
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}`);
  const size = (p.width * p.height * 3) / 2;
  const n = statSync(out).size / size;
  if (!Number.isInteger(n))
    throw new Error(`${file}: raw size is not whole frames`);
  return n;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
};

async function main() {
  const [planFile, clipsDir, outDir, shardArg, shardsArg] =
    process.argv.slice(2);
  if (!planFile || !clipsDir || !outDir) {
    console.error(
      'usage: web.ts <web.json> <clips dir> <out> [shard] [shards]'
    );
    process.exit(2);
  }
  const shard = Number(shardArg ?? 0);
  const shards = Number(shardsArg ?? 1);
  const all = JSON.parse(readFileSync(planFile, 'utf8')) as ParityRun[];
  const clipIds = [...new Set(all.map((r) => r.clipId))].sort();
  const mine = new Set(clipIds.filter((_, i) => i % shards === shard));
  const jobs = all.filter((r) => mine.has(r.clipId));
  console.log(
    `shard ${shard}/${shards}: ${jobs.length} runs on ${mine.size} clips`
  );
  mkdirSync(outDir, { recursive: true });
  const scratch = path.join(ROOT, '.cache/parity-raw');
  mkdirSync(scratch, { recursive: true });

  // file name -> raw scratch file and frame size, while a run uses it.
  const raws = new Map<string, { file: string; size: number; fd: number }>();
  const statics: Array<[string, string]> = [
    ['/tv/', path.join(APP, 'node_modules/@mediapipe/tasks-vision/')],
    ['/wasm/', path.join(APP, 'node_modules/@mediapipe/tasks-vision/wasm/')],
    ['/clips/', path.resolve(clipsDir) + path.sep],
  ];
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    const send = (file: string) => {
      if (!existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'content-length': statSync(file).size,
      });
      createReadStream(file).pipe(res);
    };
    if (url === '/' || url === '/page.html')
      return send(path.join(HERE, 'page.html'));
    if (url === '/page.mjs') return send(path.join(HERE, 'page.mjs'));
    if (url === '/model')
      return send(path.join(ROOT, '.cache/models/pose_landmarker_full.task'));
    const raw = url.match(/^\/raw\/([A-Za-z0-9._-]+)\/(\d+)$/);
    if (raw) {
      const r = raws.get(raw[1]!);
      if (!r) {
        res.writeHead(404).end();
        return;
      }
      const buf = Buffer.alloc(r.size);
      const got = readSync(r.fd, buf, 0, r.size, Number(raw[2]) * r.size);
      if (got !== r.size) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': r.size,
      });
      res.end(buf);
      return;
    }
    for (const [prefix, dir] of statics) {
      if (url.startsWith(prefix)) {
        const file = path.join(dir, url.slice(prefix.length));
        if (!file.startsWith(dir)) {
          res.writeHead(403).end();
          return;
        }
        return send(file);
      }
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r));

  // Playwright is a dependency of the web demo workspace.
  const { chromium } = createRequire(path.join(APP, 'package.json'))(
    '@playwright/test'
  ) as { chromium: { launch(): Promise<Browser> } };
  const browser = await chromium.launch();
  let failed = 0;
  try {
    // One clip file at a time per page; its variants one after another.
    const files = [...new Set(jobs.map((j) => j.file))];
    let next = 0;
    const worker = async () => {
      const page = await browser.newPage();
      page.on('console', (m) => {
        if (m.type() === 'error') console.log(`page: ${m.text()}`);
      });
      await page.goto(`http://127.0.0.1:${PORT}/`);
      await page.waitForFunction(
        () => (globalThis as { __parityReady?: boolean }).__parityReady === true
      );
      while (next < files.length) {
        const fileName = files[next++]!;
        const file = path.join(clipsDir, fileName);
        if (!existsSync(file)) {
          console.log(`missing ${fileName}`);
          failed++;
          continue;
        }
        const p = probe(file);
        const k = clipCoeffs(p);
        const rawFile = path.join(scratch, `${fileName}.yuv`);
        try {
          if (k) {
            const n = decodeRaw(file, p, rawFile);
            if (n !== p.times.length) {
              throw new Error(
                `${fileName}: ${n} raw frames, ${p.times.length} frame times`
              );
            }
            raws.set(fileName, {
              file: rawFile,
              size: (p.width * p.height * 3) / 2,
              fd: openSync(rawFile, 'r'),
            });
          }
          for (const job of jobs.filter((j) => j.file === fileName)) {
            const needsRaw =
              job.variant === 'nearest' || job.variant === 'bilinear';
            if (needsRaw && !k) {
              console.log(`skip ${job.id}: the clip declares no range`);
              continue;
            }
            const m = (await page.evaluate(
              (j: unknown) =>
                (
                  globalThis as unknown as {
                    __parity: (x: unknown) => Promise<unknown>;
                  }
                ).__parity(j),
              {
                variant: job.variant,
                clipUrl: `/clips/${encodeURIComponent(fileName)}`,
                rawUrl: k ? `/raw/${fileName}` : null,
                timesMs: p.times,
                w: p.width,
                h: p.height,
                coeffs: k,
                pixelEvery: PIXEL_EVERY,
              }
            )) as {
              frames: Array<{ t: number; lm: unknown[] }>;
              withPerson: number;
              pix: Record<
                string,
                {
                  sum: number[];
                  max: number;
                  far: number;
                  same: number;
                  n: number;
                }
              >;
              wallMs: number;
            };
            const detector = `pw-${job.variant}${job.profile === 'dark' ? '-deg-dark' : ''}`;
            const dir = path.join(outDir, job.exercise);
            mkdirSync(dir, { recursive: true });
            writeFileSync(
              path.join(dir, `${job.clipId}.${detector}.landmarks.json`),
              JSON.stringify({
                meta: {
                  id: job.clipId,
                  extractor: {
                    tool: '@mediapipe/tasks-vision (web, parity study)',
                    model: 'pose_landmarker_full',
                    detector,
                    delegate: 'CPU',
                    colour: {
                      range: p.range,
                      space: p.space,
                      pixFmt: p.pixFmt,
                    },
                  },
                },
                frames: m.frames.map((f) => ({
                  t: f.t + job.offsetMs,
                  lm: f.lm,
                  src: 'mediapipe',
                  width: p.width,
                  height: p.height,
                  mirrored: false,
                })),
              })
            );
            const line = {
              id: job.id,
              clipId: job.clipId,
              profile: job.profile,
              variant: job.variant,
              frames: m.frames.length,
              withPerson: m.withPerson,
              fps: Number(((m.frames.length * 1000) / m.wallMs).toFixed(1)),
              range: p.range,
              space: p.space,
              ...(job.variant === 'vcanvas' && m.pix.d2Nearest!.n > 0
                ? { pix: m.pix }
                : {}),
            };
            appendFileSync(
              path.join(outDir, `pixels-${shard}.jsonl`),
              JSON.stringify(line) + '\n'
            );
            console.log(JSON.stringify(line));
          }
        } catch (e) {
          failed++;
          console.log(
            `failed ${fileName}: ${e instanceof Error ? e.message : String(e)}`
          );
        } finally {
          const r = raws.get(fileName);
          if (r) closeSync(r.fd);
          raws.delete(fileName);
          rmSync(rawFile, { force: true });
        }
      }
      await page.close();
    };
    await Promise.all(Array.from({ length: PAGES }, worker));
  } finally {
    await browser.close();
    server.close();
    rmSync(scratch, { recursive: true, force: true });
  }
  if (failed > 0) {
    console.error(`${failed} clip files failed`);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
