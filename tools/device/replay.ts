/**
 * device-replay CLI (MT-3, docs/adr/0005-device-lab.md).
 *
 *   tsx tools/device/replay.ts plan <out.json>          every dev clip; prints the cache key
 *   tsx tools/device/replay.ts shard <plan> <k> <out>   the runs of shard k
 *   tsx tools/device/replay.ts manifest <plan> <out>    app manifest (no URLs)
 *   tsx tools/device/replay.ts table <dir> [commit]     <dir>/plan.json + run-<n>/replay-<id>.json folders below
 *   tsx tools/device/replay.ts keep-median <shard-dir>  keep the median run's landmarks-<id>.json (R07)
 *   tsx tools/device/replay.ts fixtures <dir> <out> [commit]
 *       <out>/<exercise>/<clipId>.<detector>.landmarks.json from the kept landmarks
 *
 * Test Lab (R08, tools/device/testLabLib.ts):
 *   tsx tools/device/replay.ts plan-test-lab <out.json> [stage]  replay runs of a stage; prints the cache key
 *   tsx tools/device/replay.ts loop-test-lab <out.json> [stage]  loop.json (camera segments) of a stage
 *   tsx tools/device/replay.ts test-lab-devices                  default --device specs
 *   tsx tools/device/replay.ts bucket <gcloud.log>               results bucket from gcloud's output
 *   tsx tools/device/replay.ts test-lab-report <device-dir> <plan.json>  camera + replay + C3 markdown
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as path from 'node:path';
import {
  evaluateClip,
  isOnSetup,
  loadClips,
  loadDefs,
  readManifestViews,
} from '../fixtures/evalLib';
import {
  buildDetectorFixture,
  degradeRunsMarkdown,
  clipsCacheKey,
  gradleDetectors,
  median,
  medianKey,
  compareReplay,
  fixtureDetector,
  g6Markdown,
  g6Problems,
  pipelineProblems,
  planClips,
  replayMarkdown,
  testLabPlan,
  prunePlan,
  type AppReplayReport,
  type ClipInfo,
  type PlannedClip,
} from './replayLib';

import {
  deviceMarkdown,
  driftMarkdown,
  landmarkDrift,
  type DriftFrame,
  type DriftRow,
  loopJson,
  resultsBucket,
  stageOf,
  stagePlan,
  type CameraSegmentFile,
  type ReplayPerf,
  type TestLabConfig,
} from './testLabLib';

const ROOT = path.resolve(__dirname, '../..');

type Config = {
  split: 'dev';
  shards: number;
  runs: number;
  /** ADR-0006 candidates replayed (R07); default ML Kit only. */
  detectors?: string[];
  /** G6 frame-skip levels (R10, ADR-0006 round 4), e.g. ["15", "10", "7.5"]. */
  g6Levels?: string[];
  /** R11 part D (report only): degraded video profiles, replayLib DEGRADE_PROFILES. */
  degradeProfiles?: string[];
  /** Real phones (test-lab.yml, R08): devices, replay subset, stages. */
  testLab?: TestLabConfig;
};

/** Default Test Lab stage (workflow input `stage`). */
export const DEFAULT_STAGE = 'final';

/** The replay runs of a Test Lab stage, from the dev plan on every detector. */
export function testLabStagePlan(cfg: Config, stage: string): PlannedClip[] {
  if (!cfg.testLab) throw new Error('replay-clips.json has no testLab');
  const st = stageOf(cfg.testLab, stage);
  const dets = [...new Set(st.replay.detectors)];
  const subset = testLabPlan(
    planClips(
      readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8'),
      clipInfos(cfg.split),
      1,
      dets
    ),
    cfg.testLab.clips,
    cfg.testLab.exercises
  );
  return stagePlan(subset, cfg.testLab, st);
}

export function readConfig(): Config {
  return JSON.parse(
    readFileSync(path.join(__dirname, 'replay-clips.json'), 'utf8')
  ) as Config;
}

