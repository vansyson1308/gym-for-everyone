/**
 * Knee exercise report of one landmark clip (R16, ADR-0025):
 *
 *   yarn tsx tools/fixtures/knee.ts <landmarks.json[.gz]> <exercise-id> [--trace-hz 5] [--json out.json] [--labels x.labels.json]
 *
 * Prints markdown (reps counted by the engine, per-rep FPPA per leg / knee
 * flexion / trunk lean, set summary), then the raw mid-hip vertical trace
 * between `BEGIN HIP TRACE <id>` and `END HIP TRACE <id>` (one
 * `seconds y` pair per line, y grows downwards), so the reps can be counted
 * independently of the engine. Used by .github/workflows/knee-demo.yml.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import { loadDefs, readJsonMaybeGz } from './evalLib';
import { hipTrace, hipTraceText, kneeMarkdown, runKneeClip } from './kneeLib';

const ROOT = path.resolve(__dirname, '../..');

function main(argv: string[]): void {
  const [file, exercise] = argv;
  const opt = (k: string) => {
    const i = argv.indexOf(k);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (!file || !exercise) {
    console.error(
      'usage: knee.ts <landmarks.json[.gz]> <exercise-id> [--trace-hz 5] [--json out.json] [--labels x.labels.json]'
    );
    process.exit(2);
  }
  const def = loadDefs(path.join(ROOT, 'content/exercises')).get(exercise);
  if (!def) throw new Error(`unknown exercise ${exercise}`);
  const doc = readJsonMaybeGz(file) as {
    meta?: { id?: string; fps?: number };
    frames: PoseFrame[];
  };
  const id = doc.meta?.id ?? path.basename(file);
  const r = runKneeClip(doc.frames, def);
  console.log(kneeMarkdown(id, r));
  const labels = opt('--labels');
  if (labels) {
    const l = JSON.parse(readFileSync(labels, 'utf8')) as {
      evaluate: Array<{ exercise: string; reps: number | null }>;
      labeledBy?: string;
    };
    const want = l.evaluate.find((e) => e.exercise === exercise)?.reps;
    console.log(
      `Nhãn: **${want ?? '—'}** rep (${l.labeledBy ?? '—'}) · app đếm **${r.reps}**`,
      ''
    );
  }
  const hz = Number(opt('--trace-hz') ?? 5);
  console.log(`BEGIN HIP TRACE ${id} (${hz} Hz, seconds mid_hip_y)`);
  console.log(hipTraceText(hipTrace(doc.frames, hz)));
  console.log(`END HIP TRACE ${id}`);
  const out = opt('--json');
  if (out) writeFileSync(out, JSON.stringify({ id, exercise, ...r }, null, 1));
}

main(process.argv.slice(2));
