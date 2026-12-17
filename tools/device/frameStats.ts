/**
 * R13 part E b (report only): why the app on the emulator loses more of the
 * `dark` clips than the browser does on the same files (R12: web 46/48, app
 * 38/48). Per-frame image statistics at each detector's input, numbers only
 * (apps/web-demo/src/lib/frameStats.ts; FrameStats.kt on Android):
 *
 * - android: the decoder's Y plane (MediaCodec, before conversion) and the
 *   ARGB bitmap MediaPipe gets (YuvToArgb, BT.601 limited range);
 * - web: the frame the web detector gets, drawn to a canvas (Chromium);
 * - ffmpeg: a reference decode of the same file (libavcodec; H.264 decoding
 *   is bit-exact by the standard), its Y plane, and RGB by three candidate
 *   conversions: the app's exact integer formula, BT.601 full range and
 *   BT.709 limited range.
 *
 *   yarn tsx tools/device/frameStats.ts rank <web dir> <ref dir> [n]
 *   yarn tsx tools/device/frameStats.ts ffmpeg <clips dir> <out.jsonl>
 *   yarn tsx tools/device/frameStats.ts report <dir>...
 *
 * `rank` orders the `dark` clips by how often the two detectors disagree
 * (R12 artifacts); the 3 first are committed in frame-stats.json.
 */
/* eslint-disable no-bitwise -- fixed-point pixel math, as in FrameStats.kt */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import {
  planeStats,
  rgbaStats,
  type PlaneStats,
  type RgbStats,
} from '../../apps/web-demo/src/lib/frameStats';
import { isSwap, MATCH_TOL_MS, seesPerson } from '../fixtures/degrade';
import {
  coeffs,
  outShare,
  RangeRule,
  toRgbaWith,
  type Matrix as ColourMatrix,
} from './colourRange';
import { readJsonMaybeGz } from '../fixtures/evalLib';

const LIST = path.join(__dirname, 'frame-stats.json');

// ---- Conversions (ffmpeg leg) ----

const clamp = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);

/** The app's YuvMath.toArgb, exactly (BT.601 limited, nearest chroma). */
export function toRgbaApp(
  y: Uint8Array,
  u: Uint8Array,
  v: Uint8Array,
  w: number,
  h: number
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const cw = w >> 1;
  let o = 0;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const yy = y[row * w + col]! - 16;
      const ci = (row >> 1) * cw + (col >> 1);
      const uu = u[ci]! - 128;
      const vv = v[ci]! - 128;
      const c = 1192 * (yy > 0 ? yy : 0);
      out[o++] = clamp((c + 1634 * vv) >> 10);
      out[o++] = clamp((c - 833 * vv - 400 * uu) >> 10);
      out[o++] = clamp((c + 2066 * uu) >> 10);
      out[o++] = 255;
    }
  }
  return out;
}

export type Matrix = { kr: number; kb: number; full: boolean };
export const BT601_FULL: Matrix = { kr: 0.299, kb: 0.114, full: true };
export const BT709_LIMITED: Matrix = { kr: 0.2126, kb: 0.0722, full: false };

/** Generic Y'CbCr → R'G'B' (nearest chroma), rounded. */
export function toRgba(
  y: Uint8Array,
  u: Uint8Array,
  v: Uint8Array,
  w: number,
  h: number,
  m: Matrix
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const cw = w >> 1;
  const kg = 1 - m.kr - m.kb;
  const ys = m.full ? 1 : 255 / 219;
  const cs = m.full ? 1 : 255 / 224;
  const y0 = m.full ? 0 : 16;
  let o = 0;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const yy = (y[row * w + col]! - y0) * ys;
      const ci = (row >> 1) * cw + (col >> 1);
      const pb = (u[ci]! - 128) * cs;
      const pr = (v[ci]! - 128) * cs;
      const r = yy + 2 * (1 - m.kr) * pr;
      const b = yy + 2 * (1 - m.kb) * pb;
      const g = (yy - m.kr * r - m.kb * b) / kg;
      out[o++] = clamp(Math.round(r));
      out[o++] = clamp(Math.round(g));
      out[o++] = clamp(Math.round(b));
      out[o++] = 255;
    }
  }
  return out;
}

