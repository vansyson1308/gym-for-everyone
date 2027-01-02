/**
 * camera-pipeline report (R10 Part C, docs/adr/0006-pose-detector.md round
 * 4): one row per segment of tools/device/pipeline-loop.json, from the
 * GFE_PERF samples the app wrote (camera-<n>-<detector>.json):
 *
 * - camera fps: frames reaching the frame processor per second, and the
 *   mean gap between the sensor timestamps of consecutive frames (the
 *   camera delivers ~30 fps when nothing holds its buffers);
 * - f_op: detections per second (results reaching JS);
 * - drops: frames the async runner refused (busy) + frames replaced in the
 *   worker's slot;
 * - the latency split of each result (ms, median / p95), see
 *   example/src/diagnostics/perf.ts `LatencySplit`, and the native steps.
 *
 *   yarn tsx tools/device/pipeline.ts <out-dir of pipeline.sh>
 *
 * The first WARMUP_S seconds of each segment are left out (detector
 * creation, GPU fallback, camera start). Emulator numbers: they say how the
 * pipeline behaves, not how fast a phone is.
 */
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PerfSample } from '../../example/src/diagnostics/perf';

export const WARMUP_S = 5;

export type Segment = {
  file: string;
  detector: string;
  pipeline?: { worker: boolean; fakeBusyMs: number };
  /**
   * R32: worklet runtimes the app had created when the segment ended
   * (example/src/camera-demo/runtimeKeeper.ts); absent in older builds.
   */
  runtimes?: number;
  samples: PerfSample[];
};

export type SegmentRow = {
  label: string;
  seconds: number;
  cameraFps: number;
  gapMean: number | null;
  gapOver50: number | null;
  fOp: number;
  refused: number;
  replaced: number;
  delegate: string | null;
  split: Record<string, { p50: number; p95: number; n: number } | null>;
  steps: Record<string, { p50: number; p95: number; n: number } | null>;
};

export const SPLIT_KEYS = ['arrive', 'wait', 'call', 'toJs', 'core'] as const;
export const STEP_KEYS = ['convert', 'queue', 'infer'] as const;

export function quantile(xs: readonly number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i]!;
}

const stat = (xs: number[]) =>
  xs.length === 0
    ? null
    : { p50: quantile(xs, 0.5), p95: quantile(xs, 0.95), n: xs.length };

export function segmentLabel(s: Segment): string {
  const p = s.pipeline;
  if (!p) return `${s.detector}, mặc định`;
  return `${p.worker ? 'worker' : 'hold'}, bận giả ${p.fakeBusyMs} ms`;
}

export function segmentRow(s: Segment): SegmentRow {
  const samples = s.samples.slice(WARMUP_S);
  const ms = samples.reduce((a, x) => a + x.ms, 0);
  const sum = (f: (x: PerfSample) => number) =>
    samples.reduce((a, x) => a + f(x), 0);
  const gapN = sum((x) => x.gaps?.n ?? 0);
  const collect = (f: (x: PerfSample) => number[] | undefined) =>
    samples.flatMap((x) => f(x) ?? []);
  const split: SegmentRow['split'] = {};
  for (const k of SPLIT_KEYS) split[k] = stat(collect((x) => x.split?.[k]));
  split.sensorLag = stat(collect((x) => x.sensorLag));
  const steps: SegmentRow['steps'] = {};
  for (const k of STEP_KEYS) steps[k] = stat(collect((x) => x.steps?.[k]));
  const delegate =
    [...samples].reverse().find((x) => typeof x.delegate === 'string')
      ?.delegate ?? null;
  return {
    label: segmentLabel(s),
    seconds: Math.round(ms / 1000),
    cameraFps: ms > 0 ? (sum((x) => x.frames) * 1000) / ms : 0,
    gapMean:
      gapN > 0
        ? sum((x) => (x.gaps?.mean ?? 0) * (x.gaps?.n ?? 0)) / gapN
        : null,
    gapOver50: gapN > 0 ? sum((x) => x.gaps?.over50 ?? 0) / gapN : null,
    fOp: ms > 0 ? (sum((x) => x.detections) * 1000) / ms : 0,
    refused: sum((x) => x.dropped),
    replaced: sum((x) => x.counts?.replaced ?? 0),
    delegate,
    split,
    steps,
  };
}

export function readSegments(dir: string): Segment[] {
  const files = readdirSync(dir)
    .filter((f) => /^camera-\d+-.+\.json$/.test(f))
    .sort(
      (a, b) =>
        Number(a.split('-')[1]) - Number(b.split('-')[1]) || a.localeCompare(b)
    );
  return files.map((file) => {
    const raw = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as {
      detector: string;
      pipeline?: Segment['pipeline'];
      runtimes?: unknown;
      samples?: PerfSample[];
    };
    return {
      file,
      detector: raw.detector,
      ...(raw.pipeline ? { pipeline: raw.pipeline } : {}),
      ...(typeof raw.runtimes === 'number' ? { runtimes: raw.runtimes } : {}),
      samples: raw.samples ?? [],
    };
  });
}

