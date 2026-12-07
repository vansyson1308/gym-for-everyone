/**
 * Cycle features (R10, QC-R09 "Quyết định PM" mục 2): what every cycle the
 * counter's set gate decides on looks like, to design set opening by
 * accumulated evidence. Per cycle:
 * - amplitude as a share of the declared ROM span (`romFrac`);
 * - amplitude over the in-session jitter (`snr`, noise.ts; NaN before the
 *   start posture was measured);
 * - duration;
 * - rhythm against the previous cycle: duration and amplitude ratios
 *   (larger / smaller, so 1 = identical) and the pause between them.
 *
 * Taken on the dev clips only (never holdout):
 * - positive sets (every rep exercise on its camera setup): the cycles of
 *   their first 3 reps (studyCycles: reference from σ 0);
 * - negative clips: every cycle;
 * at native rate with design noise σ ∈ {0, 0.003, 0.005} (white, seeds
 * 1–10 for σ > 0). G5's σ 0.002 / 0.004 are never used here.
 *
 * Usage: yarn tsx tools/fixtures/cycles.ts [--detector mp-full] [--json out]
 */
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef } from '@gfe/core';
import {
  isOnSetup,
  loadClips,
  loadDefs,
  predictWithEngine,
  readManifestViews,
  REP_TOLERANCE_MS,
  type Clip,
  type Evaluation,
} from './evalLib';
import { transformFrames } from './gates';
import { DEFAULT_SEEDS } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

/** Design noise of R10 (QC-R09 mục 3); G5 uses 0.002 and 0.004. */
export const DESIGN_SIGMAS = [0, 0.003, 0.005] as const;

export type CycleRow = {
  clipId: string;
  exercise: string;
  kind: 'positive' | 'negative';
  sigma: number;
  seed: number;
  /** Order among the clip's cycles (1-based). */
  index: number;
  /** Positive sets: labelled rep (1..3) the cycle matches. */
  rep: number | null;
  durationMs: number;
  romFrac: number | null;
  snr: number | null;
  /** Ratios to the previous cycle (≥ 1), null for the first. */
  durRatio: number | null;
  ampRatio: number | null;
  gapMs: number | null;
  setOpen: boolean;
};

/** Cycles of one run of a clip, with their features. */
export function cycleRows(
  traces: readonly CycleTrace[],
  base: Omit<
    CycleRow,
    | 'index'
    | 'rep'
    | 'durationMs'
    | 'romFrac'
    | 'snr'
    | 'durRatio'
    | 'ampRatio'
    | 'gapMs'
    | 'setOpen'
  >
): CycleRow[] {
  const ratio = (a: number, b: number) =>
    a > 0 && b > 0 ? Math.max(a / b, b / a) : null;
  return traces.map((c, i) => {
    const prev = i > 0 ? traces[i - 1]! : null;
    return {
      ...base,
      index: i + 1,
      rep: null,
      durationMs: c.durationMs,
      romFrac: c.romSpan ? c.amplitude / c.romSpan : null,
      snr:
        Number.isFinite(c.jitter) && c.jitter > 0
          ? c.amplitude / c.jitter
          : null,
      durRatio: prev ? ratio(c.durationMs, prev.durationMs) : null,
      ampRatio: prev ? ratio(c.amplitude, prev.amplitude) : null,
      gapMs: prev ? c.startT - prev.endT : null,
      setOpen: c.setOpen,
    };
  });
}

/**
 * Marks the cycles matched to the first `n` reference reps: for each
 * reference end, the cycle ending nearest to it within REP_TOLERANCE_MS (each cycle
 * once). Returns only the matched cycles.
 */