/** Sums of U and V and the chroma sample count. */
function uvSums(u: Uint8Array, v: Uint8Array): [number, number, number] {
  let su = 0;
  let sv = 0;
  for (let i = 0; i < u.length; i++) {
    su += u[i]!;
    sv += v[i]!;
  }
  return [su, sv, u.length];
}

export type StatsLine = {
  file: string;
  leg: 'android' | 'web' | 'ffmpeg' | 'meta' | 'opt2a';
  /** leg meta: the file's stream tags (ffprobe). */
  meta?: StreamMeta;
  /** android: the decoder's output format (MediaFormat color keys, -1 unset). */
  fmt?: { range: number; standard: number; transfer: number };
  open?: number;
  variant?: string;
  i: number;
  t: number;
  w: number;
  h: number;
  /** The detector's input (android, web); the app's formula on ffmpeg. */
  rgb: RgbStats;
  /** ffmpeg only: the two other candidate conversions. */
  rgb601full?: RgbStats;
  rgb709?: RgbStats;
  /**
   * ffmpeg only (R14, ADR-0017): the app's R14 formula with the range and
   * matrix the file declares (rule c when it declares none), and that choice.
   */
  rgbRef?: RgbStats;
  ref?: string;
  /** android: the coefficients used, how they were chosen, conversion ms. */
  conv?: string;
  how?: string;
  ms?: number;
  y?: PlaneStats;
  uv?: [number, number, number];
};

/** One decoded yuv420p frame → its ffmpeg-leg line. */
/** Range and matrix a file declares (ffprobe tags); null range = undeclared. */
export function declared(meta: StreamMeta | undefined): {
  full: boolean | null;
  matrix: ColourMatrix;
} {
  const r = meta?.color_range;
  const full = r === 'pc' ? true : r === 'tv' ? false : null;
  const cs = meta?.color_space ?? '';
  const matrix: ColourMatrix = cs.startsWith('bt709')
    ? 'bt709'
    : cs.startsWith('bt2020')
      ? 'bt2020'
      : 'bt601';
  return { full, matrix };
}

/** The reference choice of one frame: declared, else rule (c) in frame order. */
export function refChoice(
  meta: StreamMeta | undefined,
  rule: RangeRule,
  y: Uint8Array,
  w: number,
  h: number
): { full: boolean; matrix: ColourMatrix; label: string } {
  const d = declared(meta);
  const full = d.full ?? rule.observe(outShare(y, w, h));
  return {
    full,
    matrix: d.matrix,
    label: `${d.matrix}-${full ? 'full' : 'limited'}${d.full === null ? ' (rule)' : ''}`,
  };
}

export function ffmpegLine(
  file: string,
  i: number,
  t: number,
  w: number,
  h: number,
  frame: Uint8Array,
  ref?: { full: boolean; matrix: ColourMatrix; label: string }
): StatsLine {
  const ys = w * h;
  const cs = (w >> 1) * (h >> 1);
  const y = frame.subarray(0, ys);
  const u = frame.subarray(ys, ys + cs);
  const v = frame.subarray(ys + cs, ys + 2 * cs);
  return {
    file,
    leg: 'ffmpeg',
    i,
    t,
    w,
    h,
    rgb: rgbaStats(toRgbaApp(y, u, v, w, h)),
    rgb601full: rgbaStats(toRgba(y, u, v, w, h, BT601_FULL)),
    rgb709: rgbaStats(toRgba(y, u, v, w, h, BT709_LIMITED)),
    ...(ref
      ? {
          rgbRef: rgbaStats(
            toRgbaWith(y, u, v, w, h, coeffs(ref.full, ref.matrix))
          ),
          ref: ref.label,
        }
      : {}),
    y: planeStats(y, w, h),
    uv: uvSums(u, v),
  };
}

