/**
 * R14 part A a: the colour tags and the luma spread of every dev source video
 * (docs/adr/0017-frame-colour-range.md). Numbers only: no video is kept.
 *
 *   yarn tsx tools/device/probeSources.ts probe <plan.json> <out.jsonl> [frames]
 *   yarn tsx tools/device/probeSources.ts table <out.jsonl>
 *
 * `probe` walks the unique source URLs of a replay plan (`replay.ts plan`,
 * dev clips only), 30 s apart (CLAUDE.md, rule 3). For each source it reads the
 * stream tags with ffprobe, then for each clean clip cut from it decodes the
 * first `frames` frames from the cut start (HTTP range reads: the file is not
 * downloaded whole, nothing is written to disk) and counts the luma samples
 * below 16 and above 235, which a limited-range stream does not use for
 * picture content (ITU-R BT.601 / BT.709: black 16, white 235). The raw Y
 * plane is taken with `extractplanes=y`, which copies the samples untouched.
 */
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import type { PlannedClip } from './replayLib';

const UA = 'gym-for-everyone-device-lab (open source test runner)';
const GAP_MS = 30_000;

export type SourceTags = {
  codec: string;
  pixFmt: string;
  range: string;
  matrix: string;
  transfer: string;
  primaries: string;
  width: number;
  height: number;
};

export type LumaSpread = {
  frames: number;
  /** Luma samples counted. */
  n: number;
  below16: number;
  above235: number;
  /** Largest per-frame share of samples outside 16..235. */
  maxFrameOut: number;
  min: number;
  max: number;
};

export type ProbeLine =
  | { kind: 'source'; url: string; clips: string[]; tags: SourceTags }
  | {
      kind: 'clip';
      url: string;
      clipId: string;
      startS: number;
      spread: LumaSpread;
    }
  | { kind: 'error'; url: string; clipId?: string; error: string };

/** Counts luma samples of raw 8-bit planes (`w*h` bytes per frame). */
export function lumaSpread(raw: Uint8Array, w: number, h: number): LumaSpread {
  const size = w * h;
  const frames = Math.floor(raw.length / size);
  let below16 = 0;
  let above235 = 0;
  let maxFrameOut = 0;
  let min = 255;
  let max = 0;
  for (let f = 0; f < frames; f++) {
    let out = 0;
    for (let i = f * size, end = i + size; i < end; i++) {
      const y = raw[i]!;
      if (y < 16) {
        below16++;
        out++;
      } else if (y > 235) {
        above235++;
        out++;
      }
      if (y < min) min = y;
      if (y > max) max = y;
    }
    maxFrameOut = Math.max(maxFrameOut, out / size);
  }
  return { frames, n: frames * size, below16, above235, maxFrameOut, min, max };
}

/** Unique source URLs of the clean clips, in plan order. */
export function sourcesOf(plan: PlannedClip[]): Map<string, PlannedClip[]> {
  const out = new Map<string, PlannedClip[]>();
  for (const c of plan) {
    if (c.id !== c.clipId || !c.url) continue; // degraded copies share the source
    const list = out.get(c.url) ?? [];
    if (!list.some((x) => x.clipId === c.clipId)) list.push(c);
    out.set(c.url, list);
  }
  return out;
}

function probeTags(url: string): SourceTags {
  const json = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-user_agent',
      UA,
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,pix_fmt,color_range,color_space,color_transfer,color_primaries,width,height',
      '-of',
      'json',
      url,
    ],
    { encoding: 'utf8', timeout: 180_000 }
  );
  const s = JSON.parse(json).streams[0] ?? {};
  return {
    codec: s.codec_name ?? '?',
    pixFmt: s.pix_fmt ?? '?',
    range: s.color_range ?? 'unknown',
    matrix: s.color_space ?? 'unknown',
    transfer: s.color_transfer ?? 'unknown',
    primaries: s.color_primaries ?? 'unknown',
    width: s.width ?? 0,
    height: s.height ?? 0,
  };
}

