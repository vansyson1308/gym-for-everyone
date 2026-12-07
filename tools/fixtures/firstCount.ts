/**
 * R10 reports of the set opening (QC-R09 "Quyết định PM" mục 2e), dev split
 * only:
 * - reps finished when the first count shows (`repsBeforeFirstCount`), per
 *   positive set (rep exercise on its camera setup): the engine's counted
 *   reps whose cycle ended by the first REP_DONE event (the dev labels have
 *   rep counts, not rep times; a rep the engine never counted is not in
 *   it); median and worst per exercise, at native rate and at 10 fps (G2
 *   cell, every seed);
 * - SIGNAL_TOO_NOISY on positive sets (a false alarm: it ends rep counting)
 *   at G1 (native), G2 (15 and 10 fps cells, every seed) and G5 σ 0.002
 *   (15 and 10 fps cells, every seed). Must be 0 everywhere on mp-full.
 *
 * Measurement only: run after the parameters are committed.
 *
 *   yarn tsx tools/fixtures/firstCount.ts [--detector mp-full] [--seeds 1-10]
 */
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  loadClips,
  loadDefs,
  readManifestViews,
  type Clip,
  type ClipResult,
} from './evalLib';
import { runCondition, type Condition } from './gates';
import { cellName } from './gatesReport';
import { DEFAULT_SEEDS, FPS_GRID, parseSeeds } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

const isPositiveSet = (r: ClipResult) =>
  r.onSetup === true && r.mode === 'rep' && r.kind !== 'negative';

export type FirstCountRow = {
  exercise: string;
  /** Sets with labelled rep times (runs, when several seeds are pooled). */
  sets: number;
  /** Sets where nothing was counted. */
  none: number;
  median: number | null;
  worst: number | null;
  worstClip: string | null;
};

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function firstCountRows(
  results: readonly ClipResult[]
): FirstCountRow[] {
  const by = new Map<string, ClipResult[]>();
  for (const r of results) {
    if (!isPositiveSet(r) || r.repsBeforeFirstCount === undefined) continue;
    by.set(r.exercise, [...(by.get(r.exercise) ?? []), r]);
  }
  return [...by.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([exercise, rs]) => {
      const vals = rs.flatMap((r) =>
        typeof r.repsBeforeFirstCount === 'number'
          ? [{ v: r.repsBeforeFirstCount, id: r.clipId }]
          : []
      );
      const worst = vals.reduce<{ v: number; id: string } | null>(
        (w, x) => (w === null || x.v > w.v ? x : w),
        null
      );
      return {
        exercise,
        sets: rs.length,
        none: rs.filter((r) => r.repsBeforeFirstCount === null).length,
        median: median(vals.map((x) => x.v)),
        worst: worst?.v ?? null,
        worstClip: worst?.id ?? null,
      };
    });
}

/** Positive sets that switched to timer mode: "clip exercise (n runs)". */
export function noisyPositives(
  runs: readonly (readonly ClipResult[])[]
): Map<string, number> {
  const out = new Map<string, number>();
  for (const results of runs) {
    for (const r of results) {
      if (r.kind === 'negative' || r.timerModeAt === undefined) continue;
      const k = `${r.clipId} ${r.exercise}`;
      out.set(k, (out.get(k) ?? 0) + 1);
    }
  }
  return out;
}

export function firstCountReport(
  label: string,
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  seeds: readonly number[] = DEFAULT_SEEDS
): { markdown: string; noisy: number } {
  const native = runCondition(clips, defs, views, {}, 0);
  const runsOf = (cond: Condition) =>
    seeds.map((s) => runCondition(clips, defs, views, cond, s));
  const g2Cells = ['15', '10'].flatMap((l) =>
    FPS_GRID[l]!.map((cell) => ({
      name: `G2 ${l} · ${cellName(cell)}`,
      cond: { cell } as Condition,
    }))
  );
  const g5Cells = ['15', '10'].flatMap((l) =>
    FPS_GRID[l]!.map((cell) => ({
      name: `G5 σ 0,002 · ${l} · ${cellName(cell)}`,
      cond: { cell, noise: { sigma: 0.002 } } as Condition,
    }))
  );
  const conditions = [
    { name: 'G1 tốc độ gốc', runs: [native] },
    ...[...g2Cells, ...g5Cells].map((c) => ({
      name: c.name,
      runs: runsOf(c.cond),
    })),
  ];
  const ten = conditions.find((c) => c.name.startsWith('G2 10 '))!;
  const out = [
    `### Mở set — ${label} (dev)`,
    '',
    'Số rep đã tập xong khi số đầu tiên hiện: rep do engine đếm có chu kỳ kết thúc trước hoặc đúng lúc sự kiện REP_DONE đầu tiên (nhãn dev chỉ có số rep, không có thời điểm rep), mỗi set dương đúng setup:',
    '',
    '| Bài | Set | Không đếm được rep nào | Tốc độ gốc: trung vị / xấu nhất (clip) | 10 khung/s, mọi seed: trung vị / xấu nhất (clip) |',
    '|---|---|---|---|---|',
  ];
  const nat = firstCountRows(native);
  const low = firstCountRows(ten.runs.flat());
  for (const r of nat) {
    const l = low.find((x) => x.exercise === r.exercise);
    out.push(
      `| ${r.exercise} | ${r.sets} | ${r.none} | ${r.median ?? '—'} / ${r.worst ?? '—'} (${r.worstClip ?? '—'}) | ${l?.median ?? '—'} / ${l?.worst ?? '—'} (${l?.worstClip ?? '—'}) |`
    );
  }
  out.push(
    '',
    'SIGNAL_TOO_NOISY trên set dương (báo động giả: tắt đếm rep). Phải bằng 0:',
    '',
    '| Điều kiện | Lượt chạy | Báo động giả | Clip (số lượt) |',
    '|---|---|---|---|'
  );
  let noisy = 0;
  for (const c of conditions) {
    const m = noisyPositives(c.runs);
    const n = [...m.values()].reduce((a, b) => a + b, 0);
    noisy += n;
    out.push(
      `| ${c.name} | ${c.runs.length} | ${n} | ${[...m].map(([k, v]) => `${k} (${v})`).join('; ') || '—'} |`
    );
  }
  out.push('');
  return { markdown: out.join('\n'), noisy };
}

function main(argv: string[]): void {
  const i = argv.indexOf('--detector');
  const detector = i >= 0 ? argv[i + 1]! : 'mp-full';
  const j = argv.indexOf('--seeds');
  const seeds = j >= 0 ? parseSeeds(argv[j + 1]!) : DEFAULT_SEEDS;
  const clips = loadClips(
    path.join(ROOT, 'fixtures'),
    detector === 'mediapipe' ? undefined : detector
  ).filter((c) => c.labels.split === 'dev');
  const r = firstCountReport(
    detector,
    clips,
    loadDefs(path.join(ROOT, 'content/exercises')),
    readManifestViews(path.join(ROOT, 'tools/fixtures/manifest.yaml')),
    seeds
  );
  process.stdout.write(r.markdown);
  if (r.noisy > 0) process.exitCode = 1;
}

if (require.main === module) main(process.argv.slice(2));
