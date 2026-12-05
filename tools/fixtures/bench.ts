/**
 * `yarn bench:core`: time ExerciseEngine.process() per frame on every real
 * fixture (M1-8: < 2 ms per frame on Node). Prints numbers only; the exit
 * code is always 0 so CI shows the figures without failing the job.
 *
 *   yarn bench:core               # 5 timed passes after 1 warm-up pass
 *   yarn bench:core --passes 20
 */
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ExerciseEngine } from '@gfe/core';
import { loadClips, loadDefs, type Clip } from './evalLib';

const ROOT = path.resolve(__dirname, '../..');
export const M1_8_MAX_MS_PER_FRAME = 2;

export type BenchResult = {
  frames: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
};

const quantile = (sorted: readonly number[], q: number) =>
  sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!
    : 0;

/** Times every frame of every (clip, exercise) run, `passes` times. */
export function benchClips(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, import('@gfe/core').ExerciseDef>,
  passes: number,
  warmup = 1
): BenchResult {
  const times: number[] = [];
  for (let pass = 0; pass < warmup + passes; pass++) {
    for (const clip of clips) {
      for (const ev of clip.labels.evaluate) {
        const def = defs.get(ev.exercise);
        if (!def) continue;
        const engine = new ExerciseEngine(def);
        for (const f of clip.frames) {
          const t0 = performance.now();
          engine.process(f);
          const dt = performance.now() - t0;
          if (pass >= warmup) times.push(dt);
        }
      }
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  const sum = times.reduce((s, x) => s + x, 0);
  return {
    frames: times.length,
    meanMs: times.length ? sum / times.length : 0,
    p50Ms: quantile(sorted, 0.5),
    p95Ms: quantile(sorted, 0.95),
    p99Ms: quantile(sorted, 0.99),
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function main(argv: string[]): void {
  const i = argv.indexOf('--passes');
  const passes = i >= 0 ? Math.max(1, Number(argv[i + 1]) || 5) : 5;
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clips = loadClips(path.join(ROOT, 'fixtures')).filter(
    (c) => !c.synthetic
  );
  const r = benchClips(clips, defs, passes);
  const ms = (x: number) => `${x.toFixed(4)} ms`;
  const cpu = os.cpus()[0]?.model.trim() ?? 'unknown CPU';
  console.log('## Benchmark TS core (`yarn bench:core`)\n');
  console.log(
    `Node ${process.version} · ${cpu} · ${os.cpus().length} vCPU · ${clips.length} clip × ${passes} lượt (sau 1 lượt khởi động)\n`
  );
  console.log('| Frame đo | TB | p50 | p95 | p99 | Lớn nhất |');
  console.log('|---|---|---|---|---|---|');
  console.log(
    `| ${r.frames} | ${ms(r.meanMs)} | ${ms(r.p50Ms)} | ${ms(r.p95Ms)} | ${ms(r.p99Ms)} | ${ms(r.maxMs)} |`
  );
  const ok = r.p99Ms < M1_8_MAX_MS_PER_FRAME;
  console.log(
    `\n**M1-8:** p99 ${ms(r.p99Ms)} (< ${M1_8_MAX_MS_PER_FRAME} ms) · ${ok ? '**ĐẠT**' : '**CHƯA ĐẠT**'}`
  );
}

if (require.main === module) main(process.argv.slice(2));
