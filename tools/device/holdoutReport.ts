/**
 * Holdout meter report (R14 part C, QC-R13 contract; MILESTONES M1-6, M1-7,
 * M1-9). Scores the app's replays of the holdout clips, generation A (cut in
 * the pinned image) and generation B (cut again by the runner's ffmpeg), and
 * runs the seeded simulations on their landmarks.
 *
 *   yarn tsx tools/device/holdoutReport.ts <plan.json> <genA dir> <genB dir> \
 *     <fixtures A> <fixtures B> <holdout version> [holdout sha] [engine sha]
 *
 * <holdout version>: the sealed set measured (v3, v4, …, R17), named in the
 * report's headers.
 * <genX dir>: the shard outputs (run-<n>/replay-*.json at any depth);
 * <fixtures X>: replay.ts fixtures of that generation with the holdout
 * labels copied next to them.
 *
 * Rules written before any holdout number (docs/TESTING.md "Máy đo holdout"):
 * - in view = the label's `inView` (else the manifest view is on the
 *   exercise's setup); only in-view clips enter the M1-6 thresholds;
 * - counts: per generation the median of its runs; a clip counts right when
 *   the count is `reps` or in `repsAlt`; the strict result accepts `reps`
 *   only; each threshold takes the worse generation;
 * - phantom reps and hold error: the worst run of all runs of both
 *   generations;
 * - a clip with no run in a generation counts wrong there.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  faultGate,
  isOnSetup,
  loadClips,
  loadDefs,
  M1_6,
  M1_7,
  readManifestViews,
  scoreClip,
  setStrictReps,
  type ClipLabels,
  type ClipResult,
} from '../fixtures/evalLib';
import { gateReport } from '../fixtures/gatesReport';
import { readRuns } from './replay';
import {
  median,
  medianKey,
  predictionOf,
  type AppReplayReport,
  type PlannedClip,
} from './replayLib';
import { checkHoldoutVersion, readLabels } from './holdout';

const ROOT = path.resolve(__dirname, '../..');
export const CORE_REP = ['squat', 'pushup'];
export const CORE_HOLD = ['plank'];
const CORE = [...CORE_REP, ...CORE_HOLD];
export const GENERATIONS = ['A', 'B'] as const;
export type Gen = (typeof GENERATIONS)[number];

/** The view a clip is scored in: `inView` decides when the label has it. */
export function scoredView(
  labels: Pick<ClipLabels, 'inView'>,
  def: ExerciseDef,
  manifestView: string | null
): string | null {
  if (labels.inView === true) return def.camera.view;
  if (labels.inView === false) return 'off-view';
  return manifestView;
}

export type HoldoutRow = {
  clipId: string;
  exercise: string;
  kind: string;
  mode: 'rep' | 'hold';
  inView: boolean;
  core: boolean;
  ambiguous: boolean;
  squatLike: boolean;
  /** Per generation: every run's result (run order) and the median run's. */
  gens: Record<Gen, { runs: ClipResult[]; median: ClipResult | null }>;
};

/** One row per planned (clip, exercise) of the clean runs. */
export function holdoutRows(
  plan: readonly PlannedClip[],
  reports: Record<Gen, Map<string, AppReplayReport[]>>,
  labels: ReadonlyMap<string, ClipLabels>,
  defs: ReadonlyMap<string, ExerciseDef>
): HoldoutRow[] {
  const rows: HoldoutRow[] = [];
  for (const p of plan.filter((x) => !x.g6 && !x.degrade)) {
    const l = labels.get(p.clipId);
    const def = defs.get(p.exercise);
    const ev = l?.evaluate.find((e) => e.exercise === p.exercise);
    if (!l || !def || !ev) continue;
    const view = scoredView(l, def, p.view);
    const stub = { id: l.id, synthetic: false, labels: l };
    const gens = {} as HoldoutRow['gens'];
    for (const g of GENERATIONS) {
      const rs = reports[g].get(p.id) ?? [];
      const runs = rs.map((r) =>
        scoreClip(stub, ev, def, view, predictionOf(r, p.offsetMs))
      );
      const m = median(rs, medianKey);
      gens[g] = { runs, median: m === null ? null : runs[m]! };
    }
    rows.push({
      clipId: p.clipId,
      exercise: p.exercise,
      kind: ev.kind,
      mode: def.mode,
      inView: isOnSetup(def, view),
      core: CORE.includes(p.exercise),
      ambiguous: (ev.repsAlt?.length ?? 0) > 0,
      squatLike: l.squatLike === true,
      gens,
    });
  }
  return rows;
}

