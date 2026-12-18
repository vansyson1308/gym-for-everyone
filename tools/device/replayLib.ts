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

/** One app replay: a clip scored as one exercise, on one detector. */
export type PlannedClip = {
  /** Run id, also the report name `replay-<id>.json`. */
  id: string;
  clipId: string;
  exercise: string;
  /** ADR-0006 candidate the app runs (example/src/detectors.ts). */
  detector: string;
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
  /**
   * G6 frame-skip level (R10, ADR-0006 round 4): only the frames a phone
   * pipeline at this rate would take reach the detector
   * (example/src/replay/frameSkip.ts).
   */
  g6?: string;
  /**
   * R11 part D (QC-R10 mục 4, report only): the clip degraded on the runner
   * (DEGRADE_PROFILES) before the replay; its own file `<clip>.<profile>.mp4`.
   */
  degrade?: { profile: string; vf: string };
};

/**
 * R11 part D: degraded versions of a cut clip, made with ffmpeg from the cut
 * clip itself (same frames and times, re-encoded with the cut's H.264 CRF
 * 18 settings). `vf` is the ffmpeg -vf chain; it is part of the clip cache
 * record, so changing it re-makes the files. No spaces in `vf`.
 * - dark: luma × 0.3 (about 1.7 stops less light), chroma halved towards
 *   grey, then the sensor noise a phone adds when it raises the gain:
 *   temporal uniform noise of strength 14 on luma, 6 on chroma (ffmpeg
 *   `noise`, fixed default seed);
 * - blur: motion blur of a ~100 ms exposure at 30 fps, the mean of 3
 *   consecutive frames (`tmix`);
 * - lowres: the detail of a frame half as wide and high (bilinear down,
 *   then up to the clip size, so the detector input size is unchanged).
 *   A literal 480p source gives the same frame as the clean cut, which is
 *   already fitted to 640 px (CUT_SPEC), so the profile halves the detail
 *   instead: the person as a 480p camera would see them twice as far.
 */
export const DEGRADE_PROFILES: Readonly<Record<string, string>> = {
  dark: 'lutyuv=y=val*0.3:u=128+(val-128)*0.5:v=128+(val-128)*0.5,noise=c0s=14:c0f=t+u:c1s=6:c1f=t+u:c2s=6:c2f=t+u',
  blur: 'tmix=frames=3',
  lowres:
    'scale=trunc(iw/4)*2:trunc(ih/4)*2:flags=bilinear,scale=iw*2:ih*2:flags=bilinear',
};

/**
 * Detector id of a run's landmark fixture: the app's detector, with
 * `-g6-<level>` for a G6 frame-skip run (`yarn eval:fixtures --detector
 * mp-full-g6-10`).
 */
export function fixtureDetector(
  p: Pick<PlannedClip, 'detector' | 'g6' | 'degrade'>
): string {
  const d = p.detector ?? 'mlkit';
  if (p.degrade) return `${d}-deg-${p.degrade.profile}`;
  return p.g6 ? `${d}-g6-${p.g6}` : d;
}