/** Every scored, real clip of the split, with its windowed length. */
export function clipInfos(split: string): ClipInfo[] {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  return loadClips(path.join(ROOT, 'fixtures'))
    .filter((c) => !c.synthetic && c.labels.split === split)
    .map((c) => ({
      id: c.id,
      window: c.labels.window,
      durationMs: c.frames.length
        ? c.frames[c.frames.length - 1]!.t - c.frames[0]!.t
        : 0,
      exercises: c.labels.evaluate.map((e) => e.exercise),
      // G6 (R10): the core group on its setup and every negative clip.
      g6: c.labels.evaluate.some((e) => {
        if (e.kind === 'negative') return true;
        const def = defs.get(e.exercise);
        return (
          def !== undefined &&
          (G6_EXERCISES as readonly string[]).includes(e.exercise) &&
          isOnSetup(def, views.get(c.id) ?? null)
        );
      }),
    }));
}

/** Core group of the gates (tools/fixtures/gates.ts): rep and hold exercises. */
const G6_EXERCISES = ['squat', 'pushup', 'plank'] as const;

/** sha256 of a landmark export's frames (determinism of a replay). */
export function framesHash(doc: { frames: unknown }): string {
  return createHash('sha256').update(JSON.stringify(doc.frames)).digest('hex');
}

/** Reports of every run: `run-<n>` folders anywhere under `dir`. */
export function readRuns(dir: string): Map<string, AppReplayReport[]> {
  const byRun = new Map<number, Map<string, AppReplayReport>>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (!e.isDirectory()) continue;
      const m = e.name.match(/^run-(\d+)$/);
      if (m) {
        const run = byRun.get(Number(m[1])) ?? new Map();
        for (const f of readdirSync(full)) {
          if (!/^replay-.+\.json$/.test(f) || f === 'replay-done.json')
            continue;
          const r = JSON.parse(readFileSync(path.join(full, f), 'utf8'));
          run.set(r.id, r);
        }
        byRun.set(Number(m[1]), run);
      } else walk(full);
    }
  };
  if (existsSync(dir)) walk(dir);
  const out = new Map<string, AppReplayReport[]>();
  for (const n of [...byRun.keys()].sort((a, b) => a - b)) {
    for (const [id, r] of byRun.get(n)!)
      out.set(id, [...(out.get(id) ?? []), r]);
  }
  return out;
}

/**
 * In a shard's output folder (plan.json + run-<n>/), keeps for each run id
 * the landmarks of its median run (by reps, like the table) as
 * `landmarks/<id>.json` with `meta.replayRun`, and deletes the others, so
 * the artifact holds one landmark file per run id.
 */
export function keepMedianLandmarks(dir: string): void {
  const plan = JSON.parse(
    readFileSync(path.join(dir, 'plan.json'), 'utf8')
  ) as PlannedClip[];
  const runDirs = readdirSync(dir)
    .map((n) => n.match(/^run-(\d+)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ n: Number(m[1]), dir: path.join(dir, m[0]) }))
    .sort((x, y) => x.n - y.n);
  const outDir = path.join(dir, 'landmarks');
  mkdirSync(outDir, { recursive: true });
  for (const p of plan) {
    const runs = runDirs
      .map((r) => ({
        ...r,
        report: path.join(r.dir, `replay-${p.id}.json`),
        lm: path.join(r.dir, `landmarks-${p.id}.json`),
      }))
      .filter((r) => existsSync(r.report) && existsSync(r.lm))
      .map((r) => ({
        ...r,
        key: medianKey(JSON.parse(readFileSync(r.report, 'utf8'))),
      }));
    // R08: ML Kit is not deterministic run to run; a run that counted reps
    // on a negative clip keeps its landmarks too, to replay it in Node.
    if (p.clipId.startsWith('neg-')) {
      for (const r of runs) {
        const rep = JSON.parse(readFileSync(r.report, 'utf8'));
        if ((rep.reps?.total ?? 0) === 0) continue;
        mkdirSync(path.join(dir, 'phantom'), { recursive: true });
        writeFileSync(
          path.join(dir, 'phantom', `${p.id}.run-${r.n}.json`),
          readFileSync(r.lm, 'utf8')
        );
      }
    }
    const m = median(runs, (r) => r.key);
    if (m === null) continue;
    const doc = JSON.parse(readFileSync(runs[m]!.lm, 'utf8'));
    doc.meta = {
      ...doc.meta,
      replayRun: runs[m]!.n,
      runsWithExport: runs.length,
      // R10: one hash per run, in run order (identical = deterministic).
      runHashes: runs.map((r) =>
        framesHash(JSON.parse(readFileSync(r.lm, 'utf8')))
      ),
    };
    writeFileSync(path.join(outDir, `${p.id}.json`), JSON.stringify(doc));
  }
  for (const r of runDirs) {
    for (const f of readdirSync(r.dir)) {
      if (/^landmarks-.+\.json$/.test(f)) rmSync(path.join(r.dir, f));
    }
  }
}

