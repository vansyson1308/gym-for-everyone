/**
 * device-replay helpers (MT-3, docs/adr/0005-device-lab.md): plan the clips,
 * and score what the app counted on the phone (ML Kit landmarks) exactly
 * like `yarn eval:fixtures` scores the engine on the MediaPipe landmarks of
 * the fixtures.
 *
 * R06: every dev clip with a downloadable video is replayed (QC-R05: ML Kit
 * is the app's main measure), cut on the runner to the scored part, in
 * shards, three runs per clip (ML Kit is not deterministic run to run).
 */
import { createHash } from 'node:crypto';
import type { ExerciseDef } from '@gfe/core';
import {
  accuracyGate,
  faultGate,
  isOnSetup,
  scoreClip,
  type AccuracyGate,
  type Clip,
  type ClipResult,
  type Evaluation,
  type FaultGate,
  type Prediction,
} from '../fixtures/evalLib';
import { fmt, table } from './reportLib';

/** One app replay: a clip scored as one exercise. */
export type PlannedClip = {
  /** Run id, also the report name `replay-<id>.json`. */
  id: string;
  clipId: string;
  exercise: string;
  view: string | null;
  url: string;
  /** sha256 of the downloaded source video. */
  sha256: string;
  /** Part of the source to replay, in seconds (null: the whole file). */
  cut: { startS: number; endS: number } | null;
  /** Add to app video times to get fixture (label) times. */
  offsetMs: number;
  durationS: number;
  /** Clip file name on the device and in the cache. */
  file: string;
  shard: number;
};

/** What the planner needs from a fixture: its id, window and length. */
export type ClipInfo = {
  id: string;
  window?: { fromMs: number; toMs: number };
  /** Length of the scored part (after the window), ms. */
  durationMs: number;
  /** Exercises it is scored as (one app run each). */
  exercises: string[];
};

/** Licences allowed for CI replay (CLAUDE.md rule 3: CC0, CC BY, PD). */
export function licenceAllowed(licence: string | undefined): boolean {
  if (!licence) return false;
  if (/SA|NC|ND/.test(licence)) return false;
  return (
    /^CC BY \d\.\d$/.test(licence) ||
    licence === 'CC0 1.0' ||
    licence.startsWith('Public domain')
  );
}

type ManifestEntry = {
  url: string;
  sha256: string;
  licence: string | undefined;
  view: string | null;
  trim: [number, number] | null;
};

/** Reads the entries of tools/fixtures/manifest.yaml (subset of fields). */
export function readManifest(yaml: string): Map<string, ManifestEntry> {
  const out = new Map<string, ManifestEntry>();
  for (const block of yaml.split(/\n {2}- id: /).slice(1)) {
    const id = block.split('\n')[0]!.trim();
    const field = (name: string) =>
      block.match(new RegExp(`\\n {4}${name}: *([^\\n#]+)`))?.[1]?.trim();
    const trim = field('trim');
    const m = trim?.match(/^\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]$/);
    out.set(id, {
      url: field('url') ?? '',
      sha256: field('sha256') ?? '',
      licence: field('license'),
      view: field('view') ?? null,
      trim: m ? [Number(m[1]), Number(m[2])] : null,
    });
  }
  return out;
}

/**
 * Plans one run per (clip, exercise), with the cut that makes the app see
 * exactly the scored frames: fixture time 0 is the manifest trim start, and
 * the label window is applied on top of it.
 */
export function planClips(
  manifestYaml: string,
  clips: ClipInfo[],
  shards = 1
): PlannedClip[] {
  const manifest = readManifest(manifestYaml);
  const plan: PlannedClip[] = [];
  for (const c of clips) {
    const m = manifest.get(c.id);
    if (!m) throw new Error(`${c.id}: not in the fixture manifest`);
    if (!m.url || !m.sha256) {
      throw new Error(`${c.id}: manifest entry needs url and sha256`);
    }
    if (!licenceAllowed(m.licence)) {
      throw new Error(
        `${c.id}: license "${m.licence}" is not allowed for CI replay`
      );
    }
    const t0 = m.trim?.[0] ?? 0;
    const round = (x: number) => Math.round(x * 1000) / 1000;
    const cut = c.window
      ? {
          startS: round(t0 + c.window.fromMs / 1000),
          endS: round(t0 + c.window.toMs / 1000),
        }
      : m.trim
        ? { startS: m.trim[0], endS: m.trim[1] }
        : null;
    for (const exercise of c.exercises) {
      plan.push({
        id: c.exercises.length > 1 ? `${c.id}__${exercise}` : c.id,
        clipId: c.id,
        exercise,
        view: m.view,
        url: m.url,
        sha256: m.sha256,
        cut,
        offsetMs: c.window?.fromMs ?? 0,
        durationS: round(c.durationMs / 1000),
        file: `${c.id}.mp4`,
        shard: 0,
      });
    }
  }
  return assignShards(plan, shards);
}

