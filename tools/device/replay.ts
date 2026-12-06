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
import { gzipSync } from 'node:zlib';
import * as path from 'node:path';
import { evaluateClip, loadClips, loadDefs } from '../fixtures/evalLib';
import {
  buildDetectorFixture,
  clipsCacheKey,
  median,
  medianKey,
  compareReplay,
  pipelineProblems,
  planClips,
  replayMarkdown,
  testLabPlan,
  prunePlan,
  type AppReplayReport,
  type ClipInfo,
  type PlannedClip,
} from './replayLib';

const ROOT = path.resolve(__dirname, '../..');

type Config = {
  split: 'dev';
  shards: number;
  runs: number;
  /** ADR-0006 candidates replayed (R07); default ML Kit only. */
  detectors?: string[];
  /** Real-phone subset (test-lab.yml): clips and exercises, all detectors. */
  testLab?: { clips: string[]; exercises: string[] };
};

export function readConfig(): Config {
  return JSON.parse(
    readFileSync(path.join(__dirname, 'replay-clips.json'), 'utf8')
  ) as Config;
}

/** Every scored, real clip of the split, with its windowed length. */
export function clipInfos(split: string): ClipInfo[] {
  return loadClips(path.join(ROOT, 'fixtures'))
    .filter((c) => !c.synthetic && c.labels.split === split)
    .map((c) => ({
      id: c.id,
      window: c.labels.window,
      durationMs: c.frames.length
        ? c.frames[c.frames.length - 1]!.t - c.frames[0]!.t
        : 0,
      exercises: c.labels.evaluate.map((e) => e.exercise),
    }));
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
    const m = median(runs, (r) => r.key);
    if (m === null) continue;
    const doc = JSON.parse(readFileSync(runs[m]!.lm, 'utf8'));
    doc.meta = {
      ...doc.meta,
      replayRun: runs[m]!.n,
      runsWithExport: runs.length,
    };
    writeFileSync(path.join(outDir, `${p.id}.json`), JSON.stringify(doc));
  }
  for (const r of runDirs) {
    for (const f of readdirSync(r.dir)) {
      if (/^landmarks-.+\.json$/.test(f)) rmSync(path.join(r.dir, f));
    }
  }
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
    const detector = p.detector ?? 'mlkit';
    const key = `${p.clipId}\u0000${detector}`;
    if (done.has(key)) continue;
    const file = kept.get(p.id);
    const fdir = fixtureDir.get(p.clipId);
    if (!file || !fdir) continue;
    done.add(key);
    const mp = JSON.parse(
      readFileSync(path.join(fdir, `${p.clipId}.landmarks.json`), 'utf8')
    );
    const doc = buildDetectorFixture(
      JSON.parse(readFileSync(file, 'utf8')),
      mp.meta,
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
      cfg.detectors
    );
    writeFileSync(a, JSON.stringify(plan, null, 2));
    process.stdout.write(clipsCacheKey(plan) + '\n');
    return;
  }
  if (cmd === 'plan-test-lab' && a) {
    const cfg = readConfig();
    if (!cfg.testLab) throw new Error('replay-clips.json has no testLab');
    const plan = testLabPlan(
      planClips(
        readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8'),
        clipInfos(cfg.split),
        1,
        cfg.detectors
      ),
      cfg.testLab.clips,
      cfg.testLab.exercises
    );
    writeFileSync(a, JSON.stringify(plan, null, 2));
    process.stdout.write(clipsCacheKey(plan) + '\n');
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
      .map(({ id, exercise, file, detector }) => ({
        id,
        exercise,
        file,
        detector: detector ?? 'mlkit',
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
    const plan = JSON.parse(
      readFileSync(path.join(a, 'plan.json'), 'utf8')
    ) as PlannedClip[];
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
    if (pipelineProblems(rows, runs).length > 0) process.exitCode = 1;
    return;
  }
  console.error(
    'usage: replay.ts plan <out> | plan-test-lab <out> | shard <plan> <k> <out> | manifest <plan> <out> | table <dir> [commit] [runs] [where]'
  );
  process.exit(2);
}

if (require.main === module) main();