/** What the planner needs from a fixture: its id, window and length. */
export type ClipInfo = {
  id: string;
  window?: { fromMs: number; toMs: number };
  /** Length of the scored part (after the window), ms. */
  durationMs: number;
  /** Exercises it is scored as (one app run each). */
  exercises: string[];
  /**
   * G6 (R10): the clip is in the core group on its camera setup or is a
   * negative clip, so it is also replayed with frame skipping.
   */
  g6?: boolean;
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
 * Seconds kept after the label window's end in the cut (R09). ffmpeg's
 * `-t end-start` ends before the frame at `end`, and the encode drops up to
 * a few more frames, so the exports lost the last frames of the window: on
 * squat-mendeley-s016-bad-side 200 ms, the end of the last rep's ascent,
 * whose window ends on the first upright frame. Scoring applies the window
 * again (frames after `toMs` are dropped), so the margin only makes sure
 * every frame of the window is in the clip.
 */
export const CUT_END_MARGIN_S = 0.25;

/**
 * Plans one run per (clip, exercise, detector), with the cut that makes the
 * app see exactly the scored frames: fixture time 0 is the manifest trim
 * start, and the label window is applied on top of it. With several
 * detectors (R07, ADR-0006) run ids end in `--<detector>`; the clip file and
 * so the clips cache key do not depend on the detectors.
 */
export function planClips(
  manifestYaml: string,
  clips: ClipInfo[],
  shards = 1,
  detectors: readonly string[] = ['mlkit'],
  g6Levels: readonly string[] = [],
  degradeProfiles: readonly string[] = []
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
          endS: round(t0 + c.window.toMs / 1000 + CUT_END_MARGIN_S),
        }
      : m.trim
        ? { startS: m.trim[0], endS: m.trim[1] }
        : null;
    for (const detector of detectors)
      for (const exercise of c.exercises) {
        const base = c.exercises.length > 1 ? `${c.id}__${exercise}` : c.id;
        plan.push({
          id: detectors.length > 1 ? `${base}--${detector}` : base,
          clipId: c.id,
          exercise,
          detector,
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
    // G6: landmarks do not depend on the exercise, so one run per level
    // (scored offline as every exercise of the clip).
    if (c.g6 && c.exercises.length > 0)
      for (const detector of detectors)
        for (const level of g6Levels) {
          const base = `${c.id}--g6-${level}`;
          plan.push({
            id: detectors.length > 1 ? `${base}--${detector}` : base,
            clipId: c.id,
            exercise: c.exercises[0]!,
            detector,
            view: m.view,
            url: m.url,
            sha256: m.sha256,
            cut,
            offsetMs: c.window?.fromMs ?? 0,
            durationS: round(c.durationMs / 1000),
            file: `${c.id}.mp4`,
            shard: 0,
            g6: level,
          });
        }
    // R11 part D: the same clips (core group on setup, every negative),
    // degraded; every frame reaches the detector, scored offline.
    if (c.g6 && c.exercises.length > 0)
      for (const detector of detectors)
        for (const profile of degradeProfiles) {
          const vf = DEGRADE_PROFILES[profile];
          if (!vf) throw new Error(`unknown degrade profile ${profile}`);
          const base = `${c.id}--deg-${profile}`;
          plan.push({
            id: detectors.length > 1 ? `${base}--${detector}` : base,
            clipId: c.id,
            exercise: c.exercises[0]!,
            detector,
            view: m.view,
            url: m.url,
            sha256: m.sha256,
            cut,
            offsetMs: c.window?.fromMs ?? 0,
            durationS: round(c.durationMs / 1000),
            file: `${c.id}.${profile}.mp4`,
            shard: 0,
            degrade: { profile, vf },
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
 * Gradle -PgfeDetectors value an APK needs to run `detectors`
 * (docs/adr/0007-slim-apk.md): `mpfull` (the store APK, MediaPipe full only,
 * R10) when every id is a MediaPipe full candidate (`mp-full`, `-gpu`,
 * `-r07`), else `all` (every ADR-0006 candidate).
 */
export function gradleDetectors(
  detectors: readonly string[]
): 'mpfull' | 'all' {
  return detectors.every((d) => /^mp-full(-gpu|-r07)?$/.test(d))
    ? 'mpfull'
    : 'all';
}

/**
 * How prepare-clips.sh cuts and encodes (part of the cache key): scaled to fit
 * 640x640 like the camera's VGA analysis frames (ADR-0005), H.264 CRF 18, no
 * audio. v2 (R15, ADR-0023): x264 without assembly, 4 threads, ffmpeg SIMD
 * off, so the bytes are the same on every runner CPU.
 */
export const CUT_SPEC = 'fit640-h264-crf18-noaudio-noasm-v2';

/** Cache key that changes whenever a source, a cut or the clip list changes. */
export function clipsCacheKey(plan: PlannedClip[]): string {
  const h = createHash('sha256');
  h.update(`${CUT_SPEC}\n`);
  const seen = new Set<string>();
  for (const p of plan) {
    if (seen.has(p.file)) continue;
    seen.add(p.file);
    h.update(
      `${p.file}:${p.sha256}:${p.cut ? `${p.cut.startS}-${p.cut.endS}` : 'all'}${p.degrade ? `:${p.degrade.vf}` : ''}\n`
    );
  }
  return `replay-clips-${h.digest('hex').slice(0, 16)}`;
}

/** What the app writes as replay-<id>.json (subset used here). */
export type AppReplayReport = {
  id: string;
  exercise: string;
  /** ADR-0006 candidate (reports from R07 on). */
  detectorId?: string;
  frames: number;
  framesWithPose: number;
  /** Decoded video (R07 check: frames must match its length). */
  video?: { durationMs: number; fps: number };
  reps: { total: number; valid: number; partial: number };
  repTimesMs?: number[];
  repCountMs?: number[];
  faultEvents?: { tMs: number; ruleId: string; announce: boolean }[];
  heldMs?: number;
  /** G6 frame-skip run (R10): decoded and detected frames. */
  g6?: { level: string; decoded: number; detected: number };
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

/** Index of the median element by `key` (lower median, ties by index). */
export const median = <T>(xs: T[], key: (x: T) => number): number | null => {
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
      median: median(runs, (r) => medianKey(r.report)),
    };
  });
}

/** Median run order: by reps, then by held time. */
export const medianKey = (r: Pick<AppReplayReport, 'reps' | 'heldMs'>) =>
  r.reps.total * 1e7 + (r.heldMs ?? 0);

/** Detectors of the rows, in plan order. */
export function detectorsOf(rows: ReplayRow[]): string[] {
  return [...new Set(rows.map((r) => r.plan.detector ?? 'mlkit'))];
}

export type GateSet = { accuracy: AccuracyGate; faults: FaultGate };

const gatesOf = (results: ClipResult[]): GateSet => ({
  accuracy: accuracyGate(results),
  faults: faultGate(results),
});

/**
 * M1-6/M1-7 on the on-setup clips of one detector: the fixture eval
 * (MediaPipe on the original video), the app's median run, each run.
 */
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
/**
 * The Test Lab subset of a full plan (MT-5, MT-7, ADR-0006 C3 on real
 * phones): the listed clips, scored as the listed exercises, on every
 * detector. Real phones run the whole manifest once inside one game loop,
 * so the subset must fit its timeout; shards do not apply.
 */
export function testLabPlan(
  plan: PlannedClip[],
  clipIds: readonly string[],
  exercises: readonly string[]
): PlannedClip[] {
  const ids = new Set(clipIds);
  const ex = new Set(exercises);
  const out = plan
    .filter((p) => ids.has(p.clipId) && ex.has(p.exercise))
    .map((p) => ({ ...p, shard: 0 }));
  const found = new Set(out.map((p) => p.clipId));
  const missing = clipIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new Error(`test lab clips not in the plan: ${missing.join(', ')}`);
  }
  return out;
}

/** Frames a replay should decode: video length × frame rate. */
/**
 * Test Lab: keeps the planned runs whose clip file was prepared. A source
 * host that is down (Zenodo answered 504 for 7 minutes, R07) then costs the
 * clips of that source, not the whole real-phone run. Returns the kept plan
 * and the clip ids left out, so the report can say what is missing.
 */
export function prunePlan(
  plan: PlannedClip[],
  present: ReadonlySet<string>
): { kept: PlannedClip[]; dropped: string[] } {
  const kept = plan.filter((p) => present.has(p.file));
  const dropped = [
    ...new Set(plan.filter((p) => !present.has(p.file)).map((p) => p.clipId)),
  ].sort();
  return { kept, dropped };
}

export function expectedFrames(r: AppReplayReport): number | null {
  const v = r.video;
  if (!v || !(v.durationMs > 0) || !(v.fps > 0)) return null;
  return Math.round((v.durationMs * v.fps) / 1000);
}

/**
 * R07: a replay that decoded fewer than 90 % of the video's frames (two
 * runners sharing one decoder after the activity was recreated, a decoder
 * stopping early) is a pipeline failure, not a measurement.
 */
export function missingFrames(r: AppReplayReport): boolean {
  const n = expectedFrames(r);
  return n !== null && r.frames < 0.9 * n;
}

export function pipelineProblems(rows: ReplayRow[], runs: number): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (r.runs.length < runs)
      out.push(`${r.plan.id}: ${r.runs.length}/${runs} lần chạy có báo cáo`);
    else if (
      r.runs.some((x) => x.report.frames === 0 || x.report.framesWithPose === 0)
    ) {
      out.push(`${r.plan.id}: có lần chạy không thấy người ở khung nào`);
    } else {
      const short = r.runs.filter((x) => missingFrames(x.report));
      if (short.length > 0) {
        out.push(
          `${r.plan.id}: ${short.length} lần chạy thiếu khung (` +
            short.map((x) => x.report.frames).join(', ') +
            ` / ${expectedFrames(r.runs[0]!.report)})`
        );
      }
    }
  }
  return out;
}

/**
 * G6 runs (R10): every run present, the whole video decoded, the detector
 * fed the pipeline's share of it, and the runs identical frame for frame
 * (sha256 of the kept landmarks of each run).
 */
export function g6Problems(
  plan: readonly PlannedClip[],
  reports: ReadonlyMap<string, AppReplayReport[]>,
  hashes: ReadonlyMap<string, string[]>,
  runs: number
): string[] {
  const out: string[] = [];
  for (const p of plan) {
    const rs = reports.get(p.id) ?? [];
    if (rs.length < runs) {
      out.push(`${p.id}: ${rs.length}/${runs} lần chạy có báo cáo`);
      continue;
    }
    const exp = expectedFrames(rs[0]!);
    for (const r of rs) {
      if (!r.g6 || r.g6.level !== p.g6) {
        out.push(`${p.id}: báo cáo không có mức G6 ${p.g6}`);
        break;
      }
      if (exp !== null && r.g6.decoded < 0.9 * exp) {
        out.push(`${p.id}: giải mã thiếu khung (${r.g6.decoded} / ${exp})`);
        break;
      }
      if (r.g6.detected === 0 || r.framesWithPose === 0) {
        out.push(`${p.id}: không có khung nào thấy người`);
        break;
      }
    }
    const h = hashes.get(p.id);
    if (!h || h.length < runs) {
      out.push(
        `${p.id}: thiếu landmark của ${runs - (h?.length ?? 0)} lần chạy`
      );
    } else if (new Set(h).size !== 1) {
      out.push(`${p.id}: các lần chạy cho landmark khác nhau`);
    }
  }
  return out;
}

/**
 * Degraded runs of device-replay (R11 part D, report only): reports present
 * and frames with a person per profile; scored offline (degrade.ts). Never
 * fails the job.
 */
export function degradeRunsMarkdown(
  plan: readonly PlannedClip[],
  reports: ReadonlyMap<string, AppReplayReport[]>,
  runs: number
): string {
  const profiles = [...new Set(plan.map((p) => p.degrade!.profile))].sort();
  const out = [
    '',
    '### Video xuống cấp (R11 phần D, chỉ báo cáo)',
    '',
    'Clip lõi đúng setup và mọi clip âm, làm xấu trên runner bằng ffmpeg (replayLib DEGRADE_PROFILES), phát lại như clip sạch. Nhiễu landmark, mất người, rep: `tools/fixtures/degrade.ts`.',
    '',
    '| Profile | Lượt | Lượt có đủ báo cáo | Khung thấy người / khung (lần 1) |',
    '|---|---|---|---|',
  ];
  for (const profile of profiles) {
    const ps = plan.filter((p) => p.degrade!.profile === profile);
    let full = 0;
    let pose = 0;
    let frames = 0;
    for (const p of ps) {
      const rs = reports.get(p.id) ?? [];
      if (rs.length >= runs) full++;
      pose += rs[0]?.framesWithPose ?? 0;
      frames += rs[0]?.frames ?? 0;
    }
    out.push(`| ${profile} | ${ps.length} | ${full} | ${pose} / ${frames} |`);
  }
  out.push('');
  return out.join('\n');
}

/** G6 run table of device-replay (no scores: G6 is scored offline). */
export function g6Markdown(
  plan: readonly PlannedClip[],
  reports: ReadonlyMap<string, AppReplayReport[]>,
  hashes: ReadonlyMap<string, string[]>,
  runs: number
): string {
  const levels = [...new Set(plan.map((p) => p.g6!))];
  const lines = [
    '',
    '### G6 — phát lại bỏ khung thật (R10)',
    '',
    'Camera ảo 30 khung/s trên thời gian video, bộ nhận dạng bận L ms, khung mới nhất thắng (example/src/replay/frameSkip.ts). Điểm số chấm ngoài máy trên fixture đã commit (`eval.ts --g6`).',
    '',
    '| mức | clip | đủ lần chạy | landmark giống hệt qua các lần | khung giải mã | khung đưa bộ nhận dạng | tỉ lệ |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const level of levels) {
    const ps = plan.filter((p) => p.g6 === level);
    let complete = 0;
    let identical = 0;
    let decoded = 0;
    let detected = 0;
    for (const p of ps) {
      const rs = reports.get(p.id) ?? [];
      if (rs.length >= runs) complete++;
      const h = hashes.get(p.id);
      if (h && h.length >= runs && new Set(h).size === 1) identical++;
      decoded += rs[0]?.g6?.decoded ?? 0;
      detected += rs[0]?.g6?.detected ?? 0;
    }
    lines.push(
      `| ${level} | ${ps.length} | ${complete}/${ps.length} | ${identical}/${ps.length} | ${decoded} | ${detected} | ${decoded ? (detected / decoded).toFixed(3) : '—'} |`
    );
  }
  const problems = g6Problems(plan, reports, hashes, runs);
  lines.push(
    '',
    problems.length
      ? `Lỗi G6: ${problems.join('; ')}`
      : 'Không có lỗi đường ống G6.',
    ''
  );
  return lines.join('\n');
}

function gateRows(
  byDetector: Array<[string, ReturnType<typeof replayGates>]>
): string[][] {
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
    `${s.faults.mildHits}/${s.faults.mildLabels}`,
    s.faults.pass ? 'ĐẠT' : 'CHƯA ĐẠT',
  ];
  const first = byDetector[0]?.[1];
  return [
    ...(first
      ? [row('Eval fixture (MediaPipe full, Python)', first.mediapipe, [])]
      : []),
    ...byDetector.map(([d, g]) =>
      row(`${d} (app, trung vị; min–max)`, g.median, g.perRun)
    ),
  ];
}

export function replayMarkdown(
  rows: ReplayRow[],
  runs: number,
  commit = '',
  where = 'emulator x86_64, chỉ để so giữa các commit'
): string {
  const problems = pipelineProblems(rows, runs);
  const detectors = detectorsOf(rows);
  const byDetector = detectors.map(
    (d) =>
      [
        d,
        replayGates(
          rows.filter((r) => (r.plan.detector ?? 'mlkit') === d),
          runs
        ),
      ] as [string, ReturnType<typeof replayGates>]
  );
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
    `- App: giải mã MP4 (đã cắt đúng đoạn chấm) trên emulator → bộ nhận dạng của lượt (${detectors.join(', ')}; cùng đường native với camera) → DemoSession (cùng TS core).`,
    '- Eval: cùng engine trên landmark MediaPipe của fixture (`yarn eval:fixtures --split dev`). Cả hai chấm bằng `scoreClip`.',
    '- Ngưỡng tính trên clip đúng setup của tập dev. App: mỗi lượt lấy lần chạy trung vị (theo số rep); ngoặc là min–max khi tính riêng từng lần chạy. M1-7: chỉ lỗi `đo được` có giọng; recall trên nhãn rõ, nhãn nhẹ báo riêng.',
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
        'Recall lỗi, nhãn rõ (≥ 70%)',
        'Nhãn nhẹ phát hiện (báo riêng)',
        'M1-7',
      ],
      gateRows(byDetector)
    ),
    '',
    '## ADR-0006: C1–C3 theo từng ứng viên',
    '',
    adrTable(rows, runs),
    '',
    '## Từng lượt',
    '',
    table(
      [
        'Lượt',
        'Bộ nhận dạng',
        'Bài',
        'Góc máy',
        'Nhãn',
        'Eval fixture',
        'App min / trung vị / max',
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
          r.plan.detector ?? 'mlkit',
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
    `## Hiệu năng phát lại (${where}; trung vị theo bài)`,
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
  for (const r of rows) {
    const k = `${r.plan.detector ?? 'mlkit'} · ${r.plan.exercise}`;
    by.set(k, [...(by.get(k) ?? []), ...r.runs.map((x) => x.report)]);
  }
  const med = (xs: (number | null)[]) => {
    const v = xs
      .filter((x): x is number => x !== null && Number.isFinite(x))
      .sort((a, b) => a - b);
    return v.length ? v[Math.floor((v.length - 1) / 2)]! : null;
  };
  return table(
    [
      'Bộ nhận dạng · bài',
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

/** ADR-0006 core group ("Đóng M1"). */
export const CORE_EXERCISES = ['squat', 'pushup', 'plank'] as const;

/** One candidate's ADR-0006 figures (docs/adr/0006-pose-detector.md). */
export type AdrScores = {
  detector: string;
  /** "Đóng M1" count conditions met, of 5. */
  c1a: number;
  c1aDetail: boolean[];
  /** Core clips counted exactly / core rep clips. */
  c1b: number;
  coreRepClips: number;
  /** Push-up spoken-fault precision (null: no firing). */
  c1c: number | null;
  /** Core total absolute count error / core labelled reps. */
  c1d: number;
  coreLabelReps: number;
  /** All exercises (report only). */
  c1e: AccuracyGate;
  /** Push-up M1-7 (report). */
  pushupFaults: FaultGate;
  /** C1b of each run (C2a = max − min). */
  c1bPerRun: number[];
  c2a: number;
  /** Runs (rows) whose rep count differs between runs. */
  c2b: number;
  /** Replay perf: medians over every run of every row. */
  inferP50: number | null;
  inferP95: number | null;
  detectFps: number | null;
  /** Emulator necessary condition: p95 ≤ 80 ms and fps ≥ 15. */
  c3Pass: boolean;
};

const medianOf = (xs: Array<number | null | undefined>) => {
  const v = xs
    .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
    .sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)]! : null;
};

type PickResult = (r: ReplayRow) => ClipResult | null;

function c1Of(rows: ReplayRow[], pick: PickResult) {
  const on = rows.filter((r) => r.onSetup);
  const res = (ex?: string) =>
    on
      .filter((r) => ex === undefined || r.plan.exercise === ex)
      .map(pick)
      .filter((x): x is ClipResult => x !== null);
  const core = CORE_EXERCISES.flatMap((e) => res(e));
  const coreGate = accuracyGate(core);
  // No clip of the exercise = not shown, so not met.
  const perEx = (ex: string) => {
    const r = res(ex);
    const g = accuracyGate(r);
    return (
      r.length > 0 &&
      g.negativeFalseReps === 0 &&
      g.absCountError <= 0.05 * g.labelReps
    );
  };
  const plank = accuracyGate(res('plank'));
  const detail = [
    coreGate.repClips > 0 && coreGate.exactClips / coreGate.repClips >= 0.9,
    perEx('squat'),
    perEx('pushup'),
    perEx('plank'),
    plank.maxAbsHoldErrorMs !== null && plank.maxAbsHoldErrorMs <= 1500,
  ];
  return {
    detail,
    coreGate,
    all: accuracyGate(res()),
    pushupFaults: faultGate(res('pushup')),
  };
}

export function adrScores(rows: ReplayRow[], runs: number): AdrScores {
  const detector = rows[0]?.plan.detector ?? 'mlkit';
  const med = c1Of(rows, (r) =>
    r.median === null ? null : r.runs[r.median]!.result
  );
  const perRun = Array.from(
    { length: runs },
    (_, k) => c1Of(rows, (r) => r.runs[k]?.result ?? null).coreGate.exactClips
  );
  const reports = rows.flatMap((r) => r.runs.map((x) => x.report));
  const inferP50 = medianOf(reports.map((r) => r.perf.inferP50));
  const inferP95 = medianOf(reports.map((r) => r.perf.inferP95));
  const detectFps = medianOf(reports.map((r) => r.perf.detectFps));
  return {
    detector,
    c1a: med.detail.filter(Boolean).length,
    c1aDetail: med.detail,
    c1b: med.coreGate.exactClips,
    coreRepClips: med.coreGate.repClips,
    c1c: med.pushupFaults.precision,
    c1d: med.coreGate.absCountError,
    coreLabelReps: med.coreGate.labelReps,
    c1e: med.all,
    pushupFaults: med.pushupFaults,
    c1bPerRun: perRun,
    c2a: perRun.length ? Math.max(...perRun) - Math.min(...perRun) : 0,
    c2b: rows.filter(
      (r) => new Set(r.runs.map((x) => medianKey(x.report))).size > 1
    ).length,
    inferP50,
    inferP95,
    detectFps,
    c3Pass:
      inferP95 !== null &&
      detectFps !== null &&
      inferP95 <= 80 &&
      detectFps >= 15,
  };
}

/** C1 lexicographic order: higher c1a, c1b, c1c, then lower c1d. */
export function compareC1(a: AdrScores, b: AdrScores): number {
  const c = (x: number | null) => (x === null ? -1 : x);
  return b.c1a - a.c1a || b.c1b - a.c1b || c(b.c1c) - c(a.c1c) || a.c1d - b.c1d;
}

/** ADR-0006 tie: same c1a, |Δc1b| ≤ max(1, larger c2a), |Δc1c| ≤ 10 points. */
export function isTie(a: AdrScores, b: AdrScores): boolean {
  const pa = a.c1c ?? 0;
  const pb = b.c1c ?? 0;
  return (
    a.c1a === b.c1a &&
    Math.abs(a.c1b - b.c1b) <= Math.max(1, a.c2a, b.c2a) &&
    Math.abs(pa - pb) <= 0.1
  );
}

/**
 * Selection rule of ADR-0006 (fixed before measuring): drop C3 failures;
 * best by C1; among those tied with the best, prefer MediaPipe (runs on
 * Android and iOS, same family as the fixtures); still tied: lower p95.
 */
export function chooseDetector(scores: AdrScores[]): {
  choice: string | null;
  reasons: string[];
} {
  const reasons: string[] = [];
  const ok = scores.filter((s) => s.c3Pass);
  for (const s of scores)
    if (!s.c3Pass) reasons.push(`${s.detector}: trượt C3 (emulator)`);
  if (ok.length === 0) return { choice: null, reasons };
  const sorted = [...ok].sort(compareC1);
  const best = sorted[0]!;
  const tied = sorted.filter((s) => s === best || isTie(s, best));
  reasons.push(
    `đứng đầu C1: ${best.detector}` +
      (tied.length > 1
        ? `; hoà với ${tied
            .filter((s) => s !== best)
            .map((s) => s.detector)
            .join(', ')}`
        : '')
  );
  if (tied.length === 1) return { choice: best.detector, reasons };
  const mp = tied.filter((s) => s.detector.startsWith('mp-'));
  const pool = mp.length ? mp : tied;
  if (mp.length && mp.length < tied.length)
    reasons.push('hoà: ưu tiên MediaPipe (Android + iOS, cùng họ fixture)');
  if (pool.length === 1) return { choice: pool[0]!.detector, reasons };
  const byP95 = [...pool].sort(
    (a, b) => (a.inferP95 ?? Infinity) - (b.inferP95 ?? Infinity)
  );
  reasons.push('vẫn hoà: chọn suy luận p95 thấp hơn');
  return { choice: byP95[0]!.detector, reasons };
}

function adrTable(rows: ReplayRow[], runs: number): string {
  const scores = detectorsOf(rows).map((d) =>
    adrScores(
      rows.filter((r) => (r.plan.detector ?? 'mlkit') === d),
      runs
    )
  );
  const base = scores.find((s) => s.detector === 'mlkit');
  const ratio = (x: number | null, y: number | null | undefined) =>
    x === null || !y ? '' : ` (×${(x / y).toFixed(2)})`;
  const yes = (b: boolean) => (b ? '✓' : '✗');
  const decision = chooseDetector(scores);
  return [
    table(
      [
        'Ứng viên',
        'C1a (đạt/5: lõi ≥90% · squat · push-up · plank · giữ)',
        'C1b clip lõi đúng',
        'C1c precision lỗi push-up',
        'C1d sai số lõi',
        'C1e mọi bài: clip đúng · sai số · rep ảo',
        'C2a (C1b từng lần)',
        'C2b lượt lệch giữa các lần',
        'C3 suy luận p50 / p95 ms',
        'C3 khung/s',
        'C3 emulator',
      ],
      scores.map((s) => [
        s.detector,
        `${s.c1a} (${s.c1aDetail.map(yes).join(' ')})`,
        `${s.c1b}/${s.coreRepClips}`,
        `${s.pushupFaults.truePos}/${s.pushupFaults.truePos + s.pushupFaults.falsePos} = ${pct(s.c1c)}`,
        `${s.c1d}/${s.coreLabelReps}`,
        `${s.c1e.exactClips}/${s.c1e.repClips} · ${s.c1e.absCountError}/${s.c1e.labelReps} · ${s.c1e.negativeFalseReps}`,
        `${s.c2a} (${s.c1bPerRun.join(', ')})`,
        String(s.c2b),
        `${fmt(s.inferP50)} / ${fmt(s.inferP95)}${ratio(s.inferP95, base?.inferP95)}`,
        `${fmt(s.detectFps, 1)}${ratio(s.detectFps, base?.detectFps)}`,
        s.c3Pass ? 'qua' : 'trượt',
      ])
    ),
    '',
    `Luật chọn (tự động, theo ADR-0006): **${decision.choice ?? 'không có ứng viên qua C3'}** — ${decision.reasons.join('; ')}.`,
  ].join('\n');
}

/** What the app writes as landmarks-<id>.json (example/src/replay/landmarkExport.ts). */
export type AppLandmarkExport = {
  meta: {
    id: string;
    exercise: string;
    detector: string;
    extractor: { tool: string; model: string };
    video: { width: number; height: number; rotation: number; fps: number };
    replayRun?: number;
    runsWithExport?: number;
    runHashes?: string[];
  };
  frames: Array<{ t: number; [k: string]: unknown }>;
};

/**
 * A detector fixture in the format of tools/fixtures/extract.py: app video
 * time → fixture time (`+ offsetMs`), source and licence copied from the
 * MediaPipe fixture of the same clip, extractor = the app's detector on the
 * emulator, with the median run it came from.
 */
export function buildDetectorFixture(
  exp: AppLandmarkExport,
  mpMeta: Record<string, unknown>,
  p: PlannedClip,
  commit?: string
) {
  return {
    meta: {
      id: p.clipId,
      exercise: mpMeta.exercise,
      view: mpMeta.view ?? p.view,
      synthetic: false,
      source: mpMeta.source,
      extractor: {
        tool: exp.meta.extractor.tool,
        model: exp.meta.extractor.model,
        detector: fixtureDetector(p),
        via: 'app replay on the Android emulator (device-replay, R07)',
        replayId: p.id,
        replayRun: exp.meta.replayRun ?? null,
        runs: exp.meta.runsWithExport ?? null,
        // R10: sha256 of each run's frames (G4 / G6 determinism).
        runHashes: exp.meta.runHashes ?? null,
        g6: p.g6 ?? null,
        degrade: p.degrade ?? null,
        commit: commit ?? null,
        cut: p.cut,
        offsetMs: p.offsetMs,
      },
      fps: exp.meta.video.fps,
    },
    frames: exp.frames.map((f) => ({ ...f, t: f.t + p.offsetMs })),
  };
}