const exact = (r: ClipResult | null) =>
  r !== null && r.labelReps !== null && r.predReps === r.labelReps;
const absErr = (r: ClipResult | null, label: number) =>
  r === null ? label : Math.abs(r.predReps - (r.labelReps ?? 0));
const allRuns = (row: HoldoutRow) =>
  GENERATIONS.flatMap((g) => row.gens[g].runs);

export type GenCounts = {
  clips: number;
  exact: number;
  labelReps: number;
  absError: number;
  missing: number;
};

/** Rep clips (not negative) of one generation, median runs. */
export function genCounts(rows: readonly HoldoutRow[], g: Gen): GenCounts {
  const rep = rows.filter((r) => r.mode === 'rep' && r.kind !== 'negative');
  let labelReps = 0;
  let absError = 0;
  for (const r of rep) {
    const m = r.gens[g].median;
    const label = m?.labelReps ?? labelOf(r);
    labelReps += label;
    absError += absErr(m, label);
  }
  return {
    clips: rep.length,
    exact: rep.filter((r) => exact(r.gens[g].median)).length,
    labelReps,
    absError,
    missing: rep.filter((r) => r.gens[g].median === null).length,
  };
}

/** The `reps` label of a row that has no run (strict label). */
function labelOf(r: HoldoutRow): number {
  for (const g of GENERATIONS)
    for (const x of r.gens[g].runs)
      if (x.labelReps !== null) return x.labelReps;
  return 0;
}

/** Worst phantom reps of a negative row over every run of both generations. */
export const worstPhantom = (row: HoldoutRow) =>
  Math.max(0, ...allRuns(row).map((r) => r.predReps));

/** Worst |hold error| of a hold row over every run (null: no run). */
export function worstHoldErrorMs(row: HoldoutRow): number | null {
  const e = allRuns(row).map((r) =>
    Math.abs((r.predHoldMs ?? 0) - (r.labelHoldMs ?? 0))
  );
  return e.length ? Math.max(...e) : null;
}

export type ExerciseVerdict = {
  exercise: string;
  perGen: Record<Gen, GenCounts>;
  /** Worse generation's exact share and error share. */
  exactShare: number | null;
  errorShare: number | null;
  phantom: number;
  negatives: number;
  holdWorstMs: number | null;
  pass: boolean;
};

/** M1-6 of one core exercise on the in-view rows (and its negatives). */
export function exerciseVerdict(
  rows: readonly HoldoutRow[],
  exercise: string
): ExerciseVerdict {
  const mine = rows.filter((r) => r.exercise === exercise);
  const scored = mine.filter((r) => r.inView && r.kind !== 'negative');
  const negs = mine.filter((r) => r.kind === 'negative' && r.mode === 'rep');
  const perGen = {} as Record<Gen, GenCounts>;
  for (const g of GENERATIONS) perGen[g] = genCounts(scored, g);
  const shares = GENERATIONS.map((g) => perGen[g]);
  const exactShare = shares.every((c) => c.clips > 0)
    ? Math.min(...shares.map((c) => c.exact / c.clips))
    : null;
  const errorShare = shares.every((c) => c.labelReps > 0)
    ? Math.max(...shares.map((c) => c.absError / c.labelReps))
    : null;
  const phantom = negs.reduce((s, r) => s + worstPhantom(r), 0);
  const holds = scored
    .filter((r) => r.mode === 'hold')
    .map(worstHoldErrorMs)
    .filter((x): x is number => x !== null);
  const holdWorstMs = holds.length ? Math.max(...holds) : null;
  const isHold = CORE_HOLD.includes(exercise);
  const pass = isHold
    ? holdWorstMs !== null &&
      holdWorstMs <= M1_6.maxHoldErrorMs &&
      scored.every((r) => worstHoldErrorMs(r) !== null)
    : errorShare !== null && errorShare <= M1_6.absErrorRatio && phantom === 0;
  return {
    exercise,
    perGen,
    exactShare,
    errorShare,
    phantom,
    negatives: negs.length,
    holdWorstMs,
    pass,
  };
}

const pct = (x: number | null) =>
  x === null ? '–' : `${(100 * x).toFixed(1).replace('.', ',')}%`;
const sec = (ms: number | null) =>
  ms === null ? '–' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
const ok = (b: boolean) => (b ? 'ĐẠT' : 'CHƯA ĐẠT');

