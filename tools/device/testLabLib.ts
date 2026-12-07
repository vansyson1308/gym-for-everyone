/**
 * Firebase Test Lab on real phones (MT-5, MT-7, ADR-0006 round 2 C3; R08).
 * Pure functions, tested on Node:
 * - the stages of a run (`screen`, `final`) from replay-clips.json `testLab`;
 * - the results bucket from gcloud's log (it prints a console link only);
 * - the camera and replay figures per phone and the C3 verdict.
 *
 * One Test Lab run = one device execution per phone with both game loop
 * scenarios (camera, then replay), so the free Spark quota (5 per day)
 * counts one per phone.
 */
import { fmt, percentile, table } from './reportLib';
import type { PlannedClip } from './replayLib';

/** One camera segment of scenario 1 (example/src/deviceLab/loopPlan.ts). */
export type CameraSegmentPlan = { detector: string; seconds: number };

export type TestLabStage = {
  /** Why this stage exists and how its candidates were chosen. */
  '//'?: string;
  'camera': CameraSegmentPlan[];
  'replay': { detectors: string[]; clips?: string[] };
};

export type TestLabConfig = {
  '//'?: string;
  /** Default gcloud --device specs, space-separated. */
  'devices': string;
  /** Replay subset: clip ids and the exercises they are scored as. */
  'clips': string[];
  'exercises': string[];
  'stages': Record<string, TestLabStage>;
};

/** Test Lab's hard limit for a physical-device execution (gcloud docs). */
export const TEST_LAB_MAX_MINUTES = 45;

export function stageOf(cfg: TestLabConfig, name: string): TestLabStage {
  const s = cfg.stages[name];
  if (!s) {
    throw new Error(
      `unknown Test Lab stage "${name}" (have: ${Object.keys(cfg.stages).join(', ')})`
    );
  }
  return s;
}

/**
 * The stage's replay runs: its clips (default: all subset clips), each on
 * every detector of the stage, from a plan that holds every detector.
 */
export function stagePlan(
  subset: PlannedClip[],
  cfg: TestLabConfig,
  stage: TestLabStage
): PlannedClip[] {
  const clips = new Set(stage.replay.clips ?? cfg.clips);
  const dets = new Set(stage.replay.detectors);
  const out = subset.filter(
    (p) => clips.has(p.clipId) && dets.has(p.detector ?? 'mlkit')
  );
  const missing = [...dets].filter(
    (d) => !out.some((p) => (p.detector ?? 'mlkit') === d)
  );
  if (missing.length > 0) {
    throw new Error(`no replay run for detector(s): ${missing.join(', ')}`);
  }
  return out;
}

/** loop.json for the app (camera segments of scenario 1). */
export function loopJson(stage: TestLabStage): string {
  return JSON.stringify({ camera: stage.camera });
}

/**
 * Worst-case minutes of one execution: camera segments (+20 s each to open
 * the camera) and every replayed frame at `fps[detector]` frames per second
 * (30 fps video), + 3 minutes to install and start.
 */
export function estimateMinutes(
  plan: PlannedClip[],
  stage: TestLabStage,
  fps: (detector: string) => number
): number {
  const camera = stage.camera.reduce((a, c) => a + c.seconds + 20, 0);
  const replay = plan.reduce(
    (a, p) => a + (p.durationS * 30) / fps(p.detector ?? 'mlkit'),
    0
  );
  return (camera + replay) / 60 + 3;
}

/**
 * The results bucket from `gcloud firebase test android run` output. gcloud
 * prints `Raw results will be stored in your GCS bucket at
 * [https://console.developers.google.com/storage/browser/<bucket>/<dir>/]`
 * and no gs:// URL (QC-R07); a gs:// URL is accepted too.
 */