export type StreamMeta = {
  width: number;
  height: number;
  pix_fmt: string;
  color_range?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
};

function probe(file: string): {
  w: number;
  h: number;
  times: number[];
  meta: StreamMeta;
} {
  const s = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,pix_fmt,color_range,color_space,color_transfer,color_primaries',
        '-of',
        'json',
        file,
      ],
      { encoding: 'utf8' }
    )
  ).streams[0] as StreamMeta;
  // yuvj420p is the same layout with the full-range tag.
  if (s.pix_fmt !== 'yuv420p' && s.pix_fmt !== 'yuvj420p')
    throw new Error(`${file}: ${s.pix_fmt}`);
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
    .map((x) => Math.round(x * 1000))
    .sort((a, b) => a - b);
  return { w: s.width, h: s.height, times, meta: s };
}

/** The ffmpeg leg of one clip, appended to `out` (one line per frame). */
export async function ffmpegLeg(file: string, out: string): Promise<number> {
  const { w, h, times, meta } = probe(file);
  const size = w * h + 2 * (w >> 1) * (h >> 1);
  const name = path.basename(file);
  appendFileSync(out, JSON.stringify({ file: name, leg: 'meta', meta }) + '\n');
  const proc = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      file,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'yuv420p',
      '-',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  );
  let buf = Buffer.alloc(0);
  let i = 0;
  const rule = new RangeRule();
  for await (const chunk of proc.stdout) {
    buf = Buffer.concat([buf, chunk as Buffer]);
    while (buf.length >= size) {
      const frame = new Uint8Array(buf.subarray(0, size));
      buf = buf.subarray(size);
      appendFileSync(
        out,
        JSON.stringify(
          ffmpegLine(
            name,
            i,
            times[i] ?? -1,
            w,
            h,
            frame,
            refChoice(meta, rule, frame.subarray(0, w * h), w, h)
          )
        ) + '\n'
      );
      i++;
    }
  }
  await new Promise((r) => proc.on('close', r));
  return i;
}

// ---- Ranking (which dark clips) ----

export type Disagreement = {
  id: string;
  frames: number;
  onlyApp: number;
  onlyWeb: number;
  swaps: number;
  share: number;
};

/**
 * Frames (matched by time, ±MATCH_TOL_MS) where exactly one detector sees a
 * person, or both do with left and right swapped.
 */
export function disagreement(
  id: string,
  app: readonly PoseFrame[],
  web: readonly PoseFrame[]
): Disagreement {
  const sorted = [...web].sort((a, b) => a.t - b.t);
  let k = 0;
  let frames = 0;
  let onlyApp = 0;
  let onlyWeb = 0;
  let swaps = 0;
  for (const a of [...app].sort((x, y) => x.t - y.t)) {
    while (
      k + 1 < sorted.length &&
      Math.abs(sorted[k + 1]!.t - a.t) <= Math.abs(sorted[k]!.t - a.t)
    )
      k++;
    const b = sorted[k];
    if (!b || Math.abs(b.t - a.t) > MATCH_TOL_MS) continue;
    frames++;
    const sa = seesPerson(a);
    const sb = seesPerson(b);
    if (sa && !sb) onlyApp++;
    else if (sb && !sa) onlyWeb++;
    else if (sa && sb && isSwap(a, b)) swaps++;
  }
  return {
    id,
    frames,
    onlyApp,
    onlyWeb,
    swaps,
    share: frames ? (onlyApp + onlyWeb + swaps) / frames : 0,
  };
}

function landmarkFiles(dir: string, detector: string): Map<string, string> {
  const out = new Map<string, string>();
  const suffix = `.${detector}.landmarks.json`;
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(suffix) || e.name.endsWith(`${suffix}.gz`))
        out.set(e.name.slice(0, e.name.indexOf(suffix)), full);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