/** Count tables and M1-6/M1-7 verdicts from the app's replays. */
export function holdoutMarkdown(
  rows: readonly HoldoutRow[],
  strictRows: readonly HoldoutRow[]
): string {
  const out: string[] = [];
  const inCore = rows.filter(
    (r) => r.inView && r.core && r.kind !== 'negative'
  );
  const ambiguous = inCore.filter((r) => r.ambiguous).length;
  out.push('## Tốc độ gốc (app phát lại trên máy ảo)\n');
  out.push(
    `Clip × bài: ${rows.length} · đúng góc, nhóm lõi: ${inCore.length} · clip mơ hồ (có \`repsAlt\`) trong nhóm đó: ${ambiguous}\n`
  );
  // M1-6 per core exercise.
  out.push('### Bảng 1. Đúng góc, nhóm lõi (ngưỡng M1-6)\n');
  out.push(
    '| Bài | Clip đúng A | Clip đúng B | Clip đúng (chỉ `reps`) A / B | Sai số A | Sai số B | Rep ảo (xấu nhất, clip âm) | Giữ lệch (xấu nhất) | M1-6 từng bài |'
  );
  out.push(`|${'---|'.repeat(9)}`);
  const verdicts = CORE.map((e) => exerciseVerdict(rows, e));
  const strict = CORE.map((e) => exerciseVerdict(strictRows, e));
  for (const [i, v] of verdicts.entries()) {
    const s = strict[i]!;
    const a = v.perGen.A;
    const b = v.perGen.B;
    const hold = CORE_HOLD.includes(v.exercise);
    out.push(
      `| ${v.exercise} | ${hold ? '–' : `${a.exact}/${a.clips}`} | ${hold ? '–' : `${b.exact}/${b.clips}`} | ${hold ? '–' : `${s.perGen.A.exact}/${s.perGen.A.clips} / ${s.perGen.B.exact}/${s.perGen.B.clips}`} | ${hold ? '–' : `${a.absError}/${a.labelReps}`} | ${hold ? '–' : `${b.absError}/${b.labelReps}`} | ${hold ? '–' : `${v.phantom} trên ${v.negatives} clip`} | ${sec(v.holdWorstMs)} | **${ok(v.pass)}** |`
    );
  }
  const repRows = inCore.filter((r) => r.mode === 'rep');
  const groupShare = (rs: readonly HoldoutRow[]) =>
    Math.min(
      ...GENERATIONS.map((g) =>
        rs.length ? genCounts(rs, g).exact / genCounts(rs, g).clips : 0
      )
    );
  const share = groupShare(repRows);
  const strictShare = groupShare(
    strictRows.filter(
      (r) => r.inView && r.core && r.kind !== 'negative' && r.mode === 'rep'
    )
  );
  const groupPass =
    repRows.length > 0 &&
    share >= M1_6.exactClipRatio &&
    verdicts.every((v) => v.pass);
  out.push(
    `\nNhóm lõi gộp (squat + push-up, thế hệ kém hơn): clip đúng ${pct(share)} (≥ ${pct(M1_6.exactClipRatio)}) · chỉ \`reps\`: ${pct(strictShare)} · từng bài như bảng trên → **M1-6 nhóm lõi: ${ok(groupPass)}**\n`
  );
  // M1-7 push-up.
  out.push('### Bảng 2. Lỗi form push-up (M1-7, đúng góc, lần trung vị)\n');
  out.push('| Thế hệ | Precision | Recall | Nhãn "nhẹ" (báo riêng) | Đạt |');
  out.push('|---|---|---|---|---|');
  let m17 = true;
  for (const g of GENERATIONS) {
    const res = inCore
      .filter((r) => r.exercise === 'pushup')
      .map((r) => r.gens[g].median)
      .filter((x): x is ClipResult => x !== null);
    const f = faultGate(res);
    const pass =
      f.precision !== null &&
      f.recall !== null &&
      f.precision >= M1_7.precision &&
      f.recall >= M1_7.recall;
    m17 = m17 && pass;
    out.push(
      `| ${g} | ${pct(f.precision)} (${f.truePos}/${f.truePos + f.falsePos}) | ${pct(f.recall)} (${f.hits}/${f.labels}) | ${f.mildHits}/${f.mildLabels} | ${ok(pass)} |`
    );
  }
  out.push(`\n**M1-7 push-up (cả hai thế hệ): ${ok(m17)}**\n`);
  // Other tables: report only.
  const table = (title: string, rs: readonly HoldoutRow[]) => {
    out.push(`### ${title}\n`);
    if (rs.length === 0) {
      out.push('Không có clip.\n');
      return;
    }
    out.push(
      '| Bài | Clip | Clip đúng A | Clip đúng B | Sai số A | Sai số B | Giữ lệch (xấu nhất) |'
    );
    out.push(`|${'---|'.repeat(7)}`);
    for (const ex of [...new Set(rs.map((r) => r.exercise))].sort()) {
      const mine = rs.filter((r) => r.exercise === ex);
      const a = genCounts(mine, 'A');
      const b = genCounts(mine, 'B');
      const holds = mine
        .filter((r) => r.mode === 'hold')
        .map(worstHoldErrorMs)
        .filter((x): x is number => x !== null);
      out.push(
        `| ${ex} | ${mine.length} | ${a.exact}/${a.clips} | ${b.exact}/${b.clips} | ${a.absError}/${a.labelReps} | ${b.absError}/${b.labelReps} | ${sec(holds.length ? Math.max(...holds) : null)} |`
      );
    }
    out.push('');
  };
  table(
    'Bảng 3. Lệch góc (báo cáo riêng, không vào ngưỡng)',
    rows.filter((r) => !r.inView && r.kind !== 'negative')
  );
  table(
    'Bảng 4. Đúng góc, ngoài nhóm lõi',
    rows.filter((r) => r.inView && !r.core && r.kind !== 'negative')
  );
  out.push('### Bảng 5. Clip âm (rep ảo: lần xấu nhất của cả hai thế hệ)\n');
  const negs = rows.filter((r) => r.kind === 'negative');
  if (negs.length === 0) out.push('Không có clip.\n');
  else {
    out.push(
      '| Bài chấm | Clip | Clip có rep ảo | Rep ảo | Trong đó `squatLike` |'
    );
    out.push('|---|---|---|---|---|');
    for (const ex of [...new Set(negs.map((r) => r.exercise))].sort()) {
      const mine = negs.filter((r) => r.exercise === ex);
      const bad = mine.filter((r) => worstPhantom(r) > 0);
      out.push(
        `| ${ex} | ${mine.length} | ${bad.length} | ${bad.reduce((s, r) => s + worstPhantom(r), 0)} | ${bad.filter((r) => r.squatLike).length}/${mine.filter((r) => r.squatLike).length} |`
      );
    }
    out.push('');
  }
  const missing = rows.filter((r) =>
    GENERATIONS.some((g) => r.gens[g].runs.length === 0)
  ).length;
  const runCounts = [
    ...new Set(
      rows.flatMap((r) => GENERATIONS.map((g) => r.gens[g].runs.length))
    ),
  ].sort();
  out.push(
    `Số lần chạy mỗi clip mỗi thế hệ: ${runCounts.join(', ')} · clip thiếu lần chạy ở ít nhất một thế hệ: ${missing}\n`
  );
  return out.join('\n');
}