export function firstReps(
  rows: readonly CycleRow[],
  traces: readonly CycleTrace[],
  refEnds: readonly number[],
  n = 3
): CycleRow[] {
  const used = new Set<number>();
  const out: CycleRow[] = [];
  refEnds.slice(0, n).forEach((end, j) => {
    let best = -1;
    let bestD = Infinity;
    traces.forEach((c, i) => {
      const d = Math.abs(c.endT - end);
      if (!used.has(i) && d <= REP_TOLERANCE_MS && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best >= 0) {
      used.add(best);
      out.push({ ...rows[best]!, rep: j + 1 });
    }
  });
  return out;
}

function traceRun(
  clip: Clip,
  def: ExerciseDef
): { traces: CycleTrace[]; countTs: number[] } {
  const traces: CycleTrace[] = [];
  const p = predictWithEngine(clip, def, { onCycle: (c) => traces.push(c) });
  return { traces, countTs: p.repEnds };
}

export type CycleStudy = {
  rows: CycleRow[];
  /**
   * Positive sets left out: not counted exactly at σ 0 (no reference for
   * their first reps), or a first rep with no cycle under noise.
   */
  unmatched: Array<{
    clipId: string;
    exercise: string;
    sigma: number;
    seed: number;
    missing: number;
  }>;
};

/**
 * The dev labels give rep counts, not rep times. The reference cycles of a
 * positive set are those the engine counted at σ 0 (a counted rep's count
 * time lies inside its cycle), on sets counted exactly; their end times are
 * then matched under noise (firstReps).
 */
export function studyCycles(
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  sigmas: readonly number[] = DESIGN_SIGMAS,
  seeds: readonly number[] = DEFAULT_SEEDS
): CycleStudy {
  const rows: CycleRow[] = [];
  const unmatched: CycleStudy['unmatched'] = [];
  for (const clip of clips) {
    if (clip.synthetic || clip.labels.split !== 'dev') continue;
    for (const ev of clip.labels.evaluate) {
      const def = defs.get(ev.exercise);
      if (!def || def.mode !== 'rep') continue;
      const kind = kindOf(ev, def, views.get(clip.id) ?? null);
      if (!kind) continue;
      const base = { clipId: clip.id, exercise: ev.exercise, kind };
      let refEnds: number[] = [];
      if (kind === 'positive') {
        const ref = traceRun(clip, def);
        if (ref.countTs.length !== ev.reps) {
          unmatched.push({ ...base, sigma: 0, seed: 0, missing: 3 });
          continue;
        }
        refEnds = ref.traces
          .filter((c) => ref.countTs.some((t) => t >= c.startT && t <= c.endT))
          .map((c) => c.endT);
      }
      for (const sigma of sigmas) {
        for (const seed of sigma > 0 ? seeds : [0]) {
          const frames =
            sigma > 0
              ? transformFrames(clip.frames, { noise: { sigma } }, seed)
              : clip.frames;
          const { traces } = traceRun({ ...clip, frames }, def);
          const all = cycleRows(traces, { ...base, sigma, seed });
          if (kind === 'negative') {
            rows.push(...all);
            continue;
          }
          const want = Math.min(3, refEnds.length);
          const got = firstReps(all, traces, refEnds, 3);
          rows.push(...got);
          if (got.length < want) {
            unmatched.push({
              ...base,
              sigma,
              seed,
              missing: want - got.length,
            });
          }
        }
      }
    }
  }
  return { rows, unmatched };
}

function kindOf(
  ev: Evaluation,
  def: ExerciseDef,
  view: string | null
): 'positive' | 'negative' | null {
  if (ev.kind === 'negative') return 'negative';
  if (!isOnSetup(def, view)) return null;
  return (ev.reps ?? 0) > 0 ? 'positive' : null;
}

/** Quantile by linear interpolation; null without values. */
export function quantile(values: readonly number[], q: number): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const r = q * (v.length - 1);
  const lo = Math.floor(r);
  const hi = Math.ceil(r);
  return v[lo]! + (v[hi]! - v[lo]!) * (r - lo);
}

const FEATURES: Array<[keyof CycleRow, string, number]> = [
  ['romFrac', 'biên độ / ROM', 2],
  ['snr', 'biên độ / nhiễu', 1],
  ['durationMs', 'thời lượng (ms)', 0],
  ['durRatio', 'tỉ lệ thời lượng với chu kỳ trước', 2],
  ['ampRatio', 'tỉ lệ biên độ với chu kỳ trước', 2],
  ['gapMs', 'nghỉ sau chu kỳ trước (ms)', 0],
];

/** p10 / median / p90 of each feature, per group (Vietnamese, docs). */
export function summaryMarkdown(study: CycleStudy): string {
  const groups = new Map<string, CycleRow[]>();
  for (const r of study.rows) {
    const g =
      r.kind === 'positive'
        ? `dương, rep ${r.rep}, σ ${r.sigma}`
        : `âm (${r.exercise}), σ ${r.sigma}`;
    const list = groups.get(g) ?? [];
    list.push(r);
    groups.set(g, list);
  }
  const f = (x: number | null, d: number) => (x === null ? '—' : x.toFixed(d));
  const head = `| nhóm | n | ${FEATURES.map(([, n]) => `${n} p10 / trung vị / p90`).join(' | ')} |`;
  const sep = `|${'---|'.repeat(FEATURES.length + 2)}`;
  const lines = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([g, rs]) => {
      const cells = FEATURES.map(([k, , d]) => {
        const vals = rs
          .map((r) => r[k])
          .filter((x): x is number => typeof x === 'number');
        return `${f(quantile(vals, 0.1), d)} / ${f(quantile(vals, 0.5), d)} / ${f(quantile(vals, 0.9), d)}`;
      });
      return `| ${g} | ${rs.length} | ${cells.join(' | ')} |`;
    });
  return [head, sep, ...lines].join('\n');
}

function main(argv: string[]): void {
  const i = argv.indexOf('--detector');
  const detector = i >= 0 ? argv[i + 1]! : 'mp-full';
  const j = argv.indexOf('--json');
  // `mediapipe`: the Python reference fixtures (no detector suffix).
  const clips = loadClips(
    path.join(ROOT, 'fixtures'),
    detector === 'mediapipe' ? undefined : detector
  );
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const study = studyCycles(clips, defs, views);
  console.log(`# Đặc trưng chu kỳ — ${detector}, dev, tốc độ gốc\n`);
  console.log(summaryMarkdown(study));
  console.log(
    `\nHiệp dương thiếu khớp rep đầu: ${study.unmatched.length} lượt` +
      (study.unmatched.length
        ? ` (${[...new Set(study.unmatched.map((u) => `${u.clipId}:${u.exercise}`))].join(', ')})`
        : '')
  );
  if (j >= 0 && argv[j + 1]) {
    writeFileSync(argv[j + 1]!, JSON.stringify(study, null, 1));
  }
}

if (require.main === module) main(process.argv.slice(2));
