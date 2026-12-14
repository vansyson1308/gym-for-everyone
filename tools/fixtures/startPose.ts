/**
 * Start posture in body units (R11, ADR-0011, QC-R10 "Quyết định PM" mục 1):
 * measures the rest level of every counter signal that declares (or is
 * proposed to declare) a start posture, in the person's own body units, and
 * chooses its bound by a rule written before the measurement.
 *
 * Data: dev clips only (never holdout), detectors mp-full (the app's) and
 * the Python mediapipe reference, at native rate with the design noise of
 * R10: σ 0 once, σ 0.003 and 0.005 (white) × seeds 1–10. Never a G2, G5 or
 * G6 cell (G5 uses σ 0.002 / 0.004 at 15 and 10 fps).
 *
 * Rule (fixed before the first run, ADR-0011 "Luật chọn ngưỡng"):
 * - D = start ratio (rest value ÷ body unit) of every rep the engine
 *   counted on a positive or fault set filmed on the exercise's setup;
 * - lower bound = MARGIN × p1(D), MARGIN = 0.7: 30 % below the lowest 1 %
 *   of real reps (a rep's rest is never deeper than its own body allows,
 *   so the margin only absorbs estimation error, not real variety);
 * - no upper bound: a rest above one body unit means the unit was
 *   under-estimated (foreshortened all the time), not another posture;
 * - leave-one-subject-out: the bound from the other subjects is applied to
 *   the left-out subject's clips; a rep run counted exactly without the
 *   bound and not with it is a lost run. The bound is kept only if no fold
 *   loses a run; otherwise this is reported and the bound is not used.
 * - The bound is rounded down to 0.05 (never up) for the content file.
 *
 * Usage:
 *   yarn tsx tools/fixtures/startPose.ts [--out .cache/r11/start.json]
 */
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef, StartPose } from '@gfe/core';
import { quantile } from '../../packages/core/src/bodyUnits';
import {
  isOnSetup,
  loadClips,
  loadDefs,
  predictWithEngine,
  readManifestViews,
  type Clip,
} from './evalLib';
import { CONDITIONS, DETECTORS } from './evidence';
import { transformFrames } from './gates';
import { subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

/** See the header. */
export const MARGIN = 0.7;
export const LOW_QUANTILE = 0.01;
/** Content bounds are rounded down to this step. */
export const ROUND_STEP = 0.05;

/**
 * Every counter signal of the 41 exercises in a length unit that can rest
 * near zero (the audit of ADR-0011): `scale: rest` heights. The unit is the
 * body length the start posture is physically about.
 */
export const DECLARATIONS: ReadonlyArray<{
  exercise: string;
  view: 'side' | 'front';
  measure: string;
  unit: StartPose['unit'];
  reason: string;
}> = [
  {
    exercise: 'pushup',
    view: 'side',
    measure: 'shoulderLift',
    unit: 'arm',
    reason:
      'Top of a push-up: hands under the shoulders, arms straight, so the shoulders rest about one arm length above the wrists. Lying on the back or front puts them a fraction of an arm up.',
  },
  {
    exercise: 'squat',
    view: 'front',
    measure: 'hipHeight',
    unit: 'leg',
    reason:
      'Top of a squat: standing on straight legs, so the hips rest about one leg length (thigh + shin) above the ankles. Sitting or kneeling puts them a shin length or less above.',
  },
];

export type Bound = { min?: number; max?: number };

/** `def` with the declared start postures (bounds optional). */
export function withStart(
  def: ExerciseDef,
  bounds: ReadonlyMap<string, Bound> = new Map()
): ExerciseDef {
  const decls = DECLARATIONS.filter((d) => d.exercise === def.id);
  if (!decls.length || !def.counter) return def;
  const signals = { ...def.counter.signals };
  for (const d of decls) {
    signals[d.view] = (signals[d.view] ?? []).map((s) =>
      s.measure === d.measure
        ? {
            ...s,
            start: {
              unit: d.unit,
              reason: d.reason,
              ...(bounds.get(keyOf(d)) ?? {}),
            },
          }
        : s
    );
  }
  return { ...def, counter: { ...def.counter, signals } };
}

/** The engine's key (`view:index`) of a declared signal. */
export function signalKey(
  def: ExerciseDef,
  d: { view: 'side' | 'front'; measure: string }
): string | null {
  const i = (def.counter?.signals[d.view] ?? []).findIndex(
    (s) => s.measure === d.measure
  );
  return i < 0 ? null : `${d.view}:${i}`;
}

export const keyOf = (d: { exercise: string; view: string; measure: string }) =>
  `${d.exercise}/${d.view}/${d.measure}`;

export type Run = {
  detector: string;
  subject: string;
  clipId: string;
  exercise: string;
  kind: string;
  onSetup: boolean;
  sigma: number;
  seed: number;
  labelReps: number;
  predReps: number;
};

export type RatioRow = {
  key: string;
  detector: string;
  subject: string;
  clipId: string;
  kind: string;
  onSetup: boolean;
  sigma: number;
  counted: boolean;
  ratio: number;
};

export function loadDev(detector: string): Clip[] {
  return loadClips(
    path.join(ROOT, 'fixtures'),
    detector === 'mediapipe' ? undefined : detector
  ).filter((c) => !c.synthetic && c.labels.split === 'dev');
}

const EXERCISES = [...new Set(DECLARATIONS.map((d) => d.exercise))];

/**
 * Runs the engine on every dev evaluation of the declared exercises.
 * `bounds(subject)` gives the bounds to use for that subject's clips
 * (LOSO), null = no start posture at all (the baseline engine).
 */
export function pass(
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  bounds: (subject: string) => ReadonlyMap<string, Bound> | null,
  only?: ReadonlySet<string>,
  log: (s: string) => void = () => {}
): { runs: Run[]; ratios: RatioRow[] } {
  const runs: Run[] = [];
  const ratios: RatioRow[] = [];
  for (const detector of DETECTORS) {
    const clips = loadDev(detector).filter(
      (c) =>
        c.labels.evaluate.some((e) => EXERCISES.includes(e.exercise)) &&
        (!only || only.has(subjectOf(c.id)))
    );
    for (const cond of CONDITIONS) {
      for (const c0 of clips) {
        const clip =
          cond.sigma > 0
            ? {
                ...c0,
                frames: transformFrames(
                  c0.frames,
                  { noise: { sigma: cond.sigma } },
                  cond.seed
                ),
              }
            : c0;
        const subject = subjectOf(clip.id);
        const b = bounds(subject);
        for (const ev of clip.labels.evaluate) {
          if (!EXERCISES.includes(ev.exercise)) continue;
          const base = defs.get(ev.exercise)!;
          const def = b === null ? base : withStart(base, b);
          const traces: CycleTrace[] = [];
          const p = predictWithEngine(clip, def, {
            onCycle: (t) => traces.push(t),
          });
          const onSetup = isOnSetup(base, views.get(clip.id) ?? null);
          runs.push({
            detector,
            subject,
            clipId: clip.id,
            exercise: ev.exercise,
            kind: ev.kind,
            onSetup,
            sigma: cond.sigma,
            seed: cond.seed,
            labelReps: ev.reps ?? 0,
            predReps: p.reps,
          });
          const ends = new Set(p.repCycleEnds ?? []);
          for (const t of traces) {
            const d = DECLARATIONS.find(
              (x) => x.exercise === ev.exercise && t.key === signalKey(base, x)
            );
            if (!d) continue;
            ratios.push({
              key: keyOf(d),
              detector,
              subject,
              clipId: clip.id,
              kind: ev.kind,
              onSetup,
              sigma: cond.sigma,
              counted: ends.has(t.endT),
              ratio: t.startRatio,
            });
          }
        }
      }
      log(`${detector} σ ${cond.sigma} seed ${cond.seed}`);
    }
  }
  return { runs, ratios };
}

/** The rule's lower bound from the counted reps of positive sets. */
export function lowerBound(rows: readonly RatioRow[]): number | null {
  const d = rows
    .filter(
      (r) =>
        r.counted && r.kind !== 'negative' && r.onSetup && isFinite(r.ratio)
    )
    .map((r) => r.ratio);
  if (!d.length) return null;
  return MARGIN * quantile(d, LOW_QUANTILE);
}

export function roundDown(x: number): number {
  return Math.floor(x / ROUND_STEP + 1e-9) * ROUND_STEP;
}

const runKey = (r: Run) =>
  `${r.detector}|${r.clipId}|${r.exercise}|${r.sigma}|${r.seed}`;

/** Exact positive runs lost, and phantom reps, against a baseline. */
export function compare(
  base: readonly Run[],
  next: readonly Run[]
): {
  lost: Run[];
  gained: Run[];
  phantomBase: number;
  phantomNext: number;
  exactBase: number;
  exactNext: number;
  runs: number;
} {
  const b = new Map(base.map((r) => [runKey(r), r]));
  const lost: Run[] = [];
  const gained: Run[] = [];
  let phantomBase = 0;
  let phantomNext = 0;
  let exactBase = 0;
  let exactNext = 0;
  let runs = 0;
  for (const r of next) {
    const o = b.get(runKey(r));
    if (!o) throw new Error(`no baseline for ${runKey(r)}`);
    if (r.kind === 'negative') {
      phantomBase += o.predReps;
      phantomNext += r.predReps;
      continue;
    }
    if (!r.onSetup) continue;
    runs++;
    const eb = o.predReps === o.labelReps;
    const en = r.predReps === r.labelReps;
    exactBase += eb ? 1 : 0;
    exactNext += en ? 1 : 0;
    if (eb && !en) lost.push(r);
    if (!eb && en) gained.push(r);
  }
  return {
    lost,
    gained,
    phantomBase,
    phantomNext,
    exactBase,
    exactNext,
    runs,
  };
}

function stats(xs: readonly number[]): string {
  const f = xs.filter((x) => Number.isFinite(x));
  if (!f.length) return '—';
  const q = (p: number) => quantile(f, p).toFixed(2);
  return `${q(0)} / ${q(0.01)} / ${q(0.1)} / ${q(0.5)} / ${q(0.9)} / ${q(1)}`;
}

function main(argv: string[]): void {
  const oi = argv.indexOf('--out');
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  // The content may already declare bounds: measure without them.
  const bare = new Map(
    [...defs].map(([id, d]) => [id, stripStart(d)] as const)
  );
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const log = (s: string) => console.error(s);
  console.error('pass 1: baseline + ratios (no bounds)');
  const base = pass(bare, views, () => new Map(), undefined, log);
  const subjects = [...new Set(base.runs.map((r) => r.subject))].sort();

  const lines: string[] = [];
  lines.push(
    `Dev, ${DETECTORS.join(' + ')}, ${CONDITIONS.length} lượt mỗi bộ nhận dạng (σ 0; σ 0,003 và 0,005 × 10 seed), tốc độ gốc.\n`
  );
  lines.push('### Phân bố tỉ lệ mức nghỉ / đơn vị cơ thể\n');
  lines.push(
    '| Tín hiệu | Nhóm | n | min / p1 / p10 / p50 / p90 / max | chưa ước lượng được |'
  );
  lines.push('|---|---|---|---|---|');
  for (const d of DECLARATIONS) {
    const k = keyOf(d);
    const rows = base.ratios.filter((r) => r.key === k);
    const groups: Array<[string, RatioRow[]]> = [
      [
        'rep đã đếm, hiệp dương đúng setup',
        rows.filter((r) => r.counted && r.kind !== 'negative' && r.onSetup),
      ],
      ['mọi chu kỳ, clip âm', rows.filter((r) => r.kind === 'negative')],
    ];
    for (const [name, g] of groups) {
      const nan = g.filter((r) => !Number.isFinite(r.ratio)).length;
      lines.push(
        `| ${k} (${d.unit}) | ${name} | ${g.length} | ${stats(g.map((r) => r.ratio))} | ${nan} |`
      );
    }
    const negClips = [
      ...new Set(
        rows.filter((r) => r.kind === 'negative').map((r) => r.clipId)
      ),
    ].sort();
    for (const c of negClips) {
      const g = rows.filter((r) => r.clipId === c);
      lines.push(
        `| ${k} | âm: ${c} | ${g.length} | ${stats(g.map((r) => r.ratio))} | ${g.filter((r) => !Number.isFinite(r.ratio)).length} |`
      );
    }
  }

  console.error('pass 2: leave-one-subject-out');
  const foldBounds = new Map<string, Map<string, Bound>>();
  for (const s of subjects) {
    const m = new Map<string, Bound>();
    for (const d of DECLARATIONS) {
      const k = keyOf(d);
      const lb = lowerBound(
        base.ratios.filter((r) => r.key === k && r.subject !== s)
      );
      if (lb !== null) m.set(k, { min: roundDown(lb) });
    }
    foldBounds.set(s, m);
  }
  const loso = pass(
    bare,
    views,
    (s) => foldBounds.get(s) ?? new Map(),
    undefined,
    log
  );
  lines.push('\n### LOSO (ngưỡng từ phần còn lại, áp lên người bỏ ra)\n');
  lines.push(
    `| Bỏ ra | ${DECLARATIONS.map(keyOf).join(' | ')} | lượt đúng (trước → sau) | lượt mất | rep ảo clip âm (trước → sau) |`
  );
  lines.push(`|---|${DECLARATIONS.map(() => '---').join('|')}|---|---|---|`);
  let lostTotal = 0;
  for (const s of subjects) {
    const cmp = compare(
      base.runs.filter((r) => r.subject === s),
      loso.runs.filter((r) => r.subject === s)
    );
    lostTotal += cmp.lost.length;
    const m = foldBounds.get(s)!;
    lines.push(
      `| ${s} | ${DECLARATIONS.map((d) => m.get(keyOf(d))?.min?.toFixed(2) ?? '—').join(' | ')} | ${cmp.exactBase}/${cmp.runs} → ${cmp.exactNext}/${cmp.runs} | ${cmp.lost.length}${cmp.lost.length ? ` (${[...new Set(cmp.lost.map((r) => r.clipId))].join(', ')})` : ''} | ${cmp.phantomBase} → ${cmp.phantomNext} |`
    );
  }

  console.error('pass 3: final bounds on every subject');
  const final = new Map<string, Bound>();
  for (const d of DECLARATIONS) {
    const k = keyOf(d);
    const lb = lowerBound(base.ratios.filter((r) => r.key === k));
    if (lb !== null) final.set(k, { min: roundDown(lb) });
  }
  const all = pass(bare, views, () => final, undefined, log);
  const cmp = compare(base.runs, all.runs);
  lines.push('\n### Ngưỡng chọn trên mọi người tập\n');
  for (const d of DECLARATIONS) {
    const k = keyOf(d);
    const lb = lowerBound(base.ratios.filter((r) => r.key === k));
    lines.push(
      `- ${k}: ${MARGIN} × p1 = ${lb === null ? '—' : lb.toFixed(3)} → **min ${final.get(k)?.min?.toFixed(2) ?? '—'}** (${d.unit})`
    );
  }
  lines.push(
    `- Mọi lượt: đúng ${cmp.exactBase}/${cmp.runs} → ${cmp.exactNext}/${cmp.runs}; mất ${cmp.lost.length}; thêm ${cmp.gained.length}; rep ảo clip âm ${cmp.phantomBase} → ${cmp.phantomNext}.`
  );
  const negBy = new Map<string, [number, number]>();
  const bmap = new Map(base.runs.map((r) => [runKey(r), r]));
  for (const r of all.runs) {
    if (r.kind !== 'negative') continue;
    const o = bmap.get(runKey(r))!;
    const k = `${r.clipId} (${r.exercise})`;
    const v = negBy.get(k) ?? [0, 0];
    negBy.set(k, [v[0] + o.predReps, v[1] + r.predReps]);
  }
  const moved = [...negBy].filter(([, [a, b]]) => a || b);
  lines.push(
    `- Clip âm có rep ảo (tổng mọi lượt, trước → sau): ${moved.length ? moved.map(([k, [a, b]]) => `${k} ${a} → ${b}`).join('; ') : 'không có'}.`
  );
  lines.push(
    `- Luật giữ ngưỡng: LOSO mất ${lostTotal} lượt → ${lostTotal === 0 ? '**dùng ngưỡng**' : '**không dùng ngưỡng** (báo cáo)'}.`
  );
  const out = lines.join('\n');
  console.log(out);
  if (oi >= 0) {
    writeFileSync(
      argv[oi + 1]!,
      JSON.stringify({
        final: Object.fromEntries(final),
        folds: Object.fromEntries(
          [...foldBounds].map(([s, m]) => [s, Object.fromEntries(m)])
        ),
        lostTotal,
        report: out,
      })
    );
  }
}

/** The definition without any declared start posture. */
export function stripStart(def: ExerciseDef): ExerciseDef {
  if (!def.counter) return def;
  const signals = Object.fromEntries(
    Object.entries(def.counter.signals).map(([v, list]) => [
      v,
      list?.map(({ start: _start, ...s }) => s),
    ])
  );
  return { ...def, counter: { ...def.counter, signals } };
}

if (require.main === module) main(process.argv.slice(2));