/** Runs `f` with strict scoring (only `reps` accepted). */
export function withStrict<T>(f: () => T): T {
  const was = setStrictReps(true);
  try {
    return f();
  } finally {
    setStrictReps(was);
  }
}

/** Degraded replays (report only): core in-view counts and phantom reps. */
export function degradedMarkdown(
  plan: readonly PlannedClip[],
  reports: Record<Gen, Map<string, AppReplayReport[]>>,
  labels: ReadonlyMap<string, ClipLabels>,
  defs: ReadonlyMap<string, ExerciseDef>
): string {
  const deg = plan.filter((p) => p.degrade);
  const out = ['## Ba hồ sơ suy giảm (chỉ báo cáo)\n'];
  if (deg.length === 0) return out.concat('Không có lần chạy.\n').join('\n');
  out.push(
    '| Hồ sơ | Thế hệ | Lõi đúng góc đúng (trung vị) | Rep ảo (xấu nhất) | Lần chạy thiếu |'
  );
  out.push('|---|---|---|---|---|');
  for (const profile of [...new Set(deg.map((p) => p.degrade!.profile))]) {
    for (const g of GENERATIONS) {
      let right = 0;
      let total = 0;
      let phantom = 0;
      let missing = 0;
      for (const p of deg.filter((x) => x.degrade!.profile === profile)) {
        const l = labels.get(p.clipId);
        const def = defs.get(p.exercise);
        const ev = l?.evaluate.find((e) => e.exercise === p.exercise);
        if (!l || !def || !ev) continue;
        const rs = reports[g].get(p.id) ?? [];
        if (rs.length === 0) missing++;
        const view = scoredView(l, def, p.view);
        const stub = { id: l.id, synthetic: false, labels: l };
        const scored = rs.map((r) =>
          scoreClip(stub, ev, def, view, predictionOf(r, p.offsetMs))
        );
        if (ev.kind === 'negative') {
          if (def.mode === 'rep')
            phantom += Math.max(0, ...scored.map((r) => r.predReps));
          continue;
        }
        if (def.mode !== 'rep' || !CORE_REP.includes(p.exercise)) continue;
        if (!isOnSetup(def, view)) continue;
        total++;
        const m = median(rs, medianKey);
        if (m !== null && exact(scored[m]!)) right++;
      }
      out.push(
        `| ${profile} | ${g} | ${right}/${total} | ${phantom} | ${missing} |`
      );
    }
  }
  return out.join('\n') + '\n';
}