export function resultsBucket(log: string): string | null {
  const gs = log.match(/gs:\/\/([a-z0-9][a-z0-9._-]{1,220})\//);
  if (gs) return gs[1]!;
  const web = log.match(/storage\/browser\/([a-z0-9][a-z0-9._-]{1,220})\//);
  return web ? web[1]! : null;
}

// ---- Report -------------------------------------------------------------

/** Subset of a GFE_PERF sample (example/src/diagnostics/perf.ts). */
export type CameraSample = {
  ms?: number;
  frames?: number;
  detections?: number;
  infer?: number[];
  jsLag?: number[];
  /** Sensor timestamp → events (ms, R09). */
  sensorLag?: number[];
  stalls?: number;
  maxGap?: number;
  delegate?: string | null;
  fallback?: string | null;
  steps?: Record<string, number[]>;
};

/** A camera-<n>-<detector>.json file written by the app's camera loop. */
export type CameraSegmentFile = {
  detector: string;
  seconds: number;
  reps: number | null;
  samples: CameraSample[];
};

export type StepSummary = Record<
  string,
  { p50: number | null; p95: number | null; n: number }
>;

export type CameraFigures = {
  detector: string;
  seconds: number;
  samples: number;
  /** Median over 1-s samples of detections per second. */
  detectFps: number | null;
  inferP50: number | null;
  inferP95: number | null;
  jsP95: number | null;
  /** Sensor timestamp → events p95 (R09; MT-7 C3 ≤ 250 ms). */
  sensorP95: number | null;
  stalls700: number;
  maxGapMs: number | null;
  delegate: string | null;
  fallback: string | null;
  steps: StepSummary;
};

const isNum = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x);

export function summarizeSteps(steps: Record<string, number[]>): StepSummary {
  const out: StepSummary = {};
  for (const [k, v] of Object.entries(steps)) {
    const r = (x: number | null) =>
      x === null ? null : Math.round(x * 10) / 10;
    out[k] = {
      p50: r(percentile(v, 50)),
      p95: r(percentile(v, 95)),
      n: v.length,
    };
  }
  return out;
}

export function cameraFigures(seg: CameraSegmentFile): CameraFigures {
  const s = seg.samples ?? [];
  // The first sample opens the camera and the detector: not steady state,
  // but its stalls still count (a stall is a stall).
  const rates = s
    .slice(1)
    .filter((x) => isNum(x.detections))
    .map(
      (x) => (x.detections! * 1000) / (isNum(x.ms) && x.ms > 0 ? x.ms : 1000)
    );
  const infer = s.flatMap((x) => (x.infer ?? []).filter(isNum));
  const js = s.flatMap((x) => (x.jsLag ?? []).filter(isNum));
  const sensor = s.flatMap((x) => (x.sensorLag ?? []).filter(isNum));
  const steps: Record<string, number[]> = {};
  for (const x of s) {
    for (const [k, v] of Object.entries(x.steps ?? {})) {
      (steps[k] ??= []).push(...v.filter(isNum));
    }
  }
  const last = <T>(f: (x: CameraSample) => T | null | undefined): T | null => {
    for (let i = s.length - 1; i >= 0; i--) {
      const v = f(s[i]!);
      if (v !== null && v !== undefined) return v;
    }
    return null;
  };
  const gaps = s.map((x) => x.maxGap).filter(isNum);
  return {
    detector: seg.detector,
    seconds: seg.seconds,
    samples: s.length,
    detectFps: percentile(rates, 50),
    inferP50: percentile(infer, 50),
    inferP95: percentile(infer, 95),
    jsP95: percentile(js, 95),
    sensorP95: percentile(sensor, 95),
    stalls700: s.reduce((a, x) => a + (isNum(x.stalls) ? x.stalls : 0), 0),
    maxGapMs: gaps.length ? Math.max(...gaps) : null,
    delegate: last((x) => x.delegate),
    fallback: last((x) => x.fallback),
    steps: summarizeSteps(steps),
  };
}

/** Subset of the app's replay-<id>.json used here (R08 fields optional). */
export type ReplayPerf = {
  id: string;
  detectorId?: string;
  frames: number;
  perf: {
    wallMs?: number;
    detectFps: number;
    inferP50: number | null;
    inferP95: number | null;
    stalls700?: number;
    maxFrameMs?: number;
    delegate?: string | null;
    fallback?: string | null;
    steps?: StepSummary;
  };
};

/** ADR-0006 round 2 C3 thresholds (= MT-7). */
export const C3 = { minFps: 15, maxP95: 80, maxStalls: 0 } as const;

export type C3Part = { pass: boolean; why: string[] };

export function cameraC3(f: CameraFigures, minSeconds = 300): C3Part {
  const why: string[] = [];
  if (f.detectFps === null || f.detectFps < C3.minFps)
    why.push(`fps ${fmt(f.detectFps, 1)} < 15`);
  if (f.inferP95 === null || f.inferP95 > C3.maxP95)
    why.push(`p95 ${fmt(f.inferP95)} > 80 ms`);
  if (f.stalls700 > C3.maxStalls) why.push(`${f.stalls700} khung đứng`);
  if (f.fallback) why.push('GPU rơi về CPU');
  if (f.seconds < minSeconds)
    why.push(`chỉ ${f.seconds} s camera (cần ${minSeconds} s để ĐẠT)`);
  return { pass: why.length === 0, why };
}

/** Replay part: every clip of the candidate must pass (conservative). */
export function replayC3(reports: ReplayPerf[], expectedClips: number): C3Part {
  const why: string[] = [];
  if (reports.length < expectedClips)
    why.push(`${reports.length}/${expectedClips} clip`);
  for (const r of reports) {
    const p = r.perf;
    if (p.detectFps < C3.minFps)
      why.push(`${r.id}: ${fmt(p.detectFps, 1)} khung/s`);
    if (p.inferP95 === null || p.inferP95 > C3.maxP95)
      why.push(`${r.id}: p95 ${fmt(p.inferP95)} ms`);
    if ((p.stalls700 ?? 0) > C3.maxStalls)
      why.push(`${r.id}: ${p.stalls700} khung đứng`);
    if (p.fallback) why.push(`${r.id}: GPU rơi về CPU`);
  }
  return { pass: why.length === 0, why };
}

/**
 * Clear fail on a short (screening) measurement: misses a threshold by more
 * than 20 % (fps < 12 or p95 > 96 ms) or stalls. A candidate that only
 * misses narrowly goes to the final stage (ADR-0006 round 2).
 */
export function clearFail(
  fps: number | null,
  p95: number | null,
  stalls: number
): boolean {
  return (
    fps === null ||
    p95 === null ||
    fps < C3.minFps * 0.8 ||
    p95 > C3.maxP95 * 1.2 ||
    stalls > 0
  );
}

const STEP_ORDER = [
  'create',
  'copy',
  'yuv',
  'rotate',
  'bitmap',
  'mpimage',
  'infer',
  'post',
];

function stepCells(steps: StepSummary | undefined): string[] {
  return STEP_ORDER.slice(1).map((k) => {
    const s = steps?.[k];
    return s ? `${fmt(s.p50, 1)} / ${fmt(s.p95, 1)}` : '–';
  });
}

/** Markdown for one phone: camera table, replay perf table, step tables, C3. */
export function deviceMarkdown(
  device: string,
  camera: CameraSegmentFile[],
  replay: ReplayPerf[],
  expectedClipsPerDetector: Map<string, number>
): string {
  const lines: string[] = [`## ${device}`, ''];
  const cam = camera.map(cameraFigures);
  if (cam.length > 0) {
    lines.push(
      '### Camera (kịch bản 1, squat, `GFE_PERF`)',
      '',
      table(
        [
          'Bộ nhận dạng',
          'Giây',
          'Delegate',
          'Phát hiện/s (p50)',
          'Suy luận p50 / p95 (ms)',
          'JS p95 (ms)',
          'Cảm biến → sự kiện p95 (ms)',
          'Khung đứng > 700 ms',
          'Khoảng trống lớn nhất (ms)',
        ],
        cam.map((f) => [
          f.detector,
          f.seconds,
          f.delegate ??
            (f.detector.startsWith('mp-') ? '?' : 'ML Kit') +
              (f.fallback ? ' (rơi về CPU)' : ''),
          fmt(f.detectFps, 1),
          `${fmt(f.inferP50)} / ${fmt(f.inferP95)}`,
          fmt(f.jsP95),
          fmt(f.sensorP95),
          f.stalls700,
          fmt(f.maxGapMs),
        ])
      ),
      '',
      'Tách thời gian từng bước, camera (p50 / p95 ms; `infer` = gửi khung tới khi có kết quả):',
      '',
      table(
        ['Bộ nhận dạng', ...STEP_ORDER.slice(1)],
        cam.map((f) => [f.detector, ...stepCells(f.steps)])
      ),
      ''
    );
  }
  const byDet = new Map<string, ReplayPerf[]>();
  for (const r of replay) {
    const d = r.detectorId ?? 'mlkit';
    byDet.set(d, [...(byDet.get(d) ?? []), r]);
  }
  if (replay.length > 0) {
    lines.push(
      '### Phát lại (kịch bản 2)',
      '',
      table(
        [
          'Bộ nhận dạng · clip',
          'Delegate',
          'Khung',
          'Khung/s',
          'Suy luận p50 / p95 (ms)',
          'Khung đứng > 700 ms',
          ...STEP_ORDER.slice(1),
        ],
        replay.map((r) => [
          `${r.detectorId ?? 'mlkit'} · ${r.id}`,
          (r.perf.delegate ??
            (r.detectorId?.startsWith('mp-') ? '?' : 'ML Kit')) +
            (r.perf.fallback ? ' (rơi về CPU)' : ''),
          r.frames,
          fmt(r.perf.detectFps, 1),
          `${fmt(r.perf.inferP50)} / ${fmt(r.perf.inferP95)}`,
          r.perf.stalls700 ?? '–',
          ...stepCells(r.perf.steps),
        ])
      ),
      ''
    );
  }
  const dets = [...new Set([...cam.map((c) => c.detector), ...byDet.keys()])];
  lines.push(
    '### C3 (ADR-0006 vòng 2: ≥ 15 khung/s, p95 ≤ 80 ms, 0 khung đứng; camera 5 phút + phát lại)',
    '',
    table(
      ['Bộ nhận dạng', 'Camera', 'Phát lại', 'C3 trên máy này'],
      dets.map((d) => {
        const c = cam.find((x) => x.detector === d);
        const rp = byDet.get(d) ?? [];
        const cv = c ? cameraC3(c) : { pass: false, why: ['không đo'] };
        const rv = rp.length
          ? replayC3(rp, expectedClipsPerDetector.get(d) ?? rp.length)
          : { pass: false, why: ['không đo'] };
        const clear =
          (c && clearFail(c.detectFps, c.inferP95, c.stalls700)) ||
          rp.some((r) =>
            clearFail(r.perf.detectFps, r.perf.inferP95, r.perf.stalls700 ?? 0)
          );
        const verdict =
          cv.pass && rv.pass
            ? 'ĐẠT'
            : clear
              ? 'TRƯỢT (rõ)'
              : 'chưa đủ (đo lại ở giai đoạn chốt)';
        return [
          d,
          cv.pass ? 'đạt' : cv.why.join('; '),
          rv.pass ? 'đạt' : rv.why.join('; '),
          verdict,
        ];
      })
    ),
    ''
  );
  return lines.join('\n') + '\n';
}

// ---- GPU vs CPU landmarks (ADR-0006 round 2, C1 of a GPU candidate) -----

/** Minimal frame of a landmark export / fixture (t in ms). */
export type DriftFrame = {
  t: number;
  lm: { x: number; y: number; v: number }[];
};

/** Shoulders, elbows, wrists, hips, knees, ankles (BlazePose indices). */
export const DRIFT_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/** Thresholds fixed before measuring (ADR-0006 round 2). */
export const DRIFT_MAX = { median: 0.01, p95: 0.03 } as const;

export type Drift = {
  /** Frames matched by timestamp (within half a frame at 30 fps). */
  matched: number;
  /** Frames where one side saw a person and the other did not. */
  presenceMismatch: number;
  /** Per-frame mean distance of the joints both sides see (v ≥ 0.5). */
  median: number | null;
  p95: number | null;
  pass: boolean;
};

/**
 * How far the landmarks of a candidate (GPU on a phone) are from a
 * reference (its CPU twin), in normalized image units. Frames are matched
 * by timestamp; a frame is "seen" when at least half the joints have
 * v ≥ 0.5. Pass: median ≤ 0.01, p95 ≤ 0.03 and presence mismatches ≤ 2 %
 * of matched frames.
 */
export function landmarkDrift(cand: DriftFrame[], ref: DriftFrame[]): Drift {
  const seen = (f: DriftFrame, j: number) => (f.lm[j]?.v ?? 0) >= 0.5;
  const present = (f: DriftFrame) =>
    DRIFT_JOINTS.filter((j) => seen(f, j)).length >= DRIFT_JOINTS.length / 2;
  const sorted = [...ref].sort((a, b) => a.t - b.t);
  const dists: number[] = [];
  let matched = 0;
  let presenceMismatch = 0;
  let k = 0;
  for (const f of [...cand].sort((a, b) => a.t - b.t)) {
    while (
      k + 1 < sorted.length &&
      Math.abs(sorted[k + 1]!.t - f.t) <= Math.abs(sorted[k]!.t - f.t)
    )
      k++;
    const r = sorted[k];
    if (!r || Math.abs(r.t - f.t) > 17) continue;
    matched++;
    const pc = present(f);
    const pr = present(r);
    if (pc !== pr) {
      presenceMismatch++;
      continue;
    }
    if (!pc) continue;
    const ds = DRIFT_JOINTS.filter((j) => seen(f, j) && seen(r, j)).map((j) =>
      Math.hypot(f.lm[j]!.x - r.lm[j]!.x, f.lm[j]!.y - r.lm[j]!.y)
    );
    if (ds.length > 0) dists.push(ds.reduce((a, b) => a + b, 0) / ds.length);
  }
  const median = percentile(dists, 50);
  const p95 = percentile(dists, 95);
  const pass =
    matched > 0 &&
    median !== null &&
    p95 !== null &&
    median <= DRIFT_MAX.median &&
    p95 <= DRIFT_MAX.p95 &&
    presenceMismatch <= 0.02 * matched;
  return { matched, presenceMismatch, median, p95, pass };
}

export type DriftRow = {
  clipId: string;
  detector: string;
  /** CPU candidate of the same model (`mp-full` for `mp-full-gpu`). */
  twin: string;
  /** null: no landmarks from the phone or no reference fixture. */
  drift: Drift | null;
};

export function driftMarkdown(rows: DriftRow[]): string {
  const body = table(
    [
      'Clip',
      'Bộ nhận dạng',
      'So với',
      'Khung khớp',
      'Lệch có/không người',
      'Lệch trung vị',
      'Lệch p95',
      'Đạt',
    ],
    rows.map((r) =>
      r.drift
        ? [
            r.clipId,
            r.detector,
            `${r.twin} (emulator)`,
            r.drift.matched,
            r.drift.presenceMismatch,
            fmt(r.drift.median, 4),
            fmt(r.drift.p95, 4),
            r.drift.pass ? 'có' : 'không',
          ]
        : [r.clipId, r.detector, r.twin, '–', '–', '–', '–', 'thiếu dữ liệu']
    )
  );
  return [
    '',
    `### Landmark GPU so với CPU (ngưỡng: trung vị ≤ ${DRIFT_MAX.median}, p95 ≤ ${DRIFT_MAX.p95}, lệch có/không người ≤ 2 %)`,
    '',
    body,
    '',
  ].join('\n');
}