/**
 * Longest runs first, each to the shard with the least work so far
 * (deterministic: ties broken by id and shard number).
 */
export function assignShards(
  plan: PlannedClip[],
  shards: number
): PlannedClip[] {
  const load = Array.from({ length: Math.max(1, shards) }, () => 0);
  const order = [...plan].sort(
    (a, b) => b.durationS - a.durationS || a.id.localeCompare(b.id)
  );
  const shardOf = new Map<string, number>();
  for (const p of order) {
    const k = load.indexOf(Math.min(...load));
    shardOf.set(p.id, k);
    load[k]! += p.durationS;
  }
  return plan.map((p) => ({ ...p, shard: shardOf.get(p.id)! }));
}

/**
 * How prepare-clips.sh cuts and encodes (part of the cache key): scaled to fit
 * 640x640 like the camera's VGA analysis frames (ADR-0005), H.264 CRF 18, no
 * audio.
 */
export const CUT_SPEC = 'fit640-h264-crf18-noaudio-v1';

/** Cache key that changes whenever a source, a cut or the clip list changes. */
export function clipsCacheKey(plan: PlannedClip[]): string {
  const h = createHash('sha256');
  h.update(`${CUT_SPEC}\n`);
  const seen = new Set<string>();
  for (const p of plan) {
    if (seen.has(p.file)) continue;
    seen.add(p.file);
    h.update(
      `${p.file}:${p.sha256}:${p.cut ? `${p.cut.startS}-${p.cut.endS}` : 'all'}\n`
    );
  }
  return `replay-clips-${h.digest('hex').slice(0, 16)}`;
}

/** What the app writes as replay-<id>.json (subset used here). */
export type AppReplayReport = {
  id: string;
  exercise: string;
  frames: number;
  framesWithPose: number;
  reps: { total: number; valid: number; partial: number };
  repTimesMs?: number[];
  repCountMs?: number[];
  faultEvents?: { tMs: number; ruleId: string; announce: boolean }[];
  heldMs?: number;
  perf: {
    detectFps: number;
    inferP50: number | null;
    inferP95: number | null;
    decodeP50: number | null;
    jsP95: number | null;
  };
};

/** The app's report as a prediction in fixture time. */
export function predictionOf(r: AppReplayReport, offsetMs: number): Prediction {
  const ends = r.repCountMs ?? r.repTimesMs ?? [];
  return {
    repEnds: ends.map((t) => t + offsetMs),
    faults: (r.faultEvents ?? []).map((e) => ({
      t: e.tMs + offsetMs,
      ruleId: e.ruleId,
    })),
    reps: r.reps.total,
    validReps: r.reps.valid,
    heldMs: r.heldMs ?? 0,
  };
}

export type ReplayRow = {
  plan: PlannedClip;
  onSetup: boolean | null;
  label: number | null;
  mediapipe: ClipResult | null;
  /** One per run that produced a report, in run order. */
  runs: Array<{ report: AppReplayReport; result: ClipResult | null }>;
  /** Index into `runs` of the median run (by reps, then held time). */
  median: number | null;
};

