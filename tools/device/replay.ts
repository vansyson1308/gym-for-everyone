/**
 * device-replay CLI (MT-3, docs/adr/0005-device-lab.md).
 *
 *   tsx tools/device/replay.ts plan <out.json>        clips + cache key (stdout)
 *   tsx tools/device/replay.ts manifest <plan> <out>   app manifest (no URLs)
 *   tsx tools/device/replay.ts table <reports-dir> [commit]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { loadClips, loadDefs } from '../fixtures/evalLib';
import {
  clipsCacheKey,
  compareReplay,
  planClips,
  replayMarkdown,
  type AppReplayReport,
  type PlannedClip,
} from './replayLib';

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'plan' && a) {
    const ids = JSON.parse(
      readFileSync(path.join(__dirname, 'replay-clips.json'), 'utf8')
    ).clips as string[];
    const plan = planClips(
      readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8'),
      ids
    );
    writeFileSync(a, JSON.stringify(plan, null, 2));
    process.stdout.write(clipsCacheKey(plan) + '\n');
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
    const reports = new Map<string, AppReplayReport>();
    for (const p of plan) {
      const f = path.join(a, `replay-${p.id}.json`);
      if (existsSync(f)) reports.set(p.id, JSON.parse(readFileSync(f, 'utf8')));
    }
    const ids = new Set(plan.map((p) => p.id));
    const clips = new Map(
      loadClips(path.join(ROOT, 'fixtures'))
        .filter((c) => ids.has(c.id))
        .map((c) => [c.id, c])
    );
    const rows = compareReplay(
      plan,
      reports,
      clips,
      loadDefs(path.join(ROOT, 'content/exercises'))
    );
    process.stdout.write(replayMarkdown(rows, b));
    if (
      rows.some(
        (r) =>
          r.report === null ||
          r.report.frames === 0 ||
          r.report.framesWithPose === 0
      )
    ) {
      process.exitCode = 1;
    }
    return;
  }
  console.error(
    'usage: replay.ts plan <out> | manifest <plan> <out> | table <dir> [commit]'
  );
  process.exit(2);
}

if (require.main === module) main();
