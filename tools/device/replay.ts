/**
 * device-replay CLI (MT-3, docs/adr/0005-device-lab.md).
 *
 *   tsx tools/device/replay.ts plan <out.json>          every dev clip; prints the cache key
 *   tsx tools/device/replay.ts shard <plan> <k> <out>   the runs of shard k
 *   tsx tools/device/replay.ts manifest <plan> <out>    app manifest (no URLs)
 *   tsx tools/device/replay.ts table <dir> [commit]     <dir>/plan.json + run-<n>/replay-<id>.json folders below
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { evaluateClip, loadClips, loadDefs } from '../fixtures/evalLib';
import {
  clipsCacheKey,
  compareReplay,
  pipelineProblems,
  planClips,
  replayMarkdown,
  type AppReplayReport,
  type ClipInfo,
  type PlannedClip,
} from './replayLib';

const ROOT = path.resolve(__dirname, '../..');

type Config = { split: 'dev'; shards: number; runs: number };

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

function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === 'plan' && a) {
    const cfg = readConfig();
    const plan = planClips(
      readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8'),
      clipInfos(cfg.split),
      cfg.shards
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
    const clips = plan.map(({ id, exercise, file }) => ({
      id,
      exercise,
      file,
    }));
    writeFileSync(b, JSON.stringify({ clips }));
    return;
  }
  if (cmd === 'table' && a) {
    const plan = JSON.parse(
      readFileSync(path.join(a, 'plan.json'), 'utf8')
    ) as PlannedClip[];
    const runs = readConfig().runs;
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
    process.stdout.write(replayMarkdown(rows, runs, b));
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
    'usage: replay.ts plan <out> | shard <plan> <k> <out> | manifest <plan> <out> | table <dir> [commit]'
  );
  process.exit(2);
}

if (require.main === module) main();
