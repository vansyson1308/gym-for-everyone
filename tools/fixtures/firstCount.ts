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
 *
 * R11 (ADR-0011, QC-R10 mục 3), `--provisional`: the same count with the
 * provisional events (REP_PENDING shows a number before the set opens),
 * without and with a 1 s hold of the start posture before the coach's "go"
 * (the first frame repeated for HOLD_MS with white noise HOLD_SIGMA, the
 * engine armed at its end, so the noise is measured before arm()). Also
 * the provisional numbers shown and cancelled on positive sets and on
 * negative clips. Report only.
 */
import * as path from 'node:path';
import {
  ExerciseEngine,
  sourceSupport,
  type EngineEvent,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import {
  isOnSetup,
  loadClips,
  loadDefs,
  readManifestViews,
  repsDoneAtFirstCount,
  type Clip,
  type ClipResult,
} from './evalLib';
import { runCondition, transformFrames, type Condition } from './gates';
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

/** R11 hold of the start posture before "go" (report only). */
export const HOLD_MS = 1000;
export const HOLD_SIGMA = 0.002;

/** `clip`'s frames with `holdMs` of its first frame, noisy, before them. */
export function withHold(
  frames: readonly PoseFrame[],
  holdMs: number,
  sigma: number,
  seed: number
): PoseFrame[] {
  if (holdMs <= 0 || frames.length < 2) return [...frames];
  const f0 = frames[0]!;
  const dt = Math.max(1, frames[1]!.t - f0.t);
  const hold: PoseFrame[] = [];
  for (let t = f0.t - holdMs; t < f0.t - dt / 2; t += dt) {
    hold.push({ ...f0, t });
  }
  return [...transformFrames(hold, { noise: { sigma } }, seed), ...frames];
}

export type ProvisionalRun = {
  /** Counted reps whose cycle ended by the first REP_DONE (R10). */
  beforeDone: number | null;
  /** … by the first number shown (REP_PENDING or REP_DONE). */
  beforeShown: number | null;
  pendings: number;
  cancels: number;
  reps: number;
};

/** One clip through the engine, armed at `armAt` (or from the start). */
export function provisionalRun(
  frames: readonly PoseFrame[],
  def: ExerciseDef,
  armAt: number | null
): ProvisionalRun | null {
  const source = frames[0]?.src ?? 'mediapipe';
  if (!sourceSupport(def, source).def) return null;
  const engine = new ExerciseEngine(def, { source, armed: armAt === null });
  const events: EngineEvent[] = [];
  for (const f of frames) {
    if (armAt !== null && !engine.armed && f.t >= armAt) engine.arm(f.t);
    events.push(...engine.process(f));
  }
  const noisy = events.findIndex((e) => e.type === 'SIGNAL_TOO_NOISY');
  const counted = noisy < 0 ? events : events.slice(0, noisy);
  const ends = counted.flatMap((e) =>
    e.type === 'REP_DONE' ? [e.rep.endT] : []
  );
  const firstDone = counted.find((e) => e.type === 'REP_DONE')?.t;
  const firstShown = counted.find(
    (e) => e.type === 'REP_DONE' || e.type === 'REP_PENDING'
  )?.t;
  return {
    beforeDone: repsDoneAtFirstCount(ends, firstDone),
    beforeShown: repsDoneAtFirstCount(ends, firstShown),
    pendings: counted.filter((e) => e.type === 'REP_PENDING').length,
    cancels: counted.filter((e) => e.type === 'REP_CANCELLED').length,
    reps: ends.length,
  };
}

const stat = (xs: readonly number[]) =>
  xs.length ? `${median(xs)} / ${Math.max(...xs)}` : '—';

export function provisionalReport(
  label: string,
  clips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  seeds: readonly number[] = DEFAULT_SEEDS
): string {
  const conds: Array<{ name: string; cond: Condition; seeds: number[] }> = [
    { name: 'tốc độ gốc', cond: {}, seeds: [0] },
    {
      name: '10 khung/s, mọi seed',
      cond: { cell: FPS_GRID['10']![0]! },
      seeds: [...seeds],
    },
  ];
  const out = [
    `### Số tạm — ${label} (dev, R11)`,
    '',
    `Số rep đã tập xong khi số đầu tiên hiện, mỗi set dương đúng setup: "chính thức" = sự kiện REP_DONE đầu tiên (như R10); "tạm" = sự kiện REP_PENDING hoặc REP_DONE đầu tiên. "Giữ ${HOLD_MS / 1000} s" = khung đầu lặp ${HOLD_MS} ms với nhiễu trắng σ ${HOLD_SIGMA}, engine arm ở cuối (đo nhiễu trước arm()). Trung vị / xấu nhất.`,
    '',
    '| Bài | Điều kiện | Giữ | Lượt | Chính thức | Tạm | Số tạm bị huỷ (tổng) |',
    '|---|---|---|---|---|---|---|',
  ];
  const neg = new Map<string, { pend: number; canc: number; reps: number }>();
  for (const c of conds) {
    for (const holdMs of [0, HOLD_MS]) {
      const by = new Map<
        string,
        { done: number[]; shown: number[]; canc: number; runs: number }
      >();
      for (const clip of clips) {
        if (clip.synthetic) continue;
        const view = views.get(clip.id) ?? null;
        for (const seed of c.seeds) {
          const raw = withHold(clip.frames, holdMs, HOLD_SIGMA, seed + 100);
          const frames =
            c.cond.cell === undefined
              ? raw
              : transformFrames(raw, c.cond, seed);
          const armAt = holdMs > 0 ? clip.frames[0]!.t : null;
          for (const ev of clip.labels.evaluate) {
            const def = defs.get(ev.exercise);
            if (!def || def.mode !== 'rep') continue;
            const r = provisionalRun(frames, def, armAt);
            if (!r) continue;
            if (ev.kind === 'negative') {
              if (c.cond.cell !== undefined) continue;
              const k = `${clip.id} (${ev.exercise}) giữ ${holdMs / 1000} s`;
              const v = neg.get(k) ?? { pend: 0, canc: 0, reps: 0 };
              neg.set(k, {
                pend: v.pend + r.pendings,
                canc: v.canc + r.cancels,
                reps: v.reps + r.reps,
              });
              continue;
            }
            if (!isOnSetup(def, view)) continue;
            const a = by.get(ev.exercise) ?? {
              done: [],
              shown: [],
              canc: 0,
              runs: 0,
            };
            a.runs++;
            if (r.beforeDone !== null) a.done.push(r.beforeDone);
            if (r.beforeShown !== null) a.shown.push(r.beforeShown);
            a.canc += r.cancels;
            by.set(ev.exercise, a);
          }
        }
      }
      for (const [ex, a] of [...by].sort((x, y) => x[0].localeCompare(y[0]))) {
        out.push(
          `| ${ex} | ${c.name} | ${holdMs ? `${holdMs / 1000} s` : 'không'} | ${a.runs} | ${stat(a.done)} | ${stat(a.shown)} | ${a.canc} |`
        );
      }
    }
  }
  out.push(
    '',
    'Clip âm, tốc độ gốc: số tạm đã hiện (REP_PENDING), bị huỷ, rep chính thức:',
    '',
    '| Clip (bài) | Số tạm hiện | Huỷ | Rep chính thức |',
    '|---|---|---|---|'
  );
  for (const [k, v] of [...neg].sort((x, y) => x[0].localeCompare(y[0]))) {
    if (v.pend || v.reps) {
      out.push(`| ${k} | ${v.pend} | ${v.canc} | ${v.reps} |`);
    }
  }
  const quiet = [...neg.values()].filter((v) => !v.pend && !v.reps).length;
  out.push('', `${quiet} cặp clip âm × bài khác: không hiện số nào.`, '');
  return out.join('\n');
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
  if (argv.includes('--provisional')) {
    process.stdout.write(
      provisionalReport(
        detector,
        clips,
        loadDefs(path.join(ROOT, 'content/exercises')),
        readManifestViews(path.join(ROOT, 'tools/fixtures/manifest.yaml')),
        seeds
      )
    );
    return;
  }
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
