/**
 * R12 part D (CI, device workflow): runs the web demo's detector (the app's
 * model through MediaPipe Tasks Vision web, CPU delegate, headless Chromium)
 * on the cut replay clips, every frame at the clip's own frame times.
 *
 * Clips: the core group on its setup and every negative dev clip, the set
 * the R11 degrade replays use (plan entries with a `dark` degrade), clean
 * and dark. Writes per clip, joint coordinates only:
 *   <out>/<exercise>/<clip>.mp-web.landmarks.json            (clean)
 *   <out>/<exercise>/<clip>.mp-web-deg-dark.landmarks.json   (dark)
 * and one line per run in <out>/light-<shard>.jsonl (mean frame brightness, key
 * joint visibility, frames with a person). R13 part E b: for the clips named
 * in tools/device/frame-stats.json, one line per frame in
 * <out>/framestats-web-<shard>.jsonl (integer sums and histograms of the
 * frame the detector was given, src/lib/frameStats.ts). Videos are only
 * read from the clips cache; nothing is written but numbers.
 *
 *   yarn run -T tsx scripts/measure-clips.ts <plan.json> <clips dir> <out> <shard> <shards>
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const STATS_LIST = path.resolve(APP, '../../tools/device/frame-stats.json');
const PORT = 4175;
/** Pages in parallel per runner (the wasm detector uses one thread). */
const PAGES = 3;

type PlanEntry = {
  clipId: string;
  exercise: string;
  offsetMs: number;
  file: string;
  degrade?: { profile: string };
};

type Job = {
  clipId: string;
  exercise: string;
  offsetMs: number;
  file: string;
  variant: 'clean' | 'dark';
};

/** The measurement page's hook (src/measure.ts). */
type MeasurePage = {
  __gfeMeasure?: (
    url: string,
    timesMs: number[],
    delegate?: string,
    withStats?: boolean
  ) => Promise<unknown>;
};

type Measured = {
  delegate: string;
  frames: Array<{ t: number; lm: Array<{ x: number; y: number; v: number }> }>;
  withPerson: number;
  meanLuma: number;
  meanKeyVisibility: number | null;
  wallMs: number;
  stats?: Array<Record<string, unknown>>;
};

/** Presentation times of every video frame, ms (ffprobe). */
function frameTimes(file: string): number[] {
  const out = execFileSync(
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
  );
  return out
    .split('\n')
    .map((l) => Number.parseFloat(l))
    .filter((x) => Number.isFinite(x))
    .map((s) => s * 1000)
    .sort((a, b) => a - b);
}

/** Display size of the video (the engine's aspect ratio), ffprobe. */
function videoSize(file: string): { width: number; height: number } {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:stream_side_data=rotation',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' }
  );
  const st = (
    JSON.parse(out) as {
      streams: Array<{
        width: number;
        height: number;
        side_data_list?: Array<{ rotation?: number }>;
      }>;
    }
  ).streams[0]!;
  const rot = Math.abs(st.side_data_list?.[0]?.rotation ?? 0) % 180;
  return rot === 90
    ? { width: st.height, height: st.width }
    : { width: st.width, height: st.height };
}