function readY(url: string, startS: number, frames: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', [
      '-v',
      'error',
      '-user_agent',
      UA,
      '-ss',
      String(startS),
      '-i',
      url,
      '-frames:v',
      String(frames),
      '-an',
      '-vf',
      'extractplanes=y',
      '-f',
      'rawvideo',
      '-',
    ]);
    const chunks: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d: Buffer) => chunks.push(d));
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(chunks))
        : reject(new Error(err.trim() || `ffmpeg ${code}`))
    );
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function probe(planPath: string, out: string, frames: number) {
  const plan = JSON.parse(readFileSync(planPath, 'utf8')) as PlannedClip[];
  const sources = sourcesOf(plan);
  let first = true;
  for (const [url, clips] of sources) {
    if (!first) await sleep(GAP_MS);
    first = false;
    const write = (l: ProbeLine) =>
      appendFileSync(out, JSON.stringify(l) + '\n');
    let tags: SourceTags;
    try {
      tags = probeTags(url);
    } catch (e) {
      write({
        kind: 'error',
        url,
        error: String((e as Error).message).slice(0, 300),
      });
      continue;
    }
    write({ kind: 'source', url, clips: clips.map((c) => c.clipId), tags });
    // The decoder's output plane has the coded size (the cut scales later).
    for (const c of clips) {
      const startS = c.cut?.startS ?? 0;
      try {
        const raw = await readY(url, startS, frames);
        write({
          kind: 'clip',
          url,
          clipId: c.clipId,
          startS,
          spread: lumaSpread(raw, tags.width, tags.height),
        });
      } catch (e) {
        write({
          kind: 'error',
          url,
          clipId: c.clipId,
          error: String((e as Error).message).slice(0, 300),
        });
      }
    }
    process.stderr.write(`${clips[0]!.clipId}: ${tags.range} ${tags.matrix}\n`);
  }
}

const pct = (x: number) => (100 * x).toFixed(3);

/** Markdown: one row per source, then the counts by declared range. */
export function probeMarkdown(lines: ProbeLine[]): string {
  const sources = lines.filter((l) => l.kind === 'source');
  const clips = lines.filter((l) => l.kind === 'clip');
  const errors = lines.filter((l) => l.kind === 'error');
  const rows = [
    '| Nguồn (clip đầu) | Số clip | Codec | pix_fmt | Dải (range) | Ma trận | Hàm truyền | Y<16 (%) | Y>235 (%) | max/khung (%) | Y min–max |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  const count: Record<string, number> = {};
  for (const s of sources) {
    const cs = clips.filter((c) => c.url === s.url);
    const n = cs.reduce((a, c) => a + c.spread.n, 0) || 1;
    const b = cs.reduce((a, c) => a + c.spread.below16, 0);
    const o = cs.reduce((a, c) => a + c.spread.above235, 0);
    const mf = Math.max(0, ...cs.map((c) => c.spread.maxFrameOut));
    const lo = Math.min(255, ...cs.map((c) => c.spread.min));
    const hi = Math.max(0, ...cs.map((c) => c.spread.max));
    const t = s.tags;
    const group =
      t.range === 'pc' ? 'full' : t.range === 'tv' ? 'limited' : 'unknown';
    count[group] = (count[group] ?? 0) + 1;
    rows.push(
      `| ${s.clips[0]} | ${s.clips.length} | ${t.codec} | ${t.pixFmt} | ${t.range} | ${t.matrix} | ${t.transfer} | ${pct(b / n)} | ${pct(o / n)} | ${pct(mf)} | ${lo}–${hi} |`
    );
  }
  rows.push(
    '',
    `Nguồn: ${sources.length}; full (pc): ${count.full ?? 0}; limited (tv): ${count.limited ?? 0}; không khai báo: ${count.unknown ?? 0}; lỗi: ${errors.length}.`
  );
  for (const e of errors)
    rows.push(`- lỗi ${e.clipId ?? ''} ${e.url}: ${e.error}`);
  return rows.join('\n');
}

if (require.main === module) {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === 'probe' && a && b) {
    probe(a, b, Number(c ?? 90)).catch((e) => {
      console.error(e);
      process.exit(1);
    });
  } else if (cmd === 'table' && a) {
    const lines = readFileSync(a, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as ProbeLine);
    console.log(probeMarkdown(lines));
  } else {
    console.error(
      'usage: probeSources.ts probe <plan.json> <out.jsonl> [frames] | table <out.jsonl>'
    );
    process.exit(2);
  }
}
