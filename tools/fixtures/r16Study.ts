/**
 * R16 diagnosis (dev only): how well the engine generalises across people.
 *
 *   bun tools/fixtures/r16Study.ts faults      # push-up fault LOSO
 *   bun tools/fixtures/r16Study.ts phantom     # negatives × 4 exercises
 *   bun tools/fixtures/r16Study.ts counting    # core group, perturbations
 *
 * Every number comes from the committed dev fixtures (`mp-full` and its
 * frame-skip replays); nothing here reads a holdout clip.
 */
import * as path from 'node:path';
import { readFileSync } from 'node:fs';
import type { CycleTrace, ExerciseDef, LineFaultMode, PoseFrame } from '@gfe/core';
import { lineDeviation, LandmarkSmoother, resolvePoint } from '@gfe/core';
import { SideSelector } from '../../packages/core/src/measures';
import {
  loadClips,
  loadDefs,
  predictWithEngine,
  readManifestViews,
  isOnSetup,
  scoreClip,
  type Clip,
  type ClipResult,
  type EvalEngineOptions,
} from './evalLib';
import { addNoise } from './simulate';
import { transformFrames, type Condition } from './gates';

const ROOT = path.resolve(__dirname, '../..');
const FIX = path.join(ROOT, 'fixtures');

/** Manifest `person` of every clip id. */
export function readManifestPersons(file: string): Map<string, string> {
  const text = readFileSync(file, 'utf8');
  const out = new Map<string, string>();
  for (const block of text.split(/\n {2}- id: /).slice(1)) {
    const id = block.split('\n')[0]!.trim();
    const m = block.match(/\n {4}person: *([^\s#]+)/);
    if (m) out.set(id, m[1]!);
  }
  return out;
}

const PERSONS = readManifestPersons(
  path.join(ROOT, 'tools/fixtures/manifest.yaml')
);
const VIEWS = readManifestViews(
  path.join(ROOT, 'tools/fixtures/manifest.yaml')
);
export const personOf = (clipId: string): string => {
  const p = PERSONS.get(clipId);
  if (!p) throw new Error(`${clipId}: no person in the manifest`);
  return p;
};

const dev = (c: Clip) => c.labels.split === 'dev';
export const loadDev = (detector = 'mp-full'): Clip[] =>
  loadClips(FIX, detector).filter(dev);
export const DEFS = loadDefs(path.join(ROOT, 'content/exercises'));

export function seeds(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i + 1);
}

/** A copy of `def` with the push-up line rules at the given thresholds. */
export function withLineThresholds(
  def: ExerciseDef,
  maxDeg: Readonly<Record<string, number>>
): ExerciseDef {
  return {
    ...def,
    formRules: def.formRules.map((r) =>
      r.type === 'lineDeviation' && maxDeg[r.id] !== undefined
        ? { ...r, maxDeg: maxDeg[r.id]! }
        : r
    ),
  };
}

export function runOne(
  clip: Clip,
  frames: PoseFrame[],
  def: ExerciseDef,
  opts: EvalEngineOptions = {}
): ClipResult[] {
  const moved = { ...clip, frames };
  return clip.labels.evaluate
    .filter((ev) => ev.exercise === def.id)
    .map((ev) =>
      scoreClip(
        moved,
        ev,
        def,
        VIEWS.get(clip.id) ?? null,
        predictWithEngine(moved, def, opts)
      )
    );
}

// ---------------------------------------------------------------- faults

/** Push-up clips whose faults are fully labelled (precision is scored there). */
export const faultClips = (clips: readonly Clip[]) =>
  clips.filter((c) =>
    c.labels.evaluate.some(
      (e) => e.exercise === 'pushup' && e.faultsComplete === true
    )
  );

/**
 * Signed hip deviation (deg; + below the shoulder-ankle line = sag, − above
 * = pike) per frame, as the engine's rules read it: One Euro smoothed
 * landmarks, aspect-corrected points, sticky best side.
 */
export function hipDeviations(
  frames: readonly PoseFrame[],
  minVis = 0.3
): Array<{ t: number; d: number }> {
  const smoother = new LandmarkSmoother({ minVisibility: Math.min(0.1, minVis) });
  const sel = new SideSelector('best');
  const out: Array<{ t: number; d: number }> = [];
  for (const f of frames) {
    const aspect = f.width > 0 && f.height > 0 ? f.width / f.height : 1;
    const lm = smoother.smooth(f.lm, f.t);
    const side = sel.select(lm, ['shoulder', 'hip', 'ankle'] as never);
    const pts = ['shoulder', 'hip', 'ankle'].map((r) =>
      resolvePoint(lm, r as never, side, aspect)
    );
    if (pts.some((p) => !p || p.v < minVis)) continue;
    const dev = lineDeviation(pts[0]!, pts[1]!, pts[2]!);
    if (Number.isNaN(dev.deg)) continue;
    out.push({ t: f.t, d: dev.signed >= 0 ? dev.deg : -dev.deg });
  }
  return out;
}

type Tally = { tp: number; fp: number; hits: number; labels: number };
const zero = (): Tally => ({ tp: 0, fp: 0, hits: 0, labels: 0 });
const add = (a: Tally, r: ClipResult) => {
  a.tp += r.faultTruePos;
  a.fp += r.faultFalsePos;
  a.hits += r.faultHits + (r.mildFaultHits ?? 0);
  a.labels += r.faultHits + r.faultMisses + (r.mildFaultHits ?? 0) + (r.mildFaultMisses ?? 0);
};
const pct = (n: number, d: number) =>
  d ? `${Math.round((100 * n) / d)}%` : '—';

function faultsStudy(): void {
  const def = DEFS.get('pushup')!;
  const native = faultClips(loadDev());
  const g6 = (lvl: string) => faultClips(loadDev(`mp-full-g6-${lvl}`));
  const persons = [...new Set(native.map((c) => personOf(c.id)))].sort();

  // 1. Per clip: the engine-view hip deviation inside reps (median of
  // per-rep medians, and the per-rep median range) and episodes.
  console.log('### Độ lệch hông theo clip (mp-full, tốc độ gốc, trong rep)\n');
  console.log(
    '| Clip | Người | Nhãn | Trung vị (rep) | Rep thấp nhất – cao nhất | Lượt phát hiện đúng / ảo |'
  );
  console.log('|---|---|---|---|---|---|');
  const medians = new Map<string, number>();
  for (const c of native) {
    const p = predictWithEngine(c, def);
    const r = runOne(c, c.frames, def)[0]!;
    const devs = hipDeviations(c.frames);
    const reps = (p.repCycleEnds ?? []).map((end, i, a) => {
      const from = i === 0 ? -Infinity : a[i - 1]!;
      const xs = devs.filter((x) => x.t > from && x.t <= end).map((x) => x.d).sort((u, v) => u - v);
      return xs.length ? xs[Math.floor(xs.length / 2)]! : NaN;
    }).filter((x) => !Number.isNaN(x)).sort((u, v) => u - v);
    const med = reps.length ? reps[Math.floor(reps.length / 2)]! : NaN;
    medians.set(c.id, med);
    const ev = c.labels.evaluate.find((e) => e.exercise === 'pushup')!;
    const lab =
      (ev.faults ?? []).map((f) => `${f.ruleId.split('.')[1]} ${f.grade ?? 'clear'}`).join(', ') ||
      'không';
    console.log(
      `| ${c.id} | ${personOf(c.id)} | ${lab} | ${med.toFixed(1)}° | ${reps.length ? `${reps[0]!.toFixed(1)} – ${reps[reps.length - 1]!.toFixed(1)}` : '—'}° | ${r.faultTruePos} / ${r.faultFalsePos} |`
    );
  }

  // 2. The R06 rule: sag threshold = smallest multiple of 5° above the
  // largest per-clip median rep-bottom sag among clips without a sag label.
  const sagRule = (train: readonly Clip[]) => {
    let worst = -Infinity;
    for (const c of train) {
      const ev = c.labels.evaluate.find((e) => e.exercise === 'pushup')!;
      if ((ev.faults ?? []).some((f) => f.ruleId === 'pushup.hipSag')) continue;
      worst = Math.max(worst, medians.get(c.id) ?? -Infinity);
    }
    return (Math.floor(worst / 5) + 1) * 5;
  };
  const allSag = sagRule(native);
  console.log(
    `\nLuật R06 trên mọi người dev: hipSag = ${allSag}° (nội dung: 15°); hipPike giữ 20° (R04, không suy từ dữ liệu).\n`
  );

  // 3. LOSO: thresholds from the others, scored on the held-out person,
  // under every condition.
  type Cond = { name: string; frames: (c: Clip, seed: number) => PoseFrame[] | null; seeds: number[]; clips?: () => Clip[] };
  const g6Clips = new Map<string, Map<string, Clip>>();
  for (const lvl of ['15', '10', '7.5']) {
    g6Clips.set(lvl, new Map(g6(lvl).map((c) => [c.id, c])));
  }
  const conds: Cond[] = [
    { name: 'gốc', frames: (c) => c.frames, seeds: [1] },
    ...[0.002, 0.004, 0.006].map((sigma) => ({
      name: `σ ${sigma}`,
      frames: (c: Clip, s: number) => addNoise(c.frames, { sigma }, s),
      seeds: seeds(30),
    })),
    ...['15', '10', '7.5'].map((lvl) => ({
      name: `g6 ${lvl}`,
      frames: (c: Clip) => g6Clips.get(lvl)!.get(c.id)?.frames ?? null,
      seeds: [1],
    })),
    {
      name: 'ô G5 σ 0,004 10 khung/s',
      frames: (c: Clip, s: number) =>
        transformFrames(
          c.frames,
          { cell: { cameraFps: 30, busyMs: 78 }, noise: { sigma: 0.004 } } as Condition,
          s
        ),
      seeds: seeds(30),
    },
  ];
  console.log('### LOSO lỗi push-up (ngưỡng đặt lại không có người bị bỏ)\n');
  console.log(
    `| Điều kiện | ${persons.map((p) => p.replace('mendeley-', '')).join(' | ')} | Gộp LOSO | Gộp ngưỡng nội dung |`
  );
  console.log(`|${'---|'.repeat(persons.length + 3)}`);
  const chosen = new Map(
    persons.map((p) => [p, sagRule(native.filter((c) => personOf(c.id) !== p))])
  );
  for (const cond of conds) {
    const per = new Map(persons.map((p) => [p, zero()]));
    const tot = zero();
    const totContent = zero();
    for (const c of native) {
      const p = personOf(c.id);
      const loDef = withLineThresholds(def, {
        'pushup.hipSag': chosen.get(p)!,
        'pushup.hipPike': 20,
      });
      for (const s of cond.seeds) {
        const fr = cond.frames(c, s);
        if (!fr) continue;
        for (const r of runOne(c, fr, loDef)) {
          add(per.get(p)!, r);
          add(tot, r);
        }
        for (const r of runOne(c, fr, def)) add(totContent, r);
      }
    }
    const cell = (t: Tally) => `${pct(t.tp, t.tp + t.fp)} (${t.tp}/${t.tp + t.fp})`;
    console.log(
      `| ${cond.name} | ${persons.map((p) => cell(per.get(p)!)).join(' | ')} | ${cell(tot)} | ${cell(totContent)} |`
    );
  }
  console.log(
    `\nNgưỡng hipSag theo lần bỏ: ${persons.map((p) => `${p.replace('mendeley-', '')} ${chosen.get(p)}°`).join(', ')}`
  );

  // 4. Threshold sweep per rule and person (native + σ 0.004 × 10 seeds):
  // episodes right / wrong, labels hit (clear + mild).
  console.log('\n### Quét ngưỡng theo luật và người (gốc + σ 0,004 × 10 seed)\n');
  for (const [rule, other, grid] of [
    ['pushup.hipSag', 'pushup.hipPike', [10, 12.5, 15, 17.5, 20, 22.5, 25, 30]],
    ['pushup.hipPike', 'pushup.hipSag', [10, 15, 20, 25, 30]],
  ] as const) {
    console.log(`\n**${rule}** (luật kia tắt)\n`);
    console.log(`| Ngưỡng | ${persons.map((p) => p.replace('mendeley-', '')).join(' | ')} | Gộp |`);
    console.log(`|${'---|'.repeat(persons.length + 2)}`);
    for (const th of grid) {
      const d = withLineThresholds(def, { [rule]: th, [other]: 1e9 });
      const per = new Map(persons.map((p) => [p, zero()]));
      const tot = zero();
      for (const c of native) {
        for (const s of [0, ...seeds(10)]) {
          const fr = s === 0 ? c.frames : addNoise(c.frames, { sigma: 0.004 }, s);
          for (const r of runOne(c, fr, d)) {
            add(per.get(personOf(c.id))!, r);
            add(tot, r);
          }
        }
      }
      const cell = (t: Tally) => `${t.tp}/${t.fp} · ${t.hits}/${t.labels}`;
      console.log(`| ${th}° | ${persons.map((p) => cell(per.get(p)!)).join(' | ')} | ${cell(tot)} ${pct(tot.tp, tot.tp + tot.fp)} |`);
    }
  }
}

// --------------------------------------------------------------- main

// ------------------------------------------------- ADR-0024 selection (M1)

export type FaultCandidate = {
  name: string;
  lineFaults: LineFaultMode;
  /** Margin over the rule's value (deg); null = the R06 rule (baseline). */
  margin: number | null;
};

export const FAULT_CANDIDATES: readonly FaultCandidate[] = [
  { name: 'hiện tại (frame, luật R06)', lineFaults: { mode: 'frame' }, margin: null },
  ...(['frame', 'rep1', 'rep2'] as const).flatMap((m) =>
    [0, 2.5, 5, 7.5].map((margin) => ({
      name: `${m} m ${margin}`,
      lineFaults:
        m === 'frame'
          ? ({ mode: 'frame' } as const)
          : ({ mode: 'rep', consecutive: m === 'rep1' ? 1 : 2 } as const),
      margin,
    }))
  ),
];

const SAG = 'pushup.hipSag';
const PIKE = 'pushup.hipPike';
const ceilStep = (x: number, step: number) => Math.ceil(x / step - 1e-9) * step;

/**
 * Per-rep hipSag values (ADR-0024 statistic) of the fault-complete clips
 * without a hipSag label, per person, at the threshold-rule conditions
 * (native, σ 0.003 / 0.005 × seeds 1–10): the max over all reps, and the
 * largest per-clip median (the R06 statistic).
 */
export function sagRuleStats(clips: readonly Clip[]): Map<string, { max: number; clipMedianMax: number }> {
  const def = DEFS.get('pushup')!;
  const out = new Map<string, { max: number; clipMedianMax: number }>();
  for (const c of faultClips(clips)) {
    const ev = c.labels.evaluate.find((e) => e.exercise === 'pushup')!;
    if ((ev.faults ?? []).some((f) => f.ruleId === SAG)) continue;
    const p = personOf(c.id);
    const o = out.get(p) ?? { max: -Infinity, clipMedianMax: -Infinity };
    const conds: Array<PoseFrame[]> = [c.frames];
    for (const sigma of [0.003, 0.005]) {
      for (const sd of seeds(10)) conds.push(addNoise(c.frames, { sigma }, sd));
    }
    conds.forEach((fr, i) => {
      const vals: number[] = [];
      predictWithEngine({ ...c, frames: fr }, def, {
        lineFaults: { mode: 'rep', consecutive: 1 },
        onRuleRep: (id, v) => {
          if (id === SAG) vals.push(v);
        },
      });
      if (!vals.length) return;
      o.max = Math.max(o.max, ...vals);
      if (i === 0) {
        const s2 = [...vals].sort((a, b) => a - b);
        o.clipMedianMax = Math.max(o.clipMedianMax, s2[Math.floor(s2.length / 2)]!);
      }
    });
    out.set(p, o);
  }
  return out;
}

export function sagThreshold(
  stats: Map<string, { max: number; clipMedianMax: number }>,
  persons: readonly string[],
  margin: number | null
): number {
  const xs = persons.map((p) => stats.get(p)).filter((x) => x !== undefined);
  if (margin === null) {
    const worst = Math.max(...xs.map((x) => x!.clipMedianMax));
    return (Math.floor(worst / 5) + 1) * 5;
  }
  return ceilStep(Math.max(...xs.map((x) => x!.max)), 2.5) + margin;
}

type FTally = Tally & { clearHits: number; clearLabels: number; mildHits: number; mildLabels: number };
const fzero = (): FTally => ({ ...zero(), clearHits: 0, clearLabels: 0, mildHits: 0, mildLabels: 0 });
const fadd = (a: FTally, r: ClipResult) => {
  add(a, r);
  a.clearHits += r.faultHits;
  a.clearLabels += r.faultHits + r.faultMisses;
  a.mildHits += r.mildFaultHits ?? 0;
  a.mildLabels += (r.mildFaultHits ?? 0) + (r.mildFaultMisses ?? 0);
};

function faultConditions(): Array<{ name: string; seeds: number[]; frames: (c: Clip, s: number) => PoseFrame[] | null }> {
  const g6 = new Map<string, Map<string, Clip>>();
  for (const lvl of ['15', '10', '7.5']) {
    g6.set(lvl, new Map(faultClips(loadDev(`mp-full-g6-${lvl}`)).map((c) => [c.id, c])));
  }
  return [
    { name: 'gốc', seeds: [1], frames: (c) => c.frames },
    ...[0.002, 0.004, 0.006].map((sigma) => ({
      name: `σ ${sigma}`,
      seeds: seeds(30),
      frames: (c: Clip, s: number) => addNoise(c.frames, { sigma }, s),
    })),
    ...['15', '10', '7.5'].map((lvl) => ({
      name: `g6 ${lvl}`,
      seeds: [1],
      frames: (c: Clip) => g6.get(lvl)!.get(c.id)?.frames ?? null,
    })),
    {
      name: 'ô G5 10 σ 0,004',
      seeds: seeds(30),
      frames: (c: Clip, s: number) =>
        transformFrames(c.frames, { cell: { cameraFps: 30, busyMs: 78 }, noise: { sigma: 0.004 } } as Condition, s),
    },
  ];
}

function selectFaults(): void {
  const def = DEFS.get('pushup')!;
  const clips = faultClips(loadDev());
  const persons = [...new Set(clips.map((c) => personOf(c.id)))].sort();
  const stats = sagRuleStats(clips);
  console.log('### Thống kê luật ngưỡng (giá trị theo rep, clip không gắn hipSag)\n');
  console.log('| Người | Lớn nhất mọi rep | Trung vị clip lớn nhất (gốc) |');
  console.log('|---|---|---|');
  for (const [p, o] of [...stats.entries()].sort()) {
    console.log(`| ${p} | ${o.max.toFixed(2)}° | ${o.clipMedianMax.toFixed(2)}° |`);
  }
  const conds = faultConditions();
  // Frames of every condition, computed once.
  const frames = new Map<string, PoseFrame[][]>();
  for (const c of clips) {
    const all: PoseFrame[][] = [];
    for (const cond of conds) for (const sd of cond.seeds) {
      const fr = cond.frames(c, sd);
      if (fr) all.push(fr);
    }
    frames.set(c.id, all);
  }
  console.log('\n### LOSO theo ứng viên (gộp mọi điều kiện; TP/FP lượt)\n');
  console.log(`| Ứng viên | Ngưỡng cả dev | Ngưỡng LOSO | ${persons.map((p) => p.replace('mendeley-', '')).join(' | ')} | Người kém nhất | Gộp | Nhãn rõ trúng | Nhãn nhẹ trúng |`);
  console.log(`|${'---|'.repeat(persons.length + 7)}`);
  for (const cand of FAULT_CANDIDATES) {
    const per = new Map(persons.map((p) => [p, fzero()]));
    const tot = fzero();
    const ths: number[] = [];
    for (const p of persons) {
      const th = sagThreshold(stats, persons.filter((q) => q !== p), cand.margin);
      ths.push(th);
      const d = withLineThresholds(def, { [SAG]: th, [PIKE]: 20 });
      for (const c of clips.filter((x) => personOf(x.id) === p)) {
        for (const fr of frames.get(c.id)!) {
          for (const r of runOne(c, fr, d, { lineFaults: cand.lineFaults })) {
            fadd(per.get(p)!, r);
            fadd(tot, r);
          }
        }
      }
    }
    const prec = (t: Tally) => (t.tp + t.fp ? t.tp / (t.tp + t.fp) : null);
    const worst = Math.min(...persons.map((p) => prec(per.get(p)!)).filter((x): x is number => x !== null));
    const cell = (t: Tally) => `${pct(t.tp, t.tp + t.fp)} (${t.tp}/${t.fp})`;
    console.log(
      `| ${cand.name} | ${sagThreshold(stats, persons, cand.margin)}° | ${ths.join('/')} | ${persons.map((p) => cell(per.get(p)!)).join(' | ')} | ${Number.isFinite(worst) ? `${Math.round(worst * 100)}%` : '—'} | ${cell(tot)} | ${tot.clearHits}/${tot.clearLabels} = ${pct(tot.clearHits, tot.clearLabels)} | ${tot.mildHits}/${tot.mildLabels} |`
    );
  }
}

// --------------------------------------------------------------- phantom

export const PHANTOM_EXERCISES = ['squat', 'pushup', 'lunge', 'situp'] as const;

/** Every dev negative clip, scored as each of the four rep exercises. */
export const negatives = (clips: readonly Clip[]) =>
  clips.filter((c) => c.labels.evaluate.every((e) => e.kind === 'negative'));

/** Reps counted and the largest evidence a held chain reached (no set). */
export function phantomRun(
  frames: PoseFrame[],
  def: ExerciseDef,
  opts: EvalEngineOptions = {}
): { reps: number; maxEvidence: number; refused: number } {
  let maxEvidence = 0;
  let refused = 0;
  const p = predictWithEngine(
    { id: 'x', synthetic: false, frames, labels: { id: 'x', evaluate: [], method: '', labeledBy: '', reviewed: true } },
    def,
    {
      ...opts,
      onCycle: (c: CycleTrace) => {
        if (!c.setOpen && !c.opened) maxEvidence = Math.max(maxEvidence, c.evidence);
        if (c.opened) maxEvidence = Math.max(maxEvidence, 2);
        if (c.startRefused) refused++;
      },
    }
  );
  return { reps: p.reps, maxEvidence, refused };
}

type PCond = { name: string; seeds: number[]; frames: (c: Clip, s: number) => PoseFrame[] | null };

export function phantomConditions(): PCond[] {
  const g6 = new Map<string, Map<string, Clip>>();
  for (const lvl of ['15', '10', '7.5']) {
    g6.set(lvl, new Map(negatives(loadDev(`mp-full-g6-${lvl}`)).map((c) => [c.id, c])));
  }
  const cells: Array<[string, { cameraFps: number; busyMs: number }]> = [
    ['15 (30/59)', { cameraFps: 30, busyMs: 59 }],
    ['15 (15/59)', { cameraFps: 15, busyMs: 59 }],
    ['10 (30/78)', { cameraFps: 30, busyMs: 78 }],
  ];
  return [
    { name: 'sạch', seeds: [1], frames: (c) => c.frames },
    ...[0.002, 0.004, 0.006].map((sigma) => ({
      name: `σ ${sigma}`,
      seeds: seeds(30),
      frames: (c: Clip, s: number) => addNoise(c.frames, { sigma }, s),
    })),
    ...['15', '10', '7.5'].map((lvl) => ({
      name: `g6 ${lvl}`,
      seeds: [1],
      frames: (c: Clip) => g6.get(lvl)!.get(c.id)?.frames ?? null,
    })),
    ...cells.flatMap(([n, cell]) =>
      [0.002, 0.004].map((sigma) => ({
        name: `ô G5 ${n} σ ${sigma}`,
        seeds: seeds(30),
        frames: (c: Clip, s: number) =>
          transformFrames(c.frames, { cell, noise: { sigma } } as Condition, s),
      }))
    ),
  ];
}

function phantomStudy(): void {
  const negs = negatives(loadDev());
  const conds = phantomConditions();
  console.log(`### Rep ảo trên ${negs.length} clip âm dev × 4 bài\n`);
  console.log('| Điều kiện | Bài | Lượt | Rep ảo (tổng) | Lượt có rep ảo | Bằng chứng lớn nhất (ngưỡng 2) | Clip gần ngưỡng nhất |');
  console.log('|---|---|---|---|---|---|---|');
  const closest = new Map<string, number>();
  for (const cond of conds) {
    for (const ex of PHANTOM_EXERCISES) {
      const def = DEFS.get(ex)!;
      let runs = 0;
      let reps = 0;
      let bad = 0;
      let maxEv = 0;
      let maxClip = '';
      for (const c of negs) {
        for (const s of cond.seeds) {
          const fr = cond.frames(c, s);
          if (!fr) continue;
          const r = phantomRun(fr, def);
          runs++;
          reps += r.reps;
          if (r.reps) bad++;
          if (r.maxEvidence > maxEv) {
            maxEv = r.maxEvidence;
            maxClip = c.id;
          }
          const k = `${c.id}:${ex}`;
          closest.set(k, Math.max(closest.get(k) ?? 0, r.maxEvidence));
        }
      }
      console.log(`| ${cond.name} | ${ex} | ${runs} | ${reps} | ${bad} | ${maxEv.toFixed(2)} | ${maxClip.replace('neg-mmfit-', '')} |`);
    }
  }
  console.log('\n### Bằng chứng lớn nhất theo clip × bài (mọi điều kiện)\n');
  console.log('| Clip:bài | Bằng chứng lớn nhất |');
  console.log('|---|---|');
  for (const [k, v] of [...closest.entries()].filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1])) {
    console.log(`| ${k.replace('neg-mmfit-', '')} | ${v.toFixed(2)} |`);
  }
}

