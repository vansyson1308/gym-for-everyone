/**
 * Markdown tables (Vietnamese) for the dev gates of ADR-0006 round 3:
 * G1 + leave-one-subject-out, G2 per fps level and f_min, G3, G5 noise grid.
 */
import type { ExerciseDef } from '@gfe/core';
import type { Clip } from './evalLib';
import {
  bySubject,
  fMin,
  g1Verdict,
  g2MinCoreP10,
  GATES,
  runCondition,
  runLevel,
  runSeeds,
  scoreRun,
  seedVerdict,
  type Condition,
  type LevelResult,
  type SeedSummary,
} from './gates';
import {
  AR1_RHO,
  DEFAULT_SEEDS,
  FPS_GRID,
  FPS_LEVELS,
  type Profile,
} from './simulate';

const sec = (ms: number | null) =>
  ms === null ? '—' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const pct = (x: number | null) =>
  x === null ? '—' : `${Math.round(100 * x)}%`;
const ok = (b: boolean) => (b ? '✓' : '✗');

export function cellName(c: { cameraFps: number; busyMs: number }): string {
  return `cam ${c.cameraFps}, L ${c.busyMs}`;
}

function missList(s: SeedSummary): string {
  const m = Object.entries(s.missCounts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, n]) => `${k.replace(/-side$/, '')} (${n})`);
  return m.length ? m.join('; ') : '—';
}

function phantomList(s: SeedSummary): string {
  const m = Object.entries(s.phantomClips).map(([k, n]) => `${k} ${n}`);
  return m.length ? m.join('; ') : '0';
}

/** One G5 cell's worst-case numbers (R14: "no cell worse than R13"). */
export type G5Cell = {
  noise: string;
  level: string;
  cell: string;
  coreP10: number;
  phantomMax: number;
  reportOnly: boolean;
};

export type GateReport = {
  markdown: string;
  g5Cells: G5Cell[];
  g1Pass: boolean;
  g2Pass: boolean;
  g3Pass: boolean;
  g5Pass: boolean;
  fMin: string | null;
};

/**
 * Every gate for one landmark source (`detector` label) and joint profile.
 * `levels`: the G2 levels to run (default all, f_min needs them all).
 */