const framesOf = (f: string) =>
  (readJsonMaybeGz(f) as { frames: PoseFrame[] }).frames;

export function rank(webDir: string, refDir: string): Disagreement[] {
  const web = landmarkFiles(webDir, 'mp-web-deg-dark');
  const app = landmarkFiles(refDir, 'mp-full-deg-dark');
  const rows: Disagreement[] = [];
  for (const [id, wf] of web) {
    const af = app.get(id);
    if (af) rows.push(disagreement(id, framesOf(af), framesOf(wf)));
  }
  return rows.sort((a, b) => b.share - a.share || a.id.localeCompare(b.id));
}

// ---- Report ----

const mean = (s: number, n: number) => (n ? s / n : Number.NaN);
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '—');
const pc = (a: number, b: number) =>
  b ? `${((100 * a) / b).toFixed(1)}%` : '—';
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)]! : Number.NaN;
};

function readLines(dirs: readonly string[]): StatsLine[] {
  const out: StatsLine[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/^framestats-.*\.jsonl$/.test(e.name))
        for (const l of readFileSync(full, 'utf8').split('\n'))
          if (l.trim()) out.push(JSON.parse(l) as StatsLine);
    }
  };
  for (const d of dirs) if (existsSync(d)) walk(d);
  return out;
}

/** Same statistics, field by field. */
export const sameRgb = (a: RgbStats, b: RgbStats): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
export const samePlane = (a: PlaneStats, b: PlaneStats): boolean =>
  a.n === b.n &&
  a.sum === b.sum &&
  a.u16 === b.u16 &&
  JSON.stringify(a.hist) === JSON.stringify(b.hist) &&
  JSON.stringify(a.pct) === JSON.stringify(b.pct);

/** Mean per-frame value of a statistic over frames. */
function avg(ls: readonly StatsLine[], f: (l: StatsLine) => number): number {
  return ls.length ? ls.reduce((s, l) => s + f(l), 0) / ls.length : Number.NaN;
}

const lumaMean = (s: RgbStats) => mean(s.sum[0], s.n);

/** L1 distance of two luma histograms as shares, 0–2. */
export const histL1 = (a: RgbStats, b: RgbStats): number =>
  a.hist.reduce((s, x, k) => s + Math.abs(x / a.n - b.hist[k]! / b.n), 0);

const avg2 = (pairs: ReadonlyArray<[number, number]>, k: 0 | 1) =>
  pairs.length ? pairs.reduce((s, p) => s + p[k], 0) / pairs.length : NaN;

/** The android lines of one clip: the longest openReplay of it. */
function androidRun(ls: readonly StatsLine[]): StatsLine[] {
  const byOpen = new Map<number, StatsLine[]>();
  for (const l of ls) {
    const k = l.open ?? 0;
    byOpen.set(k, [...(byOpen.get(k) ?? []), l]);
  }
  let best: StatsLine[] = [];
  for (const v of byOpen.values()) if (v.length > best.length) best = v;
  return best.sort((a, b) => a.i - b.i);
}

/** Option names of the ADR-0017 measurement, in table order. */
export const COLOUR_OPTIONS: ReadonlyArray<[string, string]> = [
  ['mediapipe', 'bitmap thật vào MediaPipe (R14)'],
  ['opt0-bt601-limited', '0: luôn BT.601 limited (trước R14)'],
  ['opt1-range', '1: bộ đổi của dự án theo dải/ma trận'],
  ['opt2c-mmr', '2c: MediaMetadataRetriever (nền tảng)'],
];

export type ColourRow = {
  file: string;
  option: string;
  conv: string;
  frames: number;
  meanDiff: number;
  maxDiff: number;
  /** Frames whose mean luma is within 1 level of the reference. */
  within1: number;
  msMedian: number;
  msP95: number;
};

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length
    ? s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]!
    : NaN;
};