// -------------------------------------------------------------- counting

/** Geometric / timing perturbation of a clip's frames (image coordinates). */
export type Perturb = {
  name: string;
  scale?: number;
  dx?: number;
  dy?: number;
  /** Camera roll, degrees (in pixel space). */
  rollDeg?: number;
  /** Horizontal squeeze about the centre (yaw-like). */
  squeezeX?: number;
  mirror?: boolean;
  /** Time stretch: >1 = slower movement. */
  tempo?: number;
  /** Drop this much from the start of the clip (ms): reps begin sooner. */
  trimStartMs?: number;
};

export function perturb(frames: readonly PoseFrame[], p: Perturb): PoseFrame[] {
  const s = p.scale ?? 1;
  const rad = ((p.rollDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const t0 = (frames[0]?.t ?? 0) + (p.trimStartMs ?? 0);
  return frames.filter((f) => f.t >= t0).map((f) => {
    const w = f.width > 0 ? f.width : 1;
    const h = f.height > 0 ? f.height : 1;
    const lm = f.lm.map((q) => {
      if (q.v <= 0) return q;
      let x = (q.x - 0.5) * w;
      let y = (q.y - 0.5) * h;
      if (p.mirror) x = -x;
      x *= p.squeezeX ?? 1;
      const rx = x * cos - y * sin;
      const ry = x * sin + y * cos;
      x = rx * s;
      y = ry * s;
      return { ...q, x: x / w + 0.5 + (p.dx ?? 0), y: y / h + 0.5 + (p.dy ?? 0) };
    });
    return { ...f, t: f.t * (p.tempo ?? 1), lm };
  });
}

export const PERTURBATIONS: readonly Perturb[] = [
  { name: 'gốc' },
  { name: 'xa ×0,7', scale: 0.7 },
  { name: 'gần ×1,2', scale: 1.2 },
  { name: 'lệch trái 0,15', dx: -0.15 },
  { name: 'lệch phải 0,15', dx: 0.15 },
  { name: 'cao 0,1', dy: -0.1 },
  { name: 'nghiêng máy 8°', rollDeg: 8 },
  { name: 'nghiêng máy −8°', rollDeg: -8 },
  { name: 'soi gương', mirror: true },
  { name: 'ép ngang ×0,85', squeezeX: 0.85 },
  { name: 'chậm ×1,5', tempo: 1.5 },
  { name: 'chậm ×1,25', tempo: 1.25 },
  { name: 'chậm ×1,1', tempo: 1.1 },
  { name: 'nhanh ×0,9', tempo: 0.9 },
  { name: 'nhanh ×0,8', tempo: 0.8 },
  { name: 'nhanh ×0,7', tempo: 0.7 },
  { name: 'bỏ 0,5 s đầu', trimStartMs: 500 },
  { name: 'bỏ 1 s đầu', trimStartMs: 1000 },
];

const coreRuns = (clips: readonly Clip[]) =>
  clips.flatMap((c) =>
    c.labels.evaluate
      .filter(
        (e) =>
          (e.exercise === 'squat' || e.exercise === 'pushup') &&
          e.kind !== 'negative' &&
          isOnSetup(DEFS.get(e.exercise)!, VIEWS.get(c.id) ?? null)
      )
      .map((e) => ({ clip: c, ev: e }))
  );

function countingStudy(): void {
  const runs = coreRuns(loadDev());
  console.log(`### Nhóm lõi dưới nhiễu loạn (${runs.length} lượt; sạch và σ 0,004 × 5 seed)\n`);
  console.log('| Nhiễu loạn | Squat đúng (sạch) | Push-up đúng (sạch) | Lõi đúng σ 0,004 (5 seed) | Lượt chuyển hẹn giờ (6 × 48) | Clip sai (sạch) |');
  console.log('|---|---|---|---|---|---|');
  for (const p of PERTURBATIONS) {
    let sq = 0;
    let sqN = 0;
    let pu = 0;
    let puN = 0;
    const wrong: string[] = [];
    const noisy: number[] = [];
    let timer = 0;
    for (const { clip, ev } of runs) {
      const def = DEFS.get(ev.exercise)!;
      const fr = perturb(clip.frames, p);
      const pred = predictWithEngine({ ...clip, frames: fr }, def);
      const ok = pred.reps === ev.reps || (ev.repsAlt ?? []).includes(pred.reps);
      if (pred.timerModeAt !== undefined) timer++;
      if (ev.exercise === 'squat') {
        sqN++;
        if (ok) sq++;
      } else {
        puN++;
        if (ok) pu++;
      }
      if (!ok) wrong.push(`${clip.id.replace('-mendeley', '').replace('-side', '')} ${ev.reps}→${pred.reps}`);
    }
    for (const sd of seeds(5)) {
      let n = 0;
      for (const { clip, ev } of runs) {
        const def = DEFS.get(ev.exercise)!;
        const fr = addNoise(perturb(clip.frames, p), { sigma: 0.004 }, sd);
        const q = predictWithEngine({ ...clip, frames: fr }, def);
        if (q.reps === ev.reps) n++;
        if (q.timerModeAt !== undefined) timer++;
      }
      noisy.push(n);
    }
    console.log(`| ${p.name} | ${sq}/${sqN} | ${pu}/${puN} | ${noisy.join(' ')} | ${timer} | ${wrong.join('; ')} |`);
  }
}

// ------------------------------------------------- ADR-0024 selection (M2)

/** The P set of ADR-0024: rest before rep 1 × tempo, clean + σ 0.004 × 5. */
export function floorStudy(readyMs: number, verbose = false): { exact: number; runs: number; lostSets: string[]; persons: Set<string> } {
  const runs = coreRuns(loadDev());
  let exact = 0;
  let total = 0;
  const lostSets: string[] = [];
  const persons = new Set<string>();
  for (const { clip, ev } of runs) {
    const def = DEFS.get(ev.exercise)!;
    for (const tempo of [1, 0.9, 0.8]) {
      const base = perturb(clip.frames, { name: '', tempo });
      // Rep 1 start from the current engine on the unperturbed lead.
      let first = base[0]!.t;
      let seen = false;
      predictWithEngine({ ...clip, frames: base }, def, {
        onCycle: (c) => {
          if (!seen) first = c.startT;
          seen = true;
        },
      });
      for (const lead of [Infinity, 1500, 1000, 700]) {
        const fr = base.filter((f) => f.t >= first - lead);
        for (const sd of [0, ...seeds(5)]) {
          const x = sd === 0 ? fr : addNoise(fr, { sigma: 0.004 }, sd);
          const p = predictWithEngine({ ...clip, frames: x }, def, { noiseReadyMs: readyMs });
          total++;
          if (p.reps === ev.reps) exact++;
          else if (p.reps === 0) {
            lostSets.push(`${clip.id} ×${tempo} lead ${lead} seed ${sd}`);
            persons.add(personOf(clip.id));
          }
        }
      }
    }
  }
  if (verbose) for (const l of lostSets) console.log(`  mất cả hiệp: ${l}`);
  return { exact, runs: total, lostSets, persons };
}

function selectFloor(): void {
  console.log('### Cơ chế 2: lượt đúng trên bộ P (48 lượt lõi × 12 nhiễu loạn × 6)\n');
  console.log('| D | Lượt đúng | Lượt mất cả hiệp (0 rep) | Người có lượt mất cả hiệp |');
  console.log('|---|---|---|---|');
  for (const d of [0, 1000, 1500]) {
    const r = floorStudy(d);
    console.log(`| ${d === 0 ? '500 (hiện tại: một cửa sổ)' : d} | ${r.exact}/${r.runs} | ${r.lostSets.length} | ${[...r.persons].sort().join(', ') || '—'} |`);
  }
}

/** Phantom check of one engine option set over every F3 condition. */
function phantomCheck(opts: EvalEngineOptions, label: string): void {
  const negs = negatives(loadDev());
  let reps = 0;
  let runs = 0;
  const bad = new Map<string, number>();
  for (const cond of phantomConditions()) {
    for (const ex of PHANTOM_EXERCISES) {
      const def = DEFS.get(ex)!;
      for (const c of negs) {
        for (const sd of cond.seeds) {
          const fr = cond.frames(c, sd);
          if (!fr) continue;
          const r = phantomRun(fr, def, opts);
          runs++;
          reps += r.reps;
          if (r.reps) bad.set(`${cond.name} ${c.id}:${ex}`, r.reps);
        }
      }
    }
  }
  console.log(`${label}: ${runs} lượt, rep ảo ${reps}${bad.size ? ` ${JSON.stringify([...bad.entries()].slice(0, 10))}` : ''}`);
}

const cmd = process.argv[2];
if (cmd === 'select-floor') selectFloor();
else if (cmd === 'phantom-check') phantomCheck({ noiseReadyMs: Number(process.argv[3] ?? 0) }, `D ${process.argv[3] ?? 0}`);
else
if (cmd === 'select-faults') selectFaults();
else if (cmd === 'counting') countingStudy();
else if (cmd === 'faults') faultsStudy();
else if (cmd === 'phantom') phantomStudy();
else console.log('usage: r16Study.ts faults|phantom|counting');

export type { CycleTrace };
