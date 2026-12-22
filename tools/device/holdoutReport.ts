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
 * - counts: per generation the median of its runs; each threshold takes the
 *   worse generation;
 * - a clip counts right (docs/qc/PREREG-R19.md section 3) when the count is
 *   `reps` or in `repsAlt`, or when the clip is edge-cut (`isEdgeCut`: a
 *   labeller wrote `startsAtTop: false` or `endsAtTop: false`) and the count
 *   is within 1 of `reps`. The old rule (`reps`/`repsAlt`, no ±1) and the
 *   strict rule (`reps` only) are printed next to it;
 * - phantom reps and hold error: the worst run of all runs of both
 *   generations;
 * - a clip with no run in a generation counts wrong there;
 * - M1-7 (PREREG-R19 section 4), spoken rules on in-view push-up clips: a
 *   generation passes on precision >= 80% or on at most 1 false detection
 *   over the set; recall is reported only; both generations must pass.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  faultEpisodes,
  faultGate,
  isOnSetup,
  loadClips,
  loadDefs,
  M1_6,
  M1_7,
  MEASURABLE_FAULTS,
  readManifestViews,
  scoreClip,
  setStrictReps,
  silentRules,
  type ClipLabels,
  type ClipResult,
  type FaultGate,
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

/** The pre-registered scoring rules this report follows, as it names them. */
export const PREREG = 'PREREG-R19';
export const PREREG_FILE = 'docs/qc/PREREG-R19.md';
/** PREREG-R19 section 3: an edge-cut clip may be this far from `reps`. */
export const EDGE_CUT_TOLERANCE = 1;
/** PREREG-R19 section 4: false detections of spoken rules over the set. */
export const M1_7_MAX_FALSE = 1;

/**
 * Edge-cut clip (PREREG-R19 section 3): at least one labeller wrote
 * `startsAtTop: false` or `endsAtTop: false`. Only what the labellers wrote
 * before the measurement decides, never engine output. No `labellers`, or
 * entries without the two fields, is not edge-cut.
 */
export function isEdgeCut(labels: Pick<ClipLabels, 'labellers'>): boolean {
  const ls: unknown = labels.labellers;
  if (ls === null || typeof ls !== 'object') return false;
  return Object.values(ls).some((l: unknown) => {
    if (l === null || typeof l !== 'object') return false;
    const { startsAtTop, endsAtTop } = l as Record<string, unknown>;
    return startsAtTop === false || endsAtTop === false;
  });
}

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
  /** The label is edge-cut (`isEdgeCut`). */
  edgeCut: boolean;
  /** The label's `reps` (rep mode; never an alternative count). */
  reps: number;
  /**
   * Per generation: every run's result (run order), the median run's, and
   * the median run's spoken-rule detections outside a label that could not
   * be judged because the clip's faults are not all labelled
   * (`faultsComplete` unset; report only).
   */
  gens: Record<
    Gen,
    { runs: ClipResult[]; median: ClipResult | null; unjudgedFaults: number }
  >;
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
    const silent = silentRules(def);
    const gens = {} as HoldoutRow['gens'];
    for (const g of GENERATIONS) {
      const rs = reports[g].get(p.id) ?? [];
      const runs = rs.map((r) =>
        scoreClip(stub, ev, def, view, predictionOf(r, p.offsetMs))
      );
      const m = median(rs, medianKey);
      // Same scope as scoreClip: measurable rules the coach speaks.
      const episodes =
        m === null
          ? 0
          : faultEpisodes(
              predictionOf(rs[m]!, p.offsetMs).faults.filter(
                (e) => MEASURABLE_FAULTS.has(e.ruleId) && !silent.has(e.ruleId)
              )
            ).length;
      gens[g] = {
        runs,
        median: m === null ? null : runs[m]!,
        unjudgedFaults:
          m === null || ev.faultsComplete
            ? 0
            : episodes - runs[m]!.faultTruePos,
      };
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
      edgeCut: isEdgeCut(l),
      reps: ev.reps ?? 0,
      gens,
    });
  }
  return rows;
}

const exact = (r: ClipResult | null) =>
  r !== null && r.labelReps !== null && r.predReps === r.labelReps;