const f1 = (x: number | null) =>
  x === null || !Number.isFinite(x) ? '—' : x.toFixed(1);
const cell = (s: { p50: number; p95: number } | null) =>
  s ? `${f1(s.p50)} / ${f1(s.p95)}` : '—';

export function pipelineMarkdown(rows: SegmentRow[], commit = ''): string {
  const out = [
    `# camera-pipeline — đường ống camera Android trên emulator${commit ? ` (${commit.slice(0, 7)})` : ''}`,
    '',
    `Bỏ ${WARMUP_S} giây đầu mỗi đoạn. Số emulator, không suy ra máy thật.`,
    '',
    '| đoạn | s | khung tới frame processor / s | khoảng cách timestamp cảm biến TB (ms) | tỉ lệ khoảng > 50 ms | f_op (kết quả / s) | khung bị từ chối (runner bận) | khung bị thay trong ô chờ | delegate |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.label} | ${r.seconds} | ${f1(r.cameraFps)} | ${f1(r.gapMean)} | ${r.gapOver50 === null ? '—' : (100 * r.gapOver50).toFixed(0) + '%'} | ${f1(r.fOp)} | ${r.refused} | ${r.replaced} | ${r.delegate ?? '—'} |`
    ),
    '',
    'Tách độ trễ (ms, trung vị / p95): cảm biến → frame processor (`arrive`), chờ runner (`wait`), lời gọi native (`call`: hold = cả lần nhận dạng, worker = chuyển đổi + giao), trả về → JS đọc (`toJs`), JS → sự kiện engine (`core`), tổng cảm biến → sự kiện (`sensorLag`); bước native: chuyển đổi (`convert`), chờ trong ô (`queue`), suy luận (`infer`).',
    '',
    `| đoạn | ${SPLIT_KEYS.join(' | ')} | sensorLag | ${STEP_KEYS.join(' | ')} |`,
    `|---|${SPLIT_KEYS.map(() => '---').join('|')}|---|${STEP_KEYS.map(() => '---').join('|')}|`,
    ...rows.map(
      (r) =>
        `| ${r.label} | ${SPLIT_KEYS.map((k) => cell(r.split[k] ?? null)).join(' | ')} | ${cell(r.split.sensorLag ?? null)} | ${STEP_KEYS.map((k) => cell(r.steps[k] ?? null)).join(' | ')} |`
    ),
    '',
  ];
  return out.join('\n');
}

/**
 * R32: worklet runtimes the camera creates in one process: one frame output
 * (one set of options) and one async runner, kept for the whole process.
 * Exactly this many, so a build that went back to per-mount runtimes (and
 * so reports none from the keeper) cannot pass either.
 */
export const CAMERA_RUNTIMES = 2;

/**
 * Problems that make the job red: a segment without samples or results, and
 * (R32) a camera that created worklet runtimes again after the first
 * segment: each new runtime can land at a dead one's address, the SIGSEGV of
 * run 53187505949 (react-native-reanimated#10910).
 */
export function pipelineProblems(
  segments: Segment[],
  expected: number
): string[] {
  const out: string[] = [];
  if (segments.length < expected) {
    out.push(`${segments.length}/${expected} đoạn có file kết quả`);
  }
  const first = segments[0]?.runtimes;
  for (const s of segments) {
    const r = segmentRow(s);
    if (s.samples.length <= WARMUP_S)
      out.push(`${s.file}: không đủ mẫu GFE_PERF`);
    else if (r.fOp === 0)
      out.push(`${s.file}: không có kết quả nhận dạng nào tới JS`);
    if (s.runtimes === undefined)
      out.push(`${s.file}: không ghi số runtime worklet đã tạo`);
    else if (s.runtimes !== CAMERA_RUNTIMES)
      out.push(
        `${s.file}: đã tạo ${s.runtimes} runtime worklet, phải đúng ${CAMERA_RUNTIMES}`
      );
    else if (first !== undefined && s.runtimes !== first)
      out.push(
        `${s.file}: số runtime worklet đổi giữa các đoạn (${first} → ${s.runtimes})`
      );
  }
  return out;
}

function main() {
  const [dir, commit = ''] = process.argv.slice(2);
  if (!dir) {
    console.error('usage: pipeline.ts <out-dir> [commit]');
    process.exit(2);
  }
  const loop = JSON.parse(
    readFileSync(path.join(dir, 'loop.json'), 'utf8')
  ) as {
    camera: unknown[];
  };
  const segments = readSegments(dir);
  const problems = pipelineProblems(segments, loop.camera.length);
  let md = pipelineMarkdown(segments.map(segmentRow), commit);
  if (problems.length > 0) {
    md += `\n**KHÔNG ĐẠT:**\n\n${problems.map((p) => `- ${p}`).join('\n')}\n`;
    process.exitCode = 1;
  }
  process.stdout.write(md);
}

if (require.main === module) main();
