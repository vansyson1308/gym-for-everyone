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
 *
 * Phone pipeline simulation (ADR-0006 round 3, R09), dev split only:
 *   --fps 15|10|7.5|5          every (camera, L) cell of that level
 *   --camera-fps 30|15 --busy-ms L   one cell (diagnosis)
 *   --jitter 0.2               arrival jitter, fraction of the frame interval
 *   --seeds 1-10               seeds (default 1-10)
 *   --noise σ [--noise-ar1]    seeded Gaussian noise on x, y (AR(1): report only)
 *   --profile apple-vision     hide joints Apple Vision lacks, drop z
 *   --gates                    G1-G5 tables, leave-one-subject-out, f_min
 *   --downsample N             QC-R08's plain downsampling (comparison only)
 *
 * G6 (R10, ADR-0006 round 4): the real frame-skip replay fixtures
 * (`<id>.mp-full-g6-<level>.landmarks.json`) next to the landmark
 * simulation of each level, with f_min over G2 and G6:
 *   yarn eval:fixtures --g6 [--seeds 1-10]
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
  type Clip,
  type ClipResult,
  type Split,
} from './evalLib';
import { syntheticClips } from './synthetic';
import { g6Detector, g6Report, G6_DETECTOR } from './g6';
import { bySubject, runCondition, runSeeds, type Condition } from './gates';
import { cellName, gateReport } from './gatesReport';
import {
  AR1_RHO,
  DEFAULT_JITTER,
  DEFAULT_SEEDS,
  FPS_GRID,
  parseSeeds,
  PROFILES,
  type PipelineCell,
  type Profile,
} from './simulate';

const ROOT = path.resolve(__dirname, '../..');

const SPLIT_TITLE: Record<Split, string> = {
  dev: 'Tập dev (dùng để tinh chỉnh)',
  holdout: 'Tập holdout (ngưỡng nghiệm thu tính trên tập này)',
  demo: 'Clip demo (không dùng để tinh chỉnh, không chấm)',
  study: 'Đoạn tư thế để đo riêng (không chấm)',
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

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) {
    throw new Error(`${name} needs a value`);
  }
  return v;
}