const median = <T>(xs: T[], key: (x: T) => number): number | null => {
  if (xs.length === 0) return null;
  const order = xs
    .map((x, i) => [key(x), i] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return order[Math.floor((order.length - 1) / 2)]![1];
};

export function compareReplay(
  plan: PlannedClip[],
  reports: Map<string, AppReplayReport[]>,
  clips: Map<string, Clip>,
  defs: Map<string, ExerciseDef>,
  mediapipe: (
    clip: Clip,
    ev: Evaluation,
    def: ExerciseDef,
    view: string | null
  ) => ClipResult
): ReplayRow[] {
  return plan.map((p) => {
    const clip = clips.get(p.clipId);
    const ev = clip?.labels.evaluate.find((e) => e.exercise === p.exercise);
    const def = defs.get(p.exercise);
    const runs = (reports.get(p.id) ?? []).map((report) => ({
      report,
      result:
        clip && ev && def
          ? scoreClip(clip, ev, def, p.view, predictionOf(report, p.offsetMs))
          : null,
    }));
    return {
      plan: p,
      onSetup: def ? isOnSetup(def, p.view) : null,
      label:
        !ev || !def
          ? null
          : def.mode === 'rep'
            ? (ev.reps ?? 0)
            : (ev.holdMs ?? 0),
      mediapipe: clip && ev && def ? mediapipe(clip, ev, def, p.view) : null,
      runs,
      median: median(
        runs,
        (r) => r.report.reps.total * 1e7 + (r.report.heldMs ?? 0)
      ),
    };
  });
}

export type GateSet = { accuracy: AccuracyGate; faults: FaultGate };

const gatesOf = (results: ClipResult[]): GateSet => ({
  accuracy: accuracyGate(results),
  faults: faultGate(results),
});

/** M1-6/M1-7 on the on-setup clips: MediaPipe, ML Kit median run, each run. */
export function replayGates(rows: ReplayRow[], runs: number) {
  const on = rows.filter((r) => r.onSetup);
  const pick = (f: (r: ReplayRow) => ClipResult | null) =>
    on.map(f).filter((x): x is ClipResult => x !== null);
  return {
    mediapipe: gatesOf(pick((r) => r.mediapipe)),
    median: gatesOf(
      pick((r) => (r.median === null ? null : r.runs[r.median]!.result))
    ),
    perRun: Array.from({ length: runs }, (_, k) =>
      gatesOf(pick((r) => r.runs[k]?.result ?? null))
    ),
  };
}

const signed = (x: number | null) =>
  x === null ? '–' : x > 0 ? `+${x}` : String(x);
const pct = (x: number | null) =>
  x === null ? '—' : `${Math.round(100 * x)}%`;
const range = (xs: Array<number | null>, f: (x: number) => string) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length === 0 ? '–' : `${f(Math.min(...v))}–${f(Math.max(...v))}`;
};

/** Pipeline gate: every planned run reported, with a person in some frame. */
export function pipelineProblems(rows: ReplayRow[], runs: number): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (r.runs.length < runs)
      out.push(`${r.plan.id}: ${r.runs.length}/${runs} lần chạy có báo cáo`);
    else if (
      r.runs.some((x) => x.report.frames === 0 || x.report.framesWithPose === 0)
    ) {
      out.push(`${r.plan.id}: có lần chạy không thấy người ở khung nào`);
    }
  }
  return out;
}

function gateRows(g: ReturnType<typeof replayGates>): string[][] {
  const acc = (s: GateSet) => s.accuracy;
  const exact = (s: GateSet) =>
    acc(s).repClips ? acc(s).exactClips / acc(s).repClips : 0;
  const err = (s: GateSet) =>
    acc(s).labelReps ? acc(s).absCountError / acc(s).labelReps : 0;
  const row = (name: string, s: GateSet, runs: GateSet[]) => [
    name,
    `${acc(s).exactClips}/${acc(s).repClips} = ${pct(exact(s))}` +
      (runs.length ? ` (${range(runs.map(exact), (x) => pct(x))})` : ''),
    `${acc(s).absCountError}/${acc(s).labelReps} = ${(100 * err(s)).toFixed(1)}%` +
      (runs.length
        ? ` (${range(runs.map(err), (x) => `${(100 * x).toFixed(1)}%`)})`
        : ''),
    `${acc(s).negativeFalseReps}/${acc(s).negativeRuns}` +
      (runs.length
        ? ` (${range(
            runs.map((x) => acc(x).negativeFalseReps),
            String
          )})`
        : ''),
    acc(s).maxAbsHoldErrorMs === null
      ? '—'
      : `${(acc(s).maxAbsHoldErrorMs! / 1000).toFixed(1)} s`,
    acc(s).pass ? 'ĐẠT' : 'CHƯA ĐẠT',
    `${s.faults.truePos}/${s.faults.truePos + s.faults.falsePos} = ${pct(s.faults.precision)}` +
      (runs.length
        ? ` (${range(
            runs.map((x) => x.faults.precision),
            (x) => pct(x)
          )})`
        : ''),
    `${s.faults.hits}/${s.faults.labels} = ${pct(s.faults.recall)}` +
      (runs.length
        ? ` (${range(
            runs.map((x) => x.faults.recall),
            (x) => pct(x)
          )})`
        : ''),
    s.faults.pass ? 'ĐẠT' : 'CHƯA ĐẠT',
  ];
  return [
    row('MediaPipe (eval fixture)', g.mediapipe, []),
    row('ML Kit (app, trung vị 3 lần; min–max)', g.median, g.perRun),
  ];
}