export function gateReport(
  label: string,
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  opts: {
    profile?: Profile;
    seeds?: readonly number[];
    reportOnly?: boolean;
  } = {}
): GateReport {
  const seeds = opts.seeds ?? DEFAULT_SEEDS;
  const base: Condition = opts.profile ? { profile: opts.profile } : {};
  const out: string[] = [];
  const title = `${label}${opts.profile && opts.profile !== 'mediapipe' ? ` · hồ sơ ${opts.profile}` : ''}`;
  out.push(`### ${title}\n`);

  // G1: native rate, every frame.
  const native = runCondition(clips, defs, views, base, 0);
  const g1 = scoreRun(native);
  const g1v = g1Verdict(g1);
  const misses = Object.entries(g1.coreMisses)
    .map(([k, [l, p]]) => `${k.replace(/-side$/, '')} ${l}→${p}`)
    .join('; ');
  out.push(
    `**G1** (tốc độ gốc): lõi ${g1.coreExact}/${g1.coreRuns} (≥ ${GATES.g1CoreExact}) · sai số lõi ${g1.coreAbsError}/${g1.coreLabelReps} · rep ảo ${g1.phantomReps} · giữ lệch lớn nhất ${sec(g1.maxHoldErrorMs)} · bài sai số > 5%: ${g1.exercisesOver5pct.join(', ') || 'không'} · precision push-up ${g1.pushupTruePos}/${g1.pushupTruePos + g1.pushupFalsePos} · **${g1v.pass ? 'ĐẠT' : 'CHƯA ĐẠT'}**${g1v.why.length ? ` (${g1v.why.join('; ')})` : ''}`
  );
  out.push(`\nClip lõi sai ở tốc độ gốc: ${misses || 'không'}\n`);
  out.push('Theo người tập (nhóm lõi, tốc độ gốc):\n');
  out.push('| Người tập | Lõi đúng |');
  out.push('|---|---|');
  for (const [s, v] of bySubject(native)) {
    out.push(`| ${s} | ${v.exact}/${v.runs} |`);
  }

  // G2: fps levels, high to low, then f_min. Threshold from G1 (QC-R09).
  const g2Min = g2MinCoreP10(g1.coreExact);
  out.push(
    `\n**G2** (mô phỏng nhịp, ${seeds.length} seed, dao động ±20%; lõi p10 ≥ max(${GATES.g2CoreP10}; G1 − ${GATES.g2BelowG1}) = ${g2Min}, rep ảo và giữ theo seed xấu nhất):\n`
  );
  out.push(
    '| Mức | Cặp camera/L | Lõi từng seed | p10 | min | Rep ảo (xấu nhất) | Giữ lệch (xấu nhất) | Sai số lõi (p90) | Precision push-up | Đạt | Clip lõi sai (số seed) |'
  );
  out.push(`|${'---|'.repeat(11)}`);
  const levels: LevelResult[] = [];
  for (const level of FPS_LEVELS) {
    const r = runLevel(clips, defs, views, level, base, g2Min, seeds);
    levels.push(r);
    for (const c of r.cells) {
      const s = c.summary;
      out.push(
        `| ${level} | ${cellName(c.cell)} | ${s.coreExactBySeed.join(' ')} | ${s.coreP10} | ${s.coreMin} | ${phantomList(s)} | ${sec(s.maxHoldErrorMs)} | ${s.absErrorP90}/${s.coreLabelReps} | ${s.pushupTruePos}/${s.pushupTruePos + s.pushupFalsePos} | ${ok(c.verdict.pass)} | ${missList(s)} |`
      );
    }
  }
  const g2Levels = levels.filter((l) => l.level === '15' || l.level === '10');
  const g2Pass = g2Levels.every((l) => l.pass);
  const fmin = fMin(levels);
  out.push(
    `\nG2 (15 và 10 khung/s): **${g2Pass ? 'ĐẠT' : 'CHƯA ĐẠT'}** · mức đạt: ${levels.map((l) => `${l.level} ${ok(l.pass)}`).join(', ')} · **f_min = ${fmin ?? 'không có'}**`
  );

  // G3: push-up precision at native rate and at 10 fps (pooled seeds).
  const ten = levels.find((l) => l.level === '10')!;
  const pTen = ten.cells.map((c) => c.summary.pushupPrecision);
  const pNative =
    g1.pushupTruePos + g1.pushupFalsePos
      ? g1.pushupTruePos / (g1.pushupTruePos + g1.pushupFalsePos)
      : null;
  const g3Pass =
    pNative !== null &&
    pNative >= GATES.g3Precision &&
    pTen.every((p) => p !== null && p >= GATES.g3Precision);
  out.push(
    `\n**G3** (precision lỗi push-up ≥ 80%): tốc độ gốc ${pct(pNative)} · 10 khung/s ${pTen.map(pct).join(', ')} (gộp ${seeds.length} seed) · **${g3Pass ? 'ĐẠT' : 'CHƯA ĐẠT'}**`
  );

  // G5: noise grid.
  out.push(
    `\n**G5** (nhiễu, ${seeds.length} seed; mọi ô 0 rep ảo và lõi p10 ≥ ${GATES.g5CoreP10}):\n`
  );
  out.push(
    '| Nhiễu | Mức | Cặp camera/L | Lõi từng seed | p10 | Rep ảo (xấu nhất) | Giữ lệch (xấu nhất) | Đạt | Ghi chú |'
  );
  out.push(`|${'---|'.repeat(9)}`);
  let g5Pass = true;
  const g5Cells: G5Cell[] = [];
  const noises: Array<{
    name: string;
    sigma: number;
    rho?: number;
    only: boolean;
  }> = [
    { name: 'σ 0,002', sigma: 0.002, only: false },
    { name: 'σ 0,004', sigma: 0.004, only: false },
  ];
  if (!opts.reportOnly) {
    noises.push(
      {
        name: `AR(1) ρ ${String(AR1_RHO).replace('.', ',')}, σ 0,004`,
        sigma: 0.004,
        rho: AR1_RHO,
        only: true,
      },
      { name: 'σ 0,006', sigma: 0.006, only: true }
    );
  }
  for (const n of noises) {
    for (const level of ['15', '10']) {
      for (const cell of FPS_GRID[level]!) {
        const s = runSeeds(
          clips,
          defs,
          views,
          { ...base, cell, noise: { sigma: n.sigma, rho: n.rho } },
          seeds
        );
        const v = seedVerdict(s, GATES.g5CoreP10, false);
        if (!n.only) g5Pass = g5Pass && v.pass;
        g5Cells.push({
          noise: n.name,
          level,
          cell: cellName(cell),
          coreP10: s.coreP10,
          phantomMax: s.phantomMax,
          reportOnly: n.only,
        });
        out.push(
          `| ${n.name} | ${level} | ${cellName(cell)} | ${s.coreExactBySeed.join(' ')} | ${s.coreP10} | ${phantomList(s)} | ${sec(s.maxHoldErrorMs)} | ${n.only ? `(${ok(v.pass)})` : ok(v.pass)} | ${n.only ? 'chỉ báo cáo' : ''} |`
        );
      }
    }
  }
  out.push(
    `\nG5: **${g5Pass ? 'ĐẠT' : 'CHƯA ĐẠT'}** (không tính ô chỉ báo cáo)\n`
  );
  return {
    markdown: out.join('\n'),
    g5Cells,
    g1Pass: g1v.pass,
    g2Pass,
    g3Pass,
    g5Pass,
    fMin: fmin,
  };
}