async function main() {
  const [planFile, clipsDir, outDir, shardArg, shardsArg] =
    process.argv.slice(2);
  if (!planFile || !clipsDir || !outDir) {
    console.error(
      'usage: measure-clips.ts <plan.json> <clips dir> <out> [shard] [shards]'
    );
    process.exit(2);
  }
  const shard = Number(shardArg ?? 0);
  const shards = Number(shardsArg ?? 1);
  const plan = JSON.parse(readFileSync(planFile, 'utf8')) as PlanEntry[];
  const set = plan
    .filter((p) => p.degrade?.profile === 'dark')
    .sort((a, b) => a.clipId.localeCompare(b.clipId));
  const jobs: Job[] = [];
  set.forEach((p, i) => {
    if (i % shards !== shard) return;
    const base = {
      clipId: p.clipId,
      exercise: p.exercise,
      offsetMs: p.offsetMs,
    };
    jobs.push({ ...base, file: `${p.clipId}.mp4`, variant: 'clean' });
    jobs.push({ ...base, file: p.file, variant: 'dark' });
  });
  console.log(`shard ${shard}/${shards}: ${jobs.length} runs`);
  const statsFiles = new Set(
    existsSync(STATS_LIST)
      ? (JSON.parse(readFileSync(STATS_LIST, 'utf8')) as { files: string[] })
          .files
      : []
  );
  mkdirSync(outDir, { recursive: true });

  const server = spawn(
    'yarn',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    {
      cwd: APP,
      stdio: 'ignore',
    }
  );
  let browser: Browser | null = null;
  try {
    const base = `http://localhost:${PORT}/`;
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(base)).ok) break;
      } catch {
        // starting
      }
      if (i > 120) throw new Error('vite preview did not start');
      await new Promise((r) => setTimeout(r, 500));
    }
    browser = await chromium.launch();
    let next = 0;
    const worker = async () => {
      const page = await browser!.newPage();
      // Clips are served to the page from the local cache, same origin.
      await page.route('**/clips/**', (route) => {
        const name = decodeURIComponent(
          new URL(route.request().url()).pathname.split('/').pop()!
        );
        return route.fulfill({
          path: path.join(clipsDir, name),
          contentType: 'video/mp4',
        });
      });
      await page.goto(`${base}measure.html`);
      await page.waitForFunction(
        () => typeof (window as MeasurePage).__gfeMeasure === 'function'
      );
      while (next < jobs.length) {
        const job = jobs[next++]!;
        const file = path.join(clipsDir, job.file);
        if (!existsSync(file)) {
          console.log(`missing ${job.file}`);
          continue;
        }
        const times = frameTimes(file);
        const size = videoSize(file);
        const withStats = statsFiles.has(job.file);
        const m = (await page.evaluate(
          ([url, ts, st]) =>
            (window as MeasurePage).__gfeMeasure!(
              url as string,
              ts as number[],
              'CPU',
              st as boolean
            ),
          [`clips/${encodeURIComponent(job.file)}`, times, withStats] as const
        )) as Measured;
        if (m.stats) {
          appendFileSync(
            path.join(outDir, `framestats-web-${shard}.jsonl`),
            m.stats
              .map((s) => JSON.stringify({ file: job.file, leg: 'web', ...s }))
              .join('\n') + '\n'
          );
        }
        const detector = job.variant === 'clean' ? 'mp-web' : 'mp-web-deg-dark';
        const dir = path.join(outDir, job.exercise);
        mkdirSync(dir, { recursive: true });
        const doc = {
          meta: {
            id: job.clipId,
            extractor: {
              tool: '@mediapipe/tasks-vision (web, R12)',
              model: 'pose_landmarker_full',
              detector,
              delegate: m.delegate,
              via: 'web demo detector, headless Chromium, every frame at its presentation time',
            },
          },
          frames: m.frames.map((f) => ({
            t: f.t + job.offsetMs,
            lm: f.lm,
            src: 'mediapipe',
            width: size.width,
            height: size.height,
            mirrored: false,
          })),
        };
        writeFileSync(
          path.join(dir, `${job.clipId}.${detector}.landmarks.json`),
          JSON.stringify(doc)
        );
        const line = {
          clipId: job.clipId,
          exercise: job.exercise,
          variant: job.variant,
          frames: m.frames.length,
          withPerson: m.withPerson,
          meanLuma: Number(m.meanLuma.toFixed(2)),
          meanKeyVisibility:
            m.meanKeyVisibility === null
              ? null
              : Number(m.meanKeyVisibility.toFixed(4)),
          delegate: m.delegate,
          wallMs: Math.round(m.wallMs),
          fps: Number(((m.frames.length * 1000) / m.wallMs).toFixed(1)),
        };
        appendFileSync(
          path.join(outDir, `light-${shard}.jsonl`),
          JSON.stringify(line) + '\n'
        );
        console.log(JSON.stringify(line));
      }
      await page.close();
    };
    await Promise.all(Array.from({ length: PAGES }, worker));
  } finally {
    await browser?.close();
    server.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