/**
 * ADR-0017: each option's bitmap against the ffmpeg reference decode with
 * the correct formula (rgbRef), frame by frame (same index): |mean luma
 * difference|, and the option's conversion time.
 */
export function colourRows(lines: readonly StatsLine[]): ColourRow[] {
  const rows: ColourRow[] = [];
  const files = [
    ...new Set(lines.filter((l) => l.leg === 'ffmpeg').map((l) => l.file)),
  ].sort();
  for (const file of files) {
    const ref = new Map(
      lines
        .filter((l) => l.file === file && l.leg === 'ffmpeg' && l.rgbRef)
        .map((l) => [l.i, l])
    );
    const android = lines.filter((l) => l.file === file && l.leg === 'android');
    for (const [option] of COLOUR_OPTIONS) {
      const ls = androidRun(
        android.filter((l) =>
          option === 'mediapipe'
            ? !l.variant?.startsWith('opt')
            : l.variant === option
        )
      );
      const diffs: number[] = [];
      for (const a of ls) {
        const r = ref.get(a.i);
        if (r?.rgbRef)
          diffs.push(Math.abs(lumaMean(a.rgb) - lumaMean(r.rgbRef)));
      }
      const ms = ls.filter((l) => typeof l.ms === 'number').map((l) => l.ms!);
      rows.push({
        file,
        option,
        conv: [...new Set(ls.map((l) => l.conv ?? '?'))].join(', '),
        frames: diffs.length,
        meanDiff: diffs.length
          ? diffs.reduce((x, y) => x + y, 0) / diffs.length
          : NaN,
        maxDiff: diffs.length ? Math.max(...diffs) : NaN,
        within1: diffs.filter((d) => d <= 1).length,
        msMedian: quantile(ms, 0.5),
        msP95: quantile(ms, 0.95),
      });
    }
  }
  return rows;
}

export function colourMarkdown(lines: readonly StatsLine[]): string {
  const label = new Map(COLOUR_OPTIONS);
  const refs = new Map<string, string>();
  for (const l of lines)
    if (l.leg === 'ffmpeg' && l.ref) {
      const prev = refs.get(l.file);
      if (!prev?.split(', ').includes(l.ref))
        refs.set(l.file, prev ? `${prev}, ${l.ref}` : l.ref);
    }
  const out = [
    '### ADR-0017: độ đúng màu và thời gian đổi màu của từng phương án (emulator)',
    '',
    'Tham chiếu: giải mã ffmpeg cùng file, đổi bằng công thức đúng với thẻ màu của file (không khai báo: luật c). Lệch = |độ sáng TB của bitmap − độ sáng TB của tham chiếu| từng khung (ghép theo thứ tự khung). Đạt khi mọi khung ≤ 1 mức. Thời gian: một lần đổi trên emulator (2c: thời gian một lô 30 khung chia số khung, gồm cả giải mã).',
    '',
    '| Clip | Tham chiếu | Phương án | Công thức dùng | Khung | Lệch TB | Lệch lớn nhất | Khung ≤ 1 mức | Thời gian trung vị / p95 (ms) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of colourRows(lines)) {
    out.push(
      `| ${r.file} | ${refs.get(r.file) ?? '—'} | ${label.get(r.option)} | ${r.conv} | ${r.frames} | ${f2(r.meanDiff)} | ${f2(r.maxDiff)} | ${r.within1}/${r.frames} | ${f2(r.msMedian)} / ${f2(r.msP95)} |`
    );
  }
  const tries = lines.filter((l) => l.leg === 'opt2a');
  if (tries.length) {
    out.push(
      '',
      'Phương án 2a (MediaImageBuilder với Image YUV của bộ giải mã), một lần mỗi clip:',
      ''
    );
    for (const t of tries)
      out.push(`- ${t.file}: ${(t as unknown as { result: string }).result}`);
  }
  return out.join('\n') + '\n';
}