/** Run id → per-run frame hashes of the kept landmarks (any depth). */
export function readKeptHashes(dir: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (path.basename(d) === 'landmarks' && e.name.endsWith('.json')) {
        const doc = JSON.parse(readFileSync(full, 'utf8')) as {
          meta?: { runHashes?: string[] };
        };
        if (doc.meta?.runHashes) {
          out.set(e.name.replace(/\.json$/, ''), doc.meta.runHashes);
        }
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

/** Fixture files larger than this are gzipped (CLAUDE.md: no file > 5 MB). */
export const MAX_FIXTURE_BYTES = 5 * 1024 * 1024;

/**
 * One fixture per (clip, detector) from the kept landmarks under `dir`
 * (any depth: the aggregate job downloads every shard): the run id of the
 * clip's first planned exercise, in fixture time, next to the MediaPipe
 * fixture whose meta.source it copies.
 */
export function writeDetectorFixtures(
  dir: string,
  outRoot: string,
  commit?: string
): string[] {
  const plan = JSON.parse(
    readFileSync(path.join(dir, 'plan.json'), 'utf8')
  ) as PlannedClip[];
  const kept = new Map<string, string>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (path.basename(d) === 'landmarks' && e.name.endsWith('.json'))
        kept.set(e.name.replace(/\.json$/, ''), full);
    }
  };
  walk(dir);
  const fixtureDir = new Map<string, string>();
  const findFixtures = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) findFixtures(full);
      else if (e.name.endsWith('.labels.json'))
        fixtureDir.set(e.name.replace(/\.labels\.json$/, ''), d);
    }
  };
  findFixtures(path.join(ROOT, 'fixtures'));
  const written: string[] = [];
  const done = new Set<string>();
  for (const p of plan) {
    const detector = fixtureDetector(p);
    const key = `${p.clipId}\u0000${detector}`;
    if (done.has(key)) continue;
    const file = kept.get(p.id);
    const fdir = fixtureDir.get(p.clipId);
    if (!file || !fdir) continue;
    done.add(key);
    // R14 (holdout meter): a holdout clip has labels only, no MediaPipe
    // fixture; its meta then comes from the plan.
    const base = path.join(fdir, `${p.clipId}.landmarks.json`);
    const mpMeta = existsSync(base)
      ? JSON.parse(readFileSync(base, 'utf8')).meta
      : { exercise: path.basename(fdir), view: p.view, source: null };
    const doc = buildDetectorFixture(
      JSON.parse(readFileSync(file, 'utf8')),
      mpMeta,
      p,
      commit
    );
    const rel = path.relative(path.join(ROOT, 'fixtures'), fdir);
    const out = path.join(
      outRoot,
      rel,
      `${p.clipId}.${detector}.landmarks.json`
    );
    mkdirSync(path.dirname(out), { recursive: true });
    const text = JSON.stringify(doc) + '\n';
    if (Buffer.byteLength(text) > MAX_FIXTURE_BYTES) {
      writeFileSync(`${out}.gz`, gzipSync(text, { level: 9 }));
      written.push(`${out}.gz`);
    } else {
      writeFileSync(out, text);
      written.push(out);
    }
  }
  return written;
}