export function replayMarkdown(
  rows: ReplayRow[],
  runs: number,
  commit = ''
): string {
  const problems = pipelineProblems(rows, runs);
  const g = replayGates(rows, runs);
  const repCell = (x: ClipResult | null) =>
    x === null
      ? '–'
      : x.mode === 'hold'
        ? `${((x.predHoldMs ?? 0) / 1000).toFixed(1)} s`
        : String(x.predReps);
  const lines = [
    `# device-replay — đường ống ${problems.length === 0 ? 'ĐẠT' : 'KHÔNG ĐẠT'} (${rows.length} lượt × ${runs} lần chạy, lần nào cũng có báo cáo và thấy người)`,
    '',
    commit ? `- Commit: \`${commit}\`` : '',
    '- App: giải mã MP4 (đã cắt đúng đoạn chấm) trên emulator → ML Kit (cùng đường với camera) → DemoSession (cùng TS core).',
    '- Eval: cùng engine trên landmark MediaPipe của fixture (`yarn eval:fixtures --split dev`). Cả hai chấm bằng `scoreClip`.',
    '- Ngưỡng tính trên clip đúng setup của tập dev. ML Kit: mỗi clip lấy lần chạy trung vị (theo số rep); ngoặc là min–max khi tính riêng từng lần chạy.',
    '',
    '## M1-6 / M1-7 trên dev',
    '',
    table(
      [
        'Bộ nhận dạng',
        'Clip đếm đúng (≥ 90%)',
        'Tổng sai số (≤ 5%)',
        'Rep ảo trên clip âm (= 0)',
        'Sai số giữ lớn nhất (≤ 1,5 s)',
        'M1-6',
        'Precision lỗi (≥ 80%)',
        'Recall lỗi (≥ 70%)',
        'M1-7',
      ],
      gateRows(g)
    ),
    '',
    '## Từng lượt',
    '',
    table(
      [
        'Lượt',
        'Bài',
        'Góc máy',
        'Nhãn',
        'MediaPipe',
        'ML Kit min / trung vị / max',
        'Trung vị − nhãn',
        'Hợp lệ (trung vị)',
        'Khung có người',
      ],
      rows.map((r) => {
        const res = r.runs
          .map((x) => x.result)
          .filter((x): x is ClipResult => x !== null);
        const vals = res.map((x) =>
          x.mode === 'hold' ? (x.predHoldMs ?? 0) / 1000 : x.predReps
        );
        const med = r.median === null ? null : r.runs[r.median]!;
        const hold = r.mediapipe?.mode === 'hold';
        const f = (v: number) => (hold ? v.toFixed(1) : String(v));
        const diff =
          med?.result && r.label !== null && !hold
            ? med.result.predReps - r.label
            : null;
        const pose = r.runs.map((x) =>
          x.report.frames ? x.report.framesWithPose / x.report.frames : 0
        );
        return [
          r.plan.id,
          r.plan.exercise,
          `${r.plan.view ?? '–'}${r.onSetup ? '' : ' (lệch)'}`,
          r.label === null
            ? '–'
            : hold
              ? `${(r.label / 1000).toFixed(1)} s`
              : String(r.label),
          repCell(r.mediapipe),
          vals.length
            ? `${f(Math.min(...vals))} / ${med?.result ? repCell(med.result).replace(' s', '') : '–'} / ${f(Math.max(...vals))}`
            : '–',
          signed(diff),
          med ? String(med.report.reps.valid) : '–',
          range(pose, (x) => `${Math.round(100 * x)}%`),
        ];
      })
    ),
    '',
    '## Hiệu năng phát lại (emulator x86_64, chỉ để so giữa các commit; trung vị theo bài)',
    '',
    perfTable(rows),
    '',
  ];
  if (problems.length > 0)
    lines.push('Lỗi đường ống:', '', ...problems.map((p) => `- ${p}`), '');
  return (
    lines.filter((l, i) => !(l === '' && lines[i - 1] === '')).join('\n') + '\n'
  );
}

function perfTable(rows: ReplayRow[]): string {
  const by = new Map<string, AppReplayReport[]>();
  for (const r of rows)
    by.set(r.plan.exercise, [
      ...(by.get(r.plan.exercise) ?? []),
      ...r.runs.map((x) => x.report),
    ]);
  const med = (xs: (number | null)[]) => {
    const v = xs
      .filter((x): x is number => x !== null && Number.isFinite(x))
      .sort((a, b) => a - b);
    return v.length ? v[Math.floor((v.length - 1) / 2)]! : null;
  };
  return table(
    [
      'Bài',
      'Lần chạy',
      'Khung/s',
      'Suy luận p50 / p95 (ms)',
      'Giải mã p50 (ms)',
      'JS p95 (ms)',
    ],
    [...by.entries()]
      .sort()
      .map(([ex, rs]) => [
        ex,
        rs.length,
        fmt(med(rs.map((r) => r.perf.detectFps)), 1),
        `${fmt(med(rs.map((r) => r.perf.inferP50)))} / ${fmt(med(rs.map((r) => r.perf.inferP95)))}`,
        fmt(med(rs.map((r) => r.perf.decodeP50)), 1),
        fmt(med(rs.map((r) => r.perf.jsP95)), 1),
      ])
  );
}
