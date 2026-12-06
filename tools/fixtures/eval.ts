/**
 * `yarn eval:fixtures`: runs every labelled fixture (and the synthetic clips)
 * through the TS core and prints per-exercise accuracy tables, separately for
 * the dev and holdout splits.
 *
 *   yarn eval:fixtures                # markdown tables, both splits
 *   yarn eval:fixtures --split dev    # tuning: dev only, holdout not shown
 *   yarn eval:fixtures --json         # per-clip results as JSON
 *   yarn eval:fixtures --detector mp-full --split dev
 *       # frames from the app's replay export of that detector (R07,
 *       # <id>.<detector>.landmarks.json); default `mediapipe` = the
 *       # fixtures extracted offline with MediaPipe full (Python)
 */
import * as path from 'node:path';
import {
  accuracyGate,
  aggregate,
  evaluateAll,
  faultGate,
  faultGateLine,
  gateLine,
  loadClips,
  loadDefs,
  readManifestViews,
  SPLITS,
  toMarkdown,
  type ClipResult,
  type Split,
} from './evalLib';
import { syntheticClips } from './synthetic';

const ROOT = path.resolve(__dirname, '../..');

const SPLIT_TITLE: Record<Split, string> = {
  dev: 'Tập dev (dùng để tinh chỉnh)',
  holdout: 'Tập holdout (ngưỡng nghiệm thu tính trên tập này)',
};

function parseSplit(argv: string[]): Split | null {
  const i = argv.indexOf('--split');
  if (i < 0) return null;
  const v = argv[i + 1];
  if (v !== 'dev' && v !== 'holdout') {
    throw new Error('--split takes "dev" or "holdout"');
  }
  return v;
}

/** Replay exports that `--detector` accepts (example/src/detectors.ts). */
export const EXPORT_DETECTORS = [
  'mlkit',
  'mlkit-accurate',
  'mp-lite',
  'mp-full',
] as const;

export function parseDetector(argv: string[]): string | undefined {
  const i = argv.indexOf('--detector');
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (v === 'mediapipe') return undefined;
  if (!(EXPORT_DETECTORS as readonly string[]).includes(v ?? '')) {
    throw new Error(
      `--detector takes mediapipe or ${EXPORT_DETECTORS.join(', ')}`
    );
  }
  return v;
}

function main(argv: string[]): void {
  const only = parseSplit(argv);
  const detector = parseDetector(argv);
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const fileClips = loadClips(path.join(ROOT, 'fixtures'), detector).filter(
    (c) => only === null || c.labels.split === only
  );
  if (!argv.includes('--json')) {
    console.log(
      `Bộ nhận dạng: ${detector ?? 'mediapipe (fixture, MediaPipe full Python)'} · ${fileClips.length} clip có landmark\n`
    );
  }
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const results: ClipResult[] = evaluateAll(
    [...fileClips, ...syntheticClips()],
    defs,
    views
  );
  if (argv.includes('--json')) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  const synth = results.filter((r) => r.synthetic);
  for (const split of SPLITS) {
    if (only !== null && split !== only) continue;
    const real = results.filter((r) => r.split === split);
    const clips = new Set(real.map((r) => r.clipId)).size;
    console.log(
      `## ${SPLIT_TITLE[split]}: ${clips} clip, ${real.length} lượt chấm\n`
    );
    if (!real.length) {
      console.log('(chưa có)\n');
      continue;
    }
    console.log(toMarkdown(aggregate(real)));
    // MILESTONES M1-6: thresholds only on clips filmed in the exercise's
    // view (camera.view or altViews); the others are reported apart.
    for (const [title, group] of [
      ['Đúng setup (tính vào ngưỡng M1-6/M1-7)', real.filter((r) => r.onSetup)],
      [
        'Lệch setup (báo cáo riêng, không tính ngưỡng)',
        real.filter((r) => !r.onSetup),
      ],
    ] as const) {
      const n = new Set(group.map((r) => r.clipId)).size;
      console.log(`\n### ${title}: ${n} clip, ${group.length} lượt chấm\n`);
      if (!group.length) {
        console.log('(không có)');
        continue;
      }
      console.log(toMarkdown(aggregate(group)));
      console.log(`\n${gateLine(accuracyGate(group))}`);
      console.log(`\n${faultGateLine(faultGate(group))}`);
    }
    console.log('');
  }
  console.log(
    `\n## Clip tổng hợp (${synth.length} lượt chấm, không đo độ chính xác thật)\n`
  );
  console.log(toMarkdown(aggregate(synth)));
  console.log('\n## Theo clip\n');
  console.log(
    '| Clip | Tập | Góc máy (setup) | Chấm như | Loại | Rep nhãn | Rep đếm (hợp lệ) | Giữ nhãn | Giữ đo | Lỗi nhãn trúng/sót | Lỗi phát hiện đúng/ảo |'
  );
  console.log(`|${'---|'.repeat(11)}`);
  for (const r of results) {
    const s = (x: number | null) => (x === null ? '—' : String(x));
    const sec = (x: number | null) =>
      x === null ? '—' : `${(x / 1000).toFixed(1)} s`;
    console.log(
      `| ${r.clipId} | ${r.split ?? 'tổng hợp'} | ${r.view ?? '—'}${r.onSetup === null ? '' : r.onSetup ? ' (đúng)' : ' (lệch)'} | ${r.exercise} | ${r.kind} | ${s(r.labelReps)} | ${r.mode === 'rep' ? `${r.predReps} (${r.predValidReps})` : '—'} | ${sec(r.labelHoldMs)} | ${sec(r.predHoldMs)} | ${r.faultHits}/${r.faultMisses} | ${r.faultTruePos}/${r.faultFalsePos} |`
    );
  }
}

if (require.main === module) main(process.argv.slice(2));