/**
 * PREREG-R19 section 3: the median run of the generation counts `reps` or a
 * `repsAlt` (the old rule), or the clip is edge-cut and the count is within
 * EDGE_CUT_TOLERANCE of `reps`. Give it rows scored without strict reps.
 */
export function rightByPrereg(row: HoldoutRow, g: Gen): boolean {
  const m = row.gens[g].median;
  if (m === null || m.labelReps === null) return false;
  if (exact(m)) return true;
  return row.edgeCut && Math.abs(m.predReps - row.reps) <= EDGE_CUT_TOLERANCE;
}

/** Rep clips (not negative) right by PREREG-R19 section 3 in a generation. */
export const genRight = (rows: readonly HoldoutRow[], g: Gen): number =>
  rows.filter(
    (r) => r.mode === 'rep' && r.kind !== 'negative' && rightByPrereg(r, g)
  ).length;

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
  /** Clips right by PREREG-R19 section 3 (`genRight`), per generation. */
  rightPerGen: Record<Gen, number>;
  /** Edge-cut clips among the scored rep clips. */
  edgeCut: number;
  /** Worse generation's exact share (old rule) and error share. */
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
  const rightPerGen = {} as Record<Gen, number>;
  for (const g of GENERATIONS) {
    perGen[g] = genCounts(scored, g);
    rightPerGen[g] = genRight(scored, g);
  }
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
    rightPerGen,
    edgeCut: scored.filter((r) => r.mode === 'rep' && r.edgeCut).length,
    exactShare,
    errorShare,
    phantom,
    negatives: negs.length,
    holdWorstMs,
    pass,
  };
}

/** Which part of the PREREG-R19 section 4 rule a generation meets. */
export type FaultVerdict = {
  /** In-view push-up clips, and those with no run in the generation. */
  clips: number;
  missing: number;
  /** Precision, recall and counts of the median runs (spoken rules only). */
  gate: FaultGate;
  /** Detections outside a label on clips whose faults are not all labelled. */
  unjudged: number;
  byPrecision: boolean;
  byFalseCount: boolean;
  pass: boolean;
  /** The rule before PREREG-R19: precision and recall thresholds. */
  oldPass: boolean;
};

/**
 * M1-7 of one generation (PREREG-R19 section 4) on the in-view push-up
 * clips: passes when precision >= M1_7.precision, or when the false
 * detections of spoken rules over the whole set are <= M1_7_MAX_FALSE.
 * Silent rules never reach the counts (scoreClip). The second branch needs
 * the whole set measured: a clip with no run in the generation closes it.
 */
export function faultVerdict(
  rows: readonly HoldoutRow[],
  g: Gen
): FaultVerdict {
  const mine = rows.filter(
    (r) => r.exercise === 'pushup' && r.inView && r.kind !== 'negative'
  );
  const res = mine
    .map((r) => r.gens[g].median)
    .filter((x): x is ClipResult => x !== null);
  const gate = faultGate(res);
  const missing = mine.length - res.length;
  const byPrecision =
    gate.precision !== null && gate.precision >= M1_7.precision;
  const byFalseCount =
    mine.length > 0 && missing === 0 && gate.falsePos <= M1_7_MAX_FALSE;
  return {
    clips: mine.length,
    missing,
    gate,
    unjudged: mine.reduce((s, r) => s + r.gens[g].unjudgedFaults, 0),
    byPrecision,
    byFalseCount,
    pass: byPrecision || byFalseCount,
    oldPass: byPrecision && gate.recall !== null && gate.recall >= M1_7.recall,
  };
}

const pct = (x: number | null) =>
  x === null ? '–' : `${(100 * x).toFixed(1).replace('.', ',')}%`;
const sec = (ms: number | null) =>
  ms === null ? '–' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
const ok = (b: boolean) => (b ? 'ĐẠT' : 'CHƯA ĐẠT');
const frac = (n: number, d: number) =>
  `${n}/${d} = ${pct(d > 0 ? n / d : null)}`;