function num(argv: string[], name: string): number | undefined {
  const v = flag(argv, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name}: bad number ${v}`);
  return n;
}

export type SimArgs = {
  /** Pipeline cells to run; empty = native rate. */
  cells: PipelineCell[];
  level?: string;
  jitter: number;
  seeds: number[];
  noise?: { sigma: number; rho?: number };
  profile?: Profile;
  gates: boolean;
  downsampleFps?: number;
};

/** Parses the simulation flags; null when none is given. */
export function parseSimArgs(argv: string[]): SimArgs | null {
  const level = flag(argv, '--fps');
  const camera = num(argv, '--camera-fps');
  const busy = num(argv, '--busy-ms');
  const jitter = num(argv, '--jitter');
  const seedsText = flag(argv, '--seeds');
  const sigma = num(argv, '--noise');
  const ar1 = argv.includes('--noise-ar1');
  const profile = flag(argv, '--profile');
  const gates = argv.includes('--gates');
  const down = num(argv, '--downsample');
  const any =
    down !== undefined ||
    level !== undefined ||
    camera !== undefined ||
    busy !== undefined ||
    jitter !== undefined ||
    seedsText !== undefined ||
    sigma !== undefined ||
    ar1 ||
    profile !== undefined ||
    gates;
  if (!any) return null;
  if (level !== undefined && (camera !== undefined || busy !== undefined)) {
    throw new Error('--fps and --camera-fps/--busy-ms are exclusive');
  }
  if ((camera === undefined) !== (busy === undefined)) {
    throw new Error('--camera-fps and --busy-ms go together');
  }
  if (camera !== undefined && camera !== 30 && camera !== 15) {
    throw new Error('--camera-fps takes 30 or 15');
  }
  if (down !== undefined && (level !== undefined || camera !== undefined)) {
    throw new Error('--downsample excludes --fps and --camera-fps');
  }
  let cells: PipelineCell[] = [];
  if (level !== undefined) {
    const grid = FPS_GRID[level];
    if (!grid) {
      throw new Error(`--fps takes ${Object.keys(FPS_GRID).join(', ')}`);
    }
    cells = [...grid];
  } else if (camera !== undefined && busy !== undefined) {
    cells = [{ cameraFps: camera, busyMs: busy }];
  }
  if (ar1 && sigma === undefined)
    throw new Error('--noise-ar1 needs --noise σ');
  if (
    profile !== undefined &&
    !(PROFILES as readonly string[]).includes(profile)
  ) {
    throw new Error(`--profile takes ${PROFILES.join(', ')}`);
  }
  if (jitter !== undefined && jitter >= 0.5) {
    throw new Error('--jitter must be below 0.5 (frames would reorder)');
  }
  return {
    cells,
    level,
    jitter: jitter ?? DEFAULT_JITTER,
    seeds: seedsText === undefined ? [...DEFAULT_SEEDS] : parseSeeds(seedsText),
    noise:
      sigma === undefined
        ? undefined
        : { sigma, rho: ar1 ? AR1_RHO : undefined },
    profile: profile as Profile | undefined,
    gates,
    downsampleFps: down,
  };
}

function simulate(argv: string[], sim: SimArgs): void {
  const detector = parseDetector(argv);
  if (parseSplit(argv) === 'holdout') {
    throw new Error('simulation runs on the dev split only');
  }
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clips = loadClips(path.join(ROOT, 'fixtures'), detector).filter(
    (c) => c.labels.split === 'dev'
  );
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const label = detector ?? 'mediapipe';
  if (sim.gates) {
    const r = gateReport(label, clips, defs, views, {
      profile: sim.profile,
      seeds: sim.seeds,
    });
    console.log(r.markdown);
    return;
  }
  if (sim.downsampleFps !== undefined) {
    const s = runSeeds(
      clips,
      defs,
      views,
      {
        jitter: sim.jitter,
        noise: sim.noise,
        profile: sim.profile,
        downsampleFps: sim.downsampleFps,
      },
      sim.seeds
    );
    console.log(
      `lấy mẫu thưa ${sim.downsampleFps} khung/s (cách QC-R08): lõi theo seed ${s.coreExactBySeed.join(' ')} · rep ảo (xấu nhất) ${s.phantomMax} ${JSON.stringify(s.phantomClips)} · giữ lệch (xấu nhất) ${s.maxHoldErrorMs === null ? '—' : (s.maxHoldErrorMs / 1000).toFixed(1)} s`
    );
    console.log(`  clip lõi sai (số seed): ${JSON.stringify(s.missCounts)}`);
    return;
  }
  const base: Condition = {
    jitter: sim.jitter,
    noise: sim.noise,
    profile: sim.profile,
  };
  console.log(
    `Bộ nhận dạng: ${label} · ${clips.length} clip dev · dao động ${sim.jitter} · seed ${sim.seeds.join(',')}${sim.noise ? ` · nhiễu σ ${sim.noise.sigma}${sim.noise.rho ? ` AR(1) ρ ${sim.noise.rho}` : ''}` : ''}${sim.profile ? ` · hồ sơ ${sim.profile}` : ''}\n`
  );
  if (!sim.cells.length) {
    const results = runCondition(clips, defs, views, base, sim.seeds[0] ?? 1);
    if (argv.includes('--json')) {
      console.log(JSON.stringify(results, null, 2));
      return;
    }
    for (const [s, v] of bySubject(results)) {
      console.log(`${s}: ${v.exact}/${v.runs}`);
    }
    console.log(gateLine(accuracyGate(results.filter((r) => r.onSetup))));
    return;
  }
  for (const cell of sim.cells) {
    const s = runSeeds(clips, defs, views, { ...base, cell }, sim.seeds);
    if (argv.includes('--json')) {
      console.log(JSON.stringify({ cell, ...s }, null, 2));
      continue;
    }
    console.log(
      `${cellName(cell)}: lõi theo seed ${s.coreExactBySeed.join(' ')} · p10 ${s.coreP10} · min ${s.coreMin} · rep ảo (xấu nhất) ${s.phantomMax} ${JSON.stringify(s.phantomClips)} · giữ lệch (xấu nhất) ${s.maxHoldErrorMs === null ? '—' : (s.maxHoldErrorMs / 1000).toFixed(1)} s · sai số p90 ${s.absErrorP90}/${s.coreLabelReps} · precision push-up ${s.pushupTruePos}/${s.pushupTruePos + s.pushupFalsePos}`
    );
    console.log(`  clip lõi sai (số seed): ${JSON.stringify(s.missCounts)}`);
  }
}

function g6(argv: string[]): void {
  const fixtures = path.join(ROOT, 'fixtures');
  const dev = (c: Clip) => c.labels.split === 'dev';
  const seedsText = flag(argv, '--seeds');
  const r = g6Report(
    loadClips(fixtures, G6_DETECTOR).filter(dev),
    (level) => loadClips(fixtures, g6Detector(level)).filter(dev),
    loadDefs(path.join(ROOT, 'content/exercises')),
    readManifestViews(path.join(ROOT, 'tools/fixtures/manifest.yaml')),
    seedsText === undefined ? undefined : parseSeeds(seedsText)
  );
  console.log(r.markdown);
  // R12 (QC-R11 "Còn hở" 2): the dev-gates job fails when G6 does.
  if (!r.pass) process.exitCode = 1;
}

function main(argv: string[]): void {
  if (argv.includes('--g6')) {
    g6(argv);
    return;
  }
  const sim = parseSimArgs(argv);
  if (sim) {
    simulate(argv, sim);
    return;
  }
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