function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === 'plan' && a) {
    const cfg = readConfig();
    const plan = planClips(
      readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8'),
      clipInfos(cfg.split),
      cfg.shards,
      cfg.detectors,
      cfg.g6Levels,
      cfg.degradeProfiles
    );
    writeFileSync(a, JSON.stringify(plan, null, 2));
    process.stdout.write(clipsCacheKey(plan) + '\n');
    return;
  }
  if (cmd === 'plan-test-lab' && a) {
    const plan = testLabStagePlan(readConfig(), b || DEFAULT_STAGE);
    writeFileSync(a, JSON.stringify(plan, null, 2));
    process.stdout.write(clipsCacheKey(plan) + '\n');
    return;
  }
  if (cmd === 'loop-test-lab' && a) {
    const cfg = readConfig();
    if (!cfg.testLab) throw new Error('replay-clips.json has no testLab');
    writeFileSync(a, loopJson(stageOf(cfg.testLab, b || DEFAULT_STAGE)));
    return;
  }
  if (cmd === 'gradle-detectors') {
    // No stage: device-replay (`detectors`); a stage: that Test Lab stage.
    const cfg = readConfig();
    let ids: string[] = cfg.detectors ?? ['mp-full'];
    if (a) {
      if (!cfg.testLab) throw new Error('replay-clips.json has no testLab');
      const stage = stageOf(cfg.testLab, a);
      ids = [...stage.camera.map((x) => x.detector), ...stage.replay.detectors];
    }
    process.stdout.write(gradleDetectors(ids) + '\n');
    return;
  }
  if (cmd === 'test-lab-devices') {
    process.stdout.write((readConfig().testLab?.devices ?? '') + '\n');
    return;
  }
  if (cmd === 'bucket' && a) {
    const bucket = resultsBucket(readFileSync(a, 'utf8'));
    if (!bucket) {
      console.error(`no results bucket in ${a}`);
      process.exit(1);
    }
    process.stdout.write(bucket + '\n');
    return;
  }
  if (cmd === 'test-lab-report' && a && b) {
    const plan = JSON.parse(readFileSync(b, 'utf8')) as PlannedClip[];
    const lab = path.join(a, 'device-lab');
    const files = existsSync(lab) ? readdirSync(lab).sort() : [];
    const read = <T>(f: string): T | null => {
      try {
        return JSON.parse(readFileSync(path.join(lab, f), 'utf8')) as T;
      } catch {
        return null;
      }
    };
    const camera = files
      .filter((f) => /^camera-\d+-.+\.json$/.test(f))
      .sort((x, y) => Number(x.split('-')[1]) - Number(y.split('-')[1]))
      .map((f) => read<CameraSegmentFile>(f))
      .filter((x): x is CameraSegmentFile => x !== null);
    const replay = files
      .filter((f) => /^replay-.+\.json$/.test(f) && f !== 'replay-done.json')
      .map((f) => read<ReplayPerf>(f))
      .filter((x): x is ReplayPerf => x !== null && typeof x.perf === 'object');
    const expected = new Map<string, number>();
    for (const p of plan) {
      const d = p.detector ?? 'mlkit';
      expected.set(d, (expected.get(d) ?? 0) + 1);
    }
    process.stdout.write(
      deviceMarkdown(path.basename(a), camera, replay, expected)
    );
    // GPU candidates: landmarks against the CPU twin's emulator fixture
    // (ADR-0006 round 2, C1 of a GPU candidate).
    const drift: DriftRow[] = [];
    for (const p of plan) {
      const twin = p.detector.endsWith('-gpu')
        ? p.detector.slice(0, -'-gpu'.length)
        : null;
      if (!twin) continue;
      const ref = path.join(
        ROOT,
        'fixtures',
        p.exercise,
        `${p.clipId}.${twin}.landmarks.json.gz`
      );
      const cand = read<{ frames: DriftFrame[] }>(`landmarks-${p.id}.json`);
      if (!cand || !existsSync(ref)) {
        drift.push({
          clipId: p.clipId,
          detector: p.detector,
          twin,
          drift: null,
        });
        continue;
      }
      const refFrames = (
        JSON.parse(gunzipSync(readFileSync(ref)).toString('utf8')) as {
          frames: DriftFrame[];
        }
      ).frames;
      drift.push({
        clipId: p.clipId,
        detector: p.detector,
        twin,
        drift: landmarkDrift(cand.frames, refFrames),
      });
    }
    if (drift.length > 0) process.stdout.write(driftMarkdown(drift));
    return;
  }
  if (cmd === 'shard' && a && b && c) {
    const plan = JSON.parse(readFileSync(a, 'utf8')) as PlannedClip[];
    writeFileSync(
      c,
      JSON.stringify(
        plan.filter((p) => p.shard === Number(b)),
        null,
        2
      )
    );
    return;
  }
  if (cmd === 'manifest' && a && b) {
    const plan = JSON.parse(readFileSync(a, 'utf8')) as PlannedClip[];
    // Grouped by detector, so the app creates each detector once.
    const order = [...new Set(plan.map((p) => p.detector ?? 'mlkit'))];
    const clips = plan
      .map(({ id, exercise, file, detector, g6 }) => ({
        id,
        exercise,
        file,
        detector: detector ?? 'mlkit',
        ...(g6 ? { g6 } : {}),
      }))
      .sort((x, y) => order.indexOf(x.detector) - order.indexOf(y.detector));
    writeFileSync(b, JSON.stringify({ clips }));
    return;
  }
  // Test Lab: drop runs whose clip could not be prepared (source down).
  if (cmd === 'prune' && a && b) {
    const plan = JSON.parse(readFileSync(a, 'utf8')) as PlannedClip[];
    const present = new Set(
      readdirSync(b).filter((f) => statSync(path.join(b, f)).size > 0)
    );
    const { kept, dropped } = prunePlan(plan, present);
    if (kept.length === 0) throw new Error('no clip was prepared');
    writeFileSync(a, JSON.stringify(kept, null, 2));
    process.stdout.write(
      `kept ${kept.length}/${plan.length} runs; missing clips: ${dropped.join(', ') || 'none'}\n`
    );
    return;
  }
  if (cmd === 'keep-median' && a) {
    keepMedianLandmarks(a);
    return;
  }
  if (cmd === 'fixtures' && a && b) {
    writeDetectorFixtures(a, b, c);
    return;
  }
  if (cmd === 'table' && a) {
    const all = JSON.parse(
      readFileSync(path.join(a, 'plan.json'), 'utf8')
    ) as PlannedClip[];
    // G6 runs (R10) skip frames on purpose: their own table, no scores here
    // (G6 is scored offline on the committed fixtures, eval.ts --g6).
    // Degraded runs (R11 part D) are report only (tools/fixtures/degrade.ts).
    const plan = all.filter((p) => !p.g6 && !p.degrade);
    const g6 = all.filter((p) => p.g6);
    const degraded = all.filter((p) => p.degrade);
    // Test Lab replays once per phone: `table <dir> <commit> 1 <where>`.
    const runs = c ? Number(c) : readConfig().runs;
    const where = process.argv[6];
    const ids = new Set(plan.map((p) => p.clipId));
    const clips = new Map(
      loadClips(path.join(ROOT, 'fixtures'))
        .filter((x) => ids.has(x.id))
        .map((x) => [x.id, x])
    );
    const rows = compareReplay(
      plan,
      readRuns(a),
      clips,
      loadDefs(path.join(ROOT, 'content/exercises')),
      evaluateClip
    );
    process.stdout.write(replayMarkdown(rows, runs, b, where));
    writeFileSync(
      path.join(a, 'replay-rows.json'),
      JSON.stringify(
        rows.map((r) => ({
          id: r.plan.id,
          exercise: r.plan.exercise,
          view: r.plan.view,
          onSetup: r.onSetup,
          label: r.label,
          mediapipe: r.mediapipe,
          runs: r.runs.map((x) => x.result),
          median: r.median,
        })),
        null,
        1
      )
    );
    if (g6.length > 0) {
      const reports = readRuns(a);
      const hashes = readKeptHashes(a);
      process.stdout.write(g6Markdown(g6, reports, hashes, runs));
      if (g6Problems(g6, reports, hashes, runs).length > 0)
        process.exitCode = 1;
    }
    if (degraded.length > 0) {
      process.stdout.write(degradeRunsMarkdown(degraded, readRuns(a), runs));
    }
    if (pipelineProblems(rows, runs).length > 0) process.exitCode = 1;
    return;
  }
  console.error(
    'usage: replay.ts plan <out> | plan-test-lab <out> | shard <plan> <k> <out> | manifest <plan> <out> | table <dir> [commit] [runs] [where]'
  );
  process.exit(2);
}

if (require.main === module) main();