export function report(lines: readonly StatsLine[]): string {
  const files = [
    ...new Set(
      lines
        .filter((l) => l.leg !== 'meta' && l.leg !== 'opt2a')
        .map((l) => l.file)
    ),
  ].sort();
  const tags: string[] = [];
  const out = [
    '### Đường ảnh khi tối: thống kê khung ở đầu vào bộ nhận dạng (R13 phần E b, chỉ báo cáo)',
    '',
    'Chỉ số, không ảnh. android = mặt Y của bộ giải mã MediaCodec và bitmap ARGB đưa vào MediaPipe; web = khung đưa vào bộ nhận dạng web (Chromium, vẽ ra canvas); ffmpeg = giải mã tham chiếu cùng file, đổi màu theo công thức của app. Độ sáng = (77R + 150G + 29B + 128) >> 8.',
    '',
    '| Clip | Nhánh | Khung | Độ sáng TB | p5 / p50 / p95 | Điểm đen (độ sáng 0) | R / G / B TB | Y TB (thô) | Y < 16 (thô) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  const checks: string[] = [];
  for (const file of files) {
    const of = (leg: string) =>
      lines.filter((l) => l.file === file && l.leg === leg);
    const android = androidRun(
      of('android').filter((l) => !l.variant?.startsWith('opt'))
    );
    const meta = of('meta')[0]?.meta;
    const fmt = android[0]?.fmt;
    tags.push(
      `| ${file} | ${meta ? `${meta.pix_fmt}, range ${meta.color_range ?? '?'}, matrix ${meta.color_space ?? '?'}, transfer ${meta.color_transfer ?? '?'}, primaries ${meta.color_primaries ?? '?'}` : '—'} | ${fmt ? `range ${fmt.range}, standard ${fmt.standard}, transfer ${fmt.transfer}` : '—'} |`
    );
    const web = of('web').sort((a, b) => a.i - b.i);
    const ff = of('ffmpeg').sort((a, b) => a.i - b.i);
    const row = (
      leg: string,
      ls: StatsLine[],
      pick: (l: StatsLine) => RgbStats
    ) => {
      if (!ls.length) return `| ${file} | ${leg} | 0 | — | — | — | — | — | — |`;
      const n = ls.reduce((s, l) => s + pick(l).n, 0);
      const black = ls.reduce((s, l) => s + pick(l).black, 0);
      const ch = (c: number) =>
        f1(avg(ls, (l) => mean(pick(l).sum[c]!, pick(l).n)));
      const p = (k: number) => median(ls.map((l) => pick(l).pct[k]!));
      const withY = ls.filter((l) => l.y);
      const yMean = withY.length
        ? f1(avg(withY, (l) => mean(l.y!.sum, l.y!.n)))
        : '—';
      const yUnder = withY.length
        ? pc(
            withY.reduce((s, l) => s + l.y!.u16, 0),
            withY.reduce((s, l) => s + l.y!.n, 0)
          )
        : '—';
      return `| ${file} | ${leg} | ${ls.length} | ${f2(avg(ls, (l) => lumaMean(pick(l))))} | ${p(0)} / ${p(1)} / ${p(2)} | ${pc(black, n)} | ${ch(1)} / ${ch(2)} / ${ch(3)} | ${yMean} | ${yUnder} |`;
    };
    out.push(row('android (bitmap vào MediaPipe)', android, (l) => l.rgb));
    out.push(row('web (Chromium)', web, (l) => l.rgb));
    out.push(row('ffmpeg + công thức app', ff, (l) => l.rgb));
    const f601 = ff.filter((l) => l.rgb601full);
    out.push(row('ffmpeg + BT.601 full', f601, (l) => l.rgb601full!));
    out.push(row('ffmpeg + BT.709 limited', f601, (l) => l.rgb709!));

    // Exact checks, frame by frame (same index).
    const byI = (ls: StatsLine[]) => new Map(ls.map((l) => [l.i, l]));
    const ffI = byI(ff);
    let yPairs = 0;
    let ySame = 0;
    let rgbSame = 0;
    for (const a of android) {
      const r = ffI.get(a.i);
      if (!r || !a.y || !r.y) continue;
      yPairs++;
      if (samePlane(a.y, r.y)) ySame++;
      if (sameRgb(a.rgb, r.rgb)) rgbSame++;
    }
    const webPairs = web.filter((l) => ffI.has(l.i));
    const both = (a: RgbStats, b: RgbStats | undefined): [number, number] =>
      b ? [Math.abs(lumaMean(a) - lumaMean(b)), histL1(a, b)] : [NaN, NaN];
    const cell = (pairs: Array<[number, number]>) =>
      `${f2(avg2(pairs, 0))} / ${f2(avg2(pairs, 1))}`;
    const dist = (pick: (l: StatsLine) => RgbStats | undefined) =>
      cell(webPairs.map((l) => both(l.rgb, pick(ffI.get(l.i)!))));
    const anI = byI(android);
    const webVsApp = cell(
      web.filter((l) => anI.has(l.i)).map((l) => both(l.rgb, anI.get(l.i)!.rgb))
    );
    checks.push(
      `| ${file} | ${ySame}/${yPairs} | ${rgbSame}/${yPairs} | ${dist((l) => l.rgb)} | ${dist((l) => l.rgb601full)} | ${dist((l) => l.rgb709)} | ${webVsApp} |`
    );
  }
  out.push(
    '',
    'Kiểm từng khung (ghép theo thứ tự khung):',
    '',
    'Mỗi ô so web: lệch độ sáng trung bình / lệch phân bố độ sáng (L1 của 16 ngăn, 0–2), trung bình theo khung. Ô nhỏ nhất cho biết Chromium đổi màu giống cách nào.',
    '',
    '| Clip | Mặt Y android = ffmpeg (giống hệt) | Bitmap android = ffmpeg + công thức app (giống hệt) | Web so với ffmpeg + công thức app | Web so với ffmpeg + BT.601 full | Web so với ffmpeg + BT.709 limited | Web so với android |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...checks,
    '',
    'Thẻ màu của file (ffprobe) và định dạng ra của MediaCodec (KEY_COLOR_RANGE 1 = full, 2 = limited; KEY_COLOR_STANDARD 1 = BT.709, 2/4 = BT.601; -1 = không đặt):',
    '',
    '| Clip | ffprobe | MediaCodec |',
    '| --- | --- | --- |',
    ...tags,
    '',
    colourMarkdown(lines)
  );
  return out.join('\n');
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'rank') {
    const rows = rank(args[0]!, args[1]!);
    const n = Number(args[2] ?? 3);
    console.log(
      '| # | Clip | Khung | Chỉ app thấy người | Chỉ web thấy | Đổi trái/phải | Lệch |'
    );
    console.log('| --- | --- | --- | --- | --- | --- | --- |');
    rows.forEach((r, i) =>
      console.log(
        `| ${i + 1} | ${r.id} | ${r.frames} | ${r.onlyApp} | ${r.onlyWeb} | ${r.swaps} | ${(100 * r.share).toFixed(1)}% |`
      )
    );
    console.log(
      JSON.stringify(rows.slice(0, n).map((r) => `${r.id}.dark.mp4`))
    );
  } else if (cmd === 'ffmpeg') {
    const [clips, out] = args;
    const list = JSON.parse(readFileSync(LIST, 'utf8')) as { files: string[] };
    for (const f of list.files) {
      const file = path.join(clips!, f);
      if (!existsSync(file)) continue;
      console.log(`${f}: ${await ffmpegLeg(file, out!)} frames`);
    }
  } else if (cmd === 'report') {
    process.stdout.write(report(readLines(args)));
  } else {
    console.error('usage: frameStats.ts rank|ffmpeg|report ...');
    process.exit(2);
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
