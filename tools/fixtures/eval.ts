/**
 * `yarn eval:fixtures`: runs every labelled fixture (and the synthetic clips)
 * through the TS core and prints per-exercise accuracy tables.
 *
 *   yarn eval:fixtures            # markdown tables
 *   yarn eval:fixtures --json     # per-clip results as JSON
 */
import * as path from 'node:path';
import {
  aggregate,
  evaluateAll,
  loadClips,
  loadDefs,
  toMarkdown,
  type ClipResult,
} from './evalLib';
import { syntheticClips } from './synthetic';

const ROOT = path.resolve(__dirname, '../..');

function main(argv: string[]): void {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const fileClips = loadClips(path.join(ROOT, 'fixtures'));
  const results: ClipResult[] = evaluateAll(
    [...fileClips, ...syntheticClips()],
    defs
  );
  if (argv.includes('--json')) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  const real = results.filter((r) => !r.synthetic);
  const synth = results.filter((r) => r.synthetic);
  const realClips = new Set(real.map((r) => r.clipId)).size;
  console.log(
    `## Fixture thật (${realClips} clip, ${real.length} lượt chấm)\n`
  );
  console.log(real.length ? toMarkdown(aggregate(real)) : '(chưa có)');
  console.log(
    `\n## Clip tổng hợp (${synth.length} lượt chấm, không đo độ chính xác thật)\n`
  );
  console.log(toMarkdown(aggregate(synth)));
  console.log('\n## Theo clip\n');
  console.log(
    '| Clip | Chấm như | Loại | Rep nhãn | Rep đếm (hợp lệ) | Giữ nhãn | Giữ đo | Lỗi nhãn trúng/sót | Lỗi phát hiện đúng/ảo |'
  );
  console.log(`|${'---|'.repeat(9)}`);
  for (const r of results) {
    const s = (x: number | null) => (x === null ? '—' : String(x));
    const sec = (x: number | null) =>
      x === null ? '—' : `${(x / 1000).toFixed(1)} s`;
    console.log(
      `| ${r.clipId} | ${r.exercise} | ${r.kind} | ${s(r.labelReps)} | ${r.mode === 'rep' ? `${r.predReps} (${r.predValidReps})` : '—'} | ${sec(r.labelHoldMs)} | ${sec(r.predHoldMs)} | ${r.faultHits}/${r.faultMisses} | ${r.faultTruePos}/${r.faultFalsePos} |`
    );
  }
}

if (require.main === module) main(process.argv.slice(2));
