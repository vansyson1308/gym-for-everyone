/**
 * device-replay helpers (MT-3, docs/adr/0005-device-lab.md): pick the clips,
 * and compare what the app counted on the phone (ML Kit landmarks) with the
 * label and with the same engine on the MediaPipe landmarks of the fixture.
 */
import { createHash } from 'node:crypto';
import type { ExerciseDef } from '@gfe/core';
import { evaluateClip, type Clip } from '../fixtures/evalLib';
import { fmt, table } from './reportLib';

export type PlannedClip = {
  id: string;
  exercise: string;
  url: string;
  sha256: string;
  /** File name on the device (device-lab folder) and in the cache. */
  file: string;
};

/** Reads id → {url, sha256, exercise} from tools/fixtures/manifest.yaml text. */
export function planClips(manifestYaml: string, ids: string[]): PlannedClip[] {
  const blocks = new Map<string, string>();
  for (const block of manifestYaml.split(/\n {2}- id: /).slice(1)) {
    blocks.set(block.split('\n')[0]!.trim(), block);
  }
  return ids.map((id) => {
    const block = blocks.get(id);
    if (!block) throw new Error(`${id}: not in the fixture manifest`);
    const field = (name: string) =>
      block.match(new RegExp(`\\n {4}${name}: *([^\\s#]+)`))?.[1];
    const url = field('url');
    const sha256 = field('sha256');
    const exercise = field('exercise');
    const license = block.match(/\n {4}license: *([^\n#]+)/)?.[1]?.trim();
    if (!url || !sha256 || !exercise) {
      throw new Error(`${id}: manifest entry needs url, sha256 and exercise`);
    }
    if (license !== 'CC BY 4.0' && license !== 'CC0 1.0') {
      throw new Error(
        `${id}: license "${license}" is not allowed for CI replay`
      );
    }
    return { id, exercise, url, sha256, file: `${id}.mp4` };
  });
}

/** Cache key that changes whenever a clip or its sha256 changes. */
export function clipsCacheKey(clips: PlannedClip[]): string {
  const h = createHash('sha256');
  for (const c of clips) h.update(`${c.file}:${c.sha256}\n`);
  return `replay-clips-${h.digest('hex').slice(0, 16)}`;
}

/** What the app writes as replay-<id>.json (subset used here). */
export type AppReplayReport = {
  id: string;
  exercise: string;
  frames: number;
  framesWithPose: number;
  reps: { total: number; valid: number; partial: number };
  perf: {
    detectFps: number;
    inferP50: number | null;
    inferP95: number | null;
    decodeP50: number | null;
    jsP95: number | null;
  };
};

export type ReplayRow = {
  id: string;
  exercise: string;
  label: number | null;
  app: number | null;
  appValid: number | null;
  appPartial: number | null;
  mediapipe: number | null;
  appMinusLabel: number | null;
  appMinusMediapipe: number | null;
  poseRatio: number | null;
  report: AppReplayReport | null;
};

export function compareReplay(
  planned: PlannedClip[],
  reports: Map<string, AppReplayReport>,
  clips: Map<string, Clip>,
  defs: Map<string, ExerciseDef>
): ReplayRow[] {
  return planned.map((p) => {
    const report = reports.get(p.id) ?? null;
    const clip = clips.get(p.id);
    const ev = clip?.labels.evaluate.find((e) => e.exercise === p.exercise);
    const def = defs.get(p.exercise);
    const label = ev?.reps ?? null;
    const mediapipe =
      clip && ev && def ? evaluateClip(clip, ev, def).predReps : null;
    const app = report?.reps.total ?? null;
    return {
      id: p.id,
      exercise: p.exercise,
      label,
      app,
      appValid: report?.reps.valid ?? null,
      appPartial: report?.reps.partial ?? null,
      mediapipe,
      appMinusLabel: app !== null && label !== null ? app - label : null,
      appMinusMediapipe:
        app !== null && mediapipe !== null ? app - mediapipe : null,
      poseRatio:
        report && report.frames > 0
          ? report.framesWithPose / report.frames
          : null,
      report,
    };
  });
}

const signed = (x: number | null) =>
  x === null ? '–' : x > 0 ? `+${x}` : String(x);

export function replayMarkdown(rows: ReplayRow[], commit = ''): string {
  // A labelled clip always shows a person: no pose in any frame means the
  // detector path is broken, not that the count is off.
  const missing = rows.filter((r) => r.report === null);
  const blind = rows.filter((r) => r.report !== null && r.poseRatio === 0);
  const lines = [
    `# device-replay — ${missing.length === 0 && blind.length === 0 ? 'ĐẠT' : 'KHÔNG ĐẠT'} (đường ống chạy hết các clip, có người trong khung)`,
    '',
    commit ? `- Commit: \`${commit}\`` : '',
    '- App: giải mã MP4 trên máy → ML Kit (cùng đường với camera) → DemoSession (cùng TS core).',
    '- Eval: cùng engine trên landmark MediaPipe của fixture (`yarn eval:fixtures`).',
    '',
    '## Số rep',
    '',
    table(
      [
        'Clip',
        'Nhãn',
        'App (ML Kit)',
        'hợp lệ / thiếu biên độ',
        'Eval (MediaPipe)',
        'App − nhãn',
        'App − eval',
        'Khung có người',
      ],
      rows.map((r) => [
        r.id,
        fmt(r.label),
        fmt(r.app),
        r.report ? `${r.appValid} / ${r.appPartial}` : '–',
        fmt(r.mediapipe),
        signed(r.appMinusLabel),
        signed(r.appMinusMediapipe),
        r.poseRatio === null ? '–' : `${fmt(r.poseRatio * 100)}%`,
      ])
    ),
    '',
    '## Hiệu năng phát lại (emulator x86_64, chỉ để so giữa các commit)',
    '',
    table(
      [
        'Clip',
        'Khung',
        'Khung/s',
        'Suy luận p50 / p95 (ms)',
        'Giải mã p50 (ms)',
        'JS p95 (ms)',
      ],
      rows.map((r) => [
        r.id,
        fmt(r.report?.frames),
        fmt(r.report?.perf.detectFps, 1),
        `${fmt(r.report?.perf.inferP50)} / ${fmt(r.report?.perf.inferP95)}`,
        fmt(r.report?.perf.decodeP50, 1),
        fmt(r.report?.perf.jsP95, 1),
      ])
    ),
    '',
  ];
  if (blind.length > 0) {
    lines.push(
      `Bộ phát hiện không thấy người ở khung nào: ${blind.map((r) => r.id).join(', ')}`,
      ''
    );
  }
  if (missing.length > 0) {
    lines.push(`Thiếu báo cáo: ${missing.map((r) => r.id).join(', ')}`, '');
  }
  return (
    lines.filter((l, i) => !(l === '' && lines[i - 1] === '')).join('\n') + '\n'
  );
}