const branch = (v: FaultVerdict) =>
  v.byPrecision && v.byFalseCount
    ? `cả hai (precision ≥ ${pct(M1_7.precision)}; lần báo sai ≤ ${M1_7_MAX_FALSE})`
    : v.byPrecision
      ? `precision ≥ ${pct(M1_7.precision)}`
      : v.byFalseCount
        ? `lần báo sai ≤ ${M1_7_MAX_FALSE}`
        : 'không nhánh nào';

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
  out.push(
    `Luật chấm: **${PREREG} mục 3** (\`${PREREG_FILE}\`). Clip rep được tính đúng khi số đếm bằng \`reps\` hoặc thuộc \`repsAlt\`; clip cắt giữa động tác (ít nhất một người gắn nhãn ghi \`startsAtTop: false\` hoặc \`endsAtTop: false\`) còn được tính đúng khi lệch không quá ${EDGE_CUT_TOLERANCE} rep so với \`reps\`. Luật cũ (\`reps\`/\`repsAlt\`, không nới ±${EDGE_CUT_TOLERANCE}) và luật chặt (chỉ \`reps\`) in bên cạnh để so sánh. Sai số rep, rep ảo và thời gian giữ không đổi cách tính.\n`
  );
  // M1-6 per core exercise.
  out.push('### Bảng 1. Đúng góc, nhóm lõi (ngưỡng M1-6)\n');
  out.push(
    `| Bài | Clip đúng A (${PREREG} mục 3) | Clip đúng B (${PREREG} mục 3) | Clip đúng (chỉ \`reps\`) A / B | Clip đúng (luật cũ) A / B | Clip cắt giữa động tác | Sai số A | Sai số B | Rep ảo (xấu nhất, clip âm) | Giữ lệch (xấu nhất) | M1-6 từng bài |`
  );
  out.push(`|${'---|'.repeat(11)}`);
  const verdicts = CORE.map((e) => exerciseVerdict(rows, e));
  const strict = CORE.map((e) => exerciseVerdict(strictRows, e));
  for (const [i, v] of verdicts.entries()) {
    const s = strict[i]!;
    const a = v.perGen.A;
    const b = v.perGen.B;
    const hold = CORE_HOLD.includes(v.exercise);
    out.push(
      `| ${v.exercise} | ${hold ? '–' : `${v.rightPerGen.A}/${a.clips}`} | ${hold ? '–' : `${v.rightPerGen.B}/${b.clips}`} | ${hold ? '–' : `${s.perGen.A.exact}/${s.perGen.A.clips} / ${s.perGen.B.exact}/${s.perGen.B.clips}`} | ${hold ? '–' : `${a.exact}/${a.clips} / ${b.exact}/${b.clips}`} | ${hold ? '–' : `${v.edgeCut}/${a.clips}`} | ${hold ? '–' : `${a.absError}/${a.labelReps}`} | ${hold ? '–' : `${b.absError}/${b.labelReps}`} | ${hold ? '–' : `${v.phantom} trên ${v.negatives} clip`} | ${sec(v.holdWorstMs)} | **${ok(v.pass)}** |`
    );
  }
  // The pooled core rep group (squat + push-up), each generation.
  const repRows = inCore.filter((r) => r.mode === 'rep');
  const strictRepRows = strictRows.filter(
    (r) => r.inView && r.core && r.kind !== 'negative' && r.mode === 'rep'
  );
  const worse = (right: (g: Gen) => number, clips: number) =>
    clips > 0 ? Math.min(...GENERATIONS.map((g) => right(g) / clips)) : 0;
  const newRight = (g: Gen) => genRight(repRows, g);
  const oldRight = (g: Gen) => genCounts(repRows, g).exact;
  const strictRight = (g: Gen) => genCounts(strictRepRows, g).exact;
  const share = worse(newRight, repRows.length);
  const oldShare = worse(oldRight, repRows.length);
  const strictShare = worse(strictRight, strictRepRows.length);
  const edgeCut = repRows.filter((r) => r.edgeCut).length;
  out.push('\n### Bảng 1b. Nhóm lõi gộp (squat + push-up), clip đúng\n');
  out.push(
    `| Thế hệ | Clip | Clip cắt giữa động tác | Đúng theo ${PREREG} mục 3 | Đúng theo luật cũ (\`reps\`/\`repsAlt\`) | Đúng theo luật chặt (chỉ \`reps\`) |`
  );
  out.push(`|${'---|'.repeat(6)}`);
  for (const g of GENERATIONS)
    out.push(
      `| ${g} | ${repRows.length} | ${edgeCut} | ${frac(newRight(g), repRows.length)} | ${frac(oldRight(g), repRows.length)} | ${frac(strictRight(g), strictRepRows.length)} |`
    );
  out.push(
    `| Thế hệ kém hơn | ${repRows.length} | ${edgeCut} | ${pct(share)} | ${pct(oldShare)} | ${pct(strictShare)} |`
  );
  const perExercise = verdicts.every((v) => v.pass);
  const groupPass =
    repRows.length > 0 && share >= M1_6.exactClipRatio && perExercise;
  const oldGroupPass =
    repRows.length > 0 && oldShare >= M1_6.exactClipRatio && perExercise;
  out.push(
    `\nNhóm lõi gộp (squat + push-up, thế hệ kém hơn), luật ${PREREG} mục 3: clip đúng ${pct(share)} (≥ ${pct(M1_6.exactClipRatio)}) · luật cũ: ${pct(oldShare)} (M1-6 theo luật cũ: ${ok(oldGroupPass)}) · chỉ \`reps\`: ${pct(strictShare)} · từng bài như bảng trên → **M1-6 nhóm lõi: ${ok(groupPass)}**\n`
  );
  // M1-7 push-up.
  out.push('### Bảng 2. Lỗi form push-up (M1-7, đúng góc, lần trung vị)\n');
  out.push(
    `Luật chấm: **${PREREG} mục 4**. Chỉ luật có \`speak: true\`. Mỗi thế hệ đạt khi precision ≥ ${pct(M1_7.precision)} **hoặc** tổng số lần báo sai trên cả bộ ≤ ${M1_7_MAX_FALSE} (nhánh này cần mọi clip có lần chạy); recall chỉ báo cáo. Lần báo sai chỉ đếm trên clip đã gắn đủ nhãn lỗi (\`faultsComplete\`), như precision.\n`
  );
  out.push(
    '| Thế hệ | Precision | Lần báo đúng | Lần báo sai | Recall (chỉ báo cáo) | Nhãn "nhẹ" (báo riêng) | Clip thiếu lần chạy | Lần báo ngoài nhãn trên clip chưa gắn đủ nhãn lỗi (không chấm) | Nhánh quyết định | Đạt |'
  );
  out.push(`|${'---|'.repeat(10)}`);
  const faults = GENERATIONS.map((g) => faultVerdict(rows, g));
  for (const [i, g] of GENERATIONS.entries()) {
    const v = faults[i]!;
    const f = v.gate;
    out.push(
      `| ${g} | ${pct(f.precision)} (${f.truePos}/${f.truePos + f.falsePos}) | ${f.truePos} | ${f.falsePos} | ${pct(f.recall)} (${f.hits}/${f.labels}) | ${f.mildHits}/${f.mildLabels} | ${v.missing}/${v.clips} | ${v.unjudged} | ${branch(v)} | ${ok(v.pass)} |`
    );
  }
  const m17 = faults.every((v) => v.pass);
  const oldM17 = faults.every((v) => v.oldPass);
  out.push(
    `\n**M1-7 push-up (cả hai thế hệ, ${PREREG} mục 4): ${ok(m17)}** · nhánh quyết định: ${GENERATIONS.map((g, i) => `${g}: ${branch(faults[i]!)}`).join(' · ')} · theo luật cũ (precision ≥ ${pct(M1_7.precision)} và recall ≥ ${pct(M1_7.recall)}): ${ok(oldM17)}\n`
  );
  out.push(
    `**Kết luận M1 trên holdout theo ${PREREG} (mục 3 và mục 4): M1-6 nhóm lõi ${ok(groupPass)} · M1-7 push-up ${ok(m17)} → ${ok(groupPass && m17)}** (số của máy đo; chỉ PM/QC đóng milestone)\n`
  );
  out.push(
    'Các bảng 3, 4 và ba hồ sơ suy giảm chỉ để báo cáo, cột "clip đúng" ở đó theo luật cũ (`reps`/`repsAlt`).\n'
  );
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