/** Views to score the landmark simulations in (inView-aware). */
export function simViews(
  labels: ReadonlyMap<string, ClipLabels>,
  defs: ReadonlyMap<string, ExerciseDef>,
  manifest: ReadonlyMap<string, string>
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, l] of labels) {
    const def = defs.get(l.evaluate[0]?.exercise ?? '');
    const v = def ? scoredView(l, def, manifest.get(id) ?? null) : null;
    if (v) out.set(id, v);
  }
  return out;
}

/** The report's title and source line, naming the sealed version (R17). */
export function reportHeader(
  version: string,
  holdoutSha?: string,
  engineSha?: string
): string[] {
  const v = checkHoldoutVersion(version);
  return [
    `# Máy đo holdout ${v}\n`,
    `Bộ holdout: \`${v}\` · nhánh dữ liệu: \`${holdoutSha ?? '?'}\` · engine: \`${engineSha ?? '?'}\` · thế hệ A: cắt trong image đã ghim · thế hệ B: mã hoá lại độc lập bằng ffmpeg của runner\n`,
  ];
}

function main() {
  const [planFile, dirA, dirB, fxA, fxB, version, holdoutSha, engineSha] =
    process.argv.slice(2);
  if (!planFile || !dirA || !dirB || !fxA || !fxB || !version) {
    console.error(
      'usage: holdoutReport.ts <plan.json> <genA> <genB> <fixtures A> <fixtures B> <holdout version> [holdout sha] [engine sha]'
    );
    process.exit(2);
  }
  const plan = JSON.parse(readFileSync(planFile, 'utf8')) as PlannedClip[];
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const labels = new Map(
    readLabels(path.join(ROOT, 'fixtures'), 'holdout').map((x) => [
      x.labels.id,
      x.labels,
    ])
  );
  const reports = { A: readRuns(dirA), B: readRuns(dirB) };
  const out: string[] = reportHeader(version, holdoutSha, engineSha);
  out.push(
    holdoutMarkdown(
      holdoutRows(plan, reports, labels, defs),
      withStrict(() => holdoutRows(plan, reports, labels, defs))
    )
  );
  out.push(degradedMarkdown(plan, reports, labels, defs));
  // Seeded simulations on each generation's landmarks (M1-9: f_min, G5).
  const views = simViews(
    labels,
    defs,
    readManifestViews(path.join(ROOT, 'tools/fixtures/manifest.yaml'))
  );
  for (const [g, dir] of [
    ['A', fxA],
    ['B', fxB],
  ] as const) {
    const clips = loadClips(dir, 'mp-full').filter(
      (c) => c.labels.split === 'holdout'
    );
    out.push(
      `## Mô phỏng trên landmark thế hệ ${g}, holdout ${version} (${clips.length} clip)\n`
    );
    out.push(
      'f_min (lấy mẫu thưa có seed) và hồ sơ nhiễu G5 theo `gatesReport.ts`. Chữ ĐẠT/CHƯA ĐẠT trong phần này là ngưỡng **dev** (số tuyệt đối trên 48 lần chạy lõi), chỉ để đọc; ngưỡng holdout là bảng 1 và 2.\n'
    );
    if (clips.length === 0) {
      out.push('Không có landmark.\n');
      continue;
    }
    out.push(
      gateReport(`mp-full · holdout · thế hệ ${g}`, clips, defs, views).markdown
    );
  }
  process.stdout.write(out.join('\n') + '\n');
}

if (require.main === module) main();
