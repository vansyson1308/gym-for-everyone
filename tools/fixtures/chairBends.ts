/**
 * R11 part B (QC-R10 "Quyết định PM" mục 2): can a body-proportion rule stop
 * a squat set from opening on `neg-mmfit-w20-chair-bends` (seated, bending
 * the trunk forward: the shoulders drop, the hips barely move)?
 *
 * Candidates, fixed before the measurement (each alone, never stacked):
 * - `hipShoulder`: hip drop ÷ shoulder drop over the cycle. A squat lowers
 *   the hips with the shoulders; a seated bend lowers the shoulders only.
 * - `hipLeg`: hip drop ÷ standing leg length (thigh + shin, body units,
 *   ADR-0011). Works in the front view, where a squat's hip drop is a
 *   fraction of the leg and a seated bend's is near zero.
 *
 * Data and rule (same as the start posture, ADR-0011): dev clips only,
 * `mp-full` + `mediapipe`, native rate, σ 0 and σ 0.003 / 0.005 × seeds
 * 1–10, with the committed content (start postures in place). Never a
 * G2/G5/G6 cell. Bound = 0.7 × p1 of the feature over the reps the engine
 * counted on positive and fault squat sets on setup, rounded down to 0.05.
 * Leave-one-subject-out, offline and conservative: a held-out run is lost
 * when any of its counted reps falls below the bound from the other
 * subjects (a refused cycle breaks the chain).
 *
 * Stop rule (R11 spec): a candidate is implemented only if no fold loses a
 * run AND it refuses every squat cycle that the engine held as set evidence
 * on `neg-mmfit-w20-chair-bends` in the selection conditions. Otherwise the
 * result is reported and nothing changes in the engine or content.
 *
 * Usage: yarn tsx tools/fixtures/chairBends.ts
 */
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef } from '@gfe/core';
import { quantile } from '../../packages/core/src/bodyUnits';
import {
  isOnSetup,
  loadDefs,
  predictWithEngine,
  readManifestViews,
} from './evalLib';
import { CONDITIONS, DETECTORS } from './evidence';
import { transformFrames } from './gates';
import { subjectOf } from './simulate';
import { loadDev, MARGIN, roundDown } from './startPose';

const ROOT = path.resolve(__dirname, '../..');
export const CHAIR_CLIP = 'neg-mmfit-w20-chair-bends';

export type Feature = 'hipShoulder' | 'hipLeg';
export const FEATURES: readonly Feature[] = ['hipShoulder', 'hipLeg'];

export function feature(t: CycleTrace, f: Feature): number {
  if (f === 'hipShoulder') {
    return t.shoulderDrop > 0 ? t.hipDrop / t.shoulderDrop : Number.NaN;
  }
  return t.legUnit > 0 ? t.hipDrop / t.legUnit : Number.NaN;
}

export type CycleRow = {
  detector: string;
  subject: string;
  clipId: string;
  view: string | null;
  kind: string;
  onSetup: boolean;
  sigma: number;
  seed: number;
  counted: boolean;
  /** Held as set evidence (joined a chain, or opened the set). */
  held: boolean;
  label: number;
  pred: number;
  hipShoulder: number;
  hipLeg: number;
};

/** The rule's bound from counted reps of positive/fault sets on setup. */
export function bound(rows: readonly CycleRow[], f: Feature): number | null {
  const d = rows
    .filter((r) => r.counted && r.kind !== 'negative' && r.onSetup)
    .map((r) => r[f])
    .filter((x) => Number.isFinite(x));
  return d.length ? roundDown(MARGIN * quantile(d, 0.01)) : null;
}

/** Runs (detector, clip, condition) of positive sets with a rep under `min`. */
export function lostRuns(
  rows: readonly CycleRow[],
  f: Feature,
  min: number
): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    if (r.kind === 'negative' || !r.onSetup || !r.counted) continue;
    if (r.label !== r.pred) continue; // only exact runs can be lost
    if (Number.isFinite(r[f]) && r[f] < min) {
      out.add(`${r.detector}|${r.clipId}|${r.sigma}|${r.seed}`);
    }
  }
  return [...out].sort();
}

function collect(
  def: ExerciseDef,
  views: ReadonlyMap<string, string>,
  log: (s: string) => void
): CycleRow[] {
  const rows: CycleRow[] = [];
  for (const detector of DETECTORS) {
    const clips = loadDev(detector).filter((c) =>
      c.labels.evaluate.some((e) => e.exercise === 'squat')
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
        const ev = clip.labels.evaluate.find((e) => e.exercise === 'squat')!;
        const traces: CycleTrace[] = [];
        const p = predictWithEngine(clip, def, {
          onCycle: (t) => traces.push(t),
        });
        const ends = new Set(p.repCycleEnds ?? []);
        const view = views.get(clip.id) ?? null;
        for (const t of traces) {
          rows.push({
            detector,
            subject: subjectOf(clip.id),
            clipId: clip.id,
            view,
            kind: ev.kind,
            onSetup: isOnSetup(def, view),
            sigma: cond.sigma,
            seed: cond.seed,
            counted: ends.has(t.endT),
            held: !t.setOpen ? t.chainLength > 0 : t.opened,
            label: ev.reps ?? 0,
            pred: p.reps,
            hipShoulder: feature(t, 'hipShoulder'),
            hipLeg: feature(t, 'hipLeg'),
          });
        }
      }
      log(`${detector} σ ${cond.sigma} seed ${cond.seed}`);
    }
  }
  return rows;
}

function stats(xs: readonly number[]): string {
  const f = xs.filter((x) => Number.isFinite(x));
  if (!f.length) return '—';
  const q = (p: number) => quantile(f, p).toFixed(2);
  return `${q(0)} / ${q(0.01)} / ${q(0.1)} / ${q(0.5)} / ${q(0.9)} / ${q(1)}`;
}

function main(): void {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const rows = collect(defs.get('squat')!, views, (s) => console.error(s));
  const L: string[] = [];
  L.push(
    `Squat, dev, ${DETECTORS.join(' + ')}, ${CONDITIONS.length} lượt mỗi bộ nhận dạng, tốc độ gốc, content đã có tư thế bắt đầu.\n`
  );
  const negRuns = new Map<string, number>();
  for (const r of rows) {
    if (r.kind !== 'negative') continue;
    negRuns.set(`${r.detector}|${r.clipId}|${r.sigma}|${r.seed}`, r.pred);
  }
  const phantom = new Map<string, number>();
  for (const [k, n] of negRuns) {
    const clip = k.split('|')[1]!;
    phantom.set(clip, (phantom.get(clip) ?? 0) + n);
  }
  L.push(
    `Rep ảo squat trên clip âm (tổng mọi lượt): ${
      [...phantom]
        .filter(([, n]) => n)
        .map(([c, n]) => `${c} ${n}`)
        .join('; ') || 'không có'
    }.\n`
  );
  L.push('| Đặc trưng | Nhóm | n | min / p1 / p10 / p50 / p90 / max | NaN |');
  L.push('|---|---|---|---|---|');
  const groups: Array<[string, (r: CycleRow) => boolean]> = [
    [
      'rep đã đếm, hiệp dương đúng setup (side)',
      (r) =>
        r.counted && r.kind !== 'negative' && r.onSetup && r.view === 'side',
    ],
    [
      'rep đã đếm, hiệp dương đúng setup (front)',
      (r) =>
        r.counted && r.kind !== 'negative' && r.onSetup && r.view === 'front',
    ],
    [`mọi chu kỳ, ${CHAIR_CLIP}`, (r) => r.clipId === CHAIR_CLIP],
    [
      `chu kỳ được giữ làm bằng chứng, ${CHAIR_CLIP}`,
      (r) => r.clipId === CHAIR_CLIP && r.held,
    ],
    [
      'mọi chu kỳ, clip âm khác',
      (r) => r.kind === 'negative' && r.clipId !== CHAIR_CLIP,
    ],
  ];
  for (const f of FEATURES) {
    for (const [name, pick] of groups) {
      const g = rows.filter(pick);
      L.push(
        `| ${f} | ${name} | ${g.length} | ${stats(g.map((r) => r[f]))} | ${g.filter((r) => !Number.isFinite(r[f])).length} |`
      );
    }
  }
  const subjects = [...new Set(rows.map((r) => r.subject))].sort();
  L.push(
    '\n| Đặc trưng | ngưỡng (mọi người) | LOSO: lượt mất | chu kỳ giữ trên ghế bị chặn | đạt luật dừng? |'
  );
  L.push('|---|---|---|---|---|');
  for (const f of FEATURES) {
    const lost: string[] = [];
    const per: string[] = [];
    for (const s of subjects) {
      const b = bound(
        rows.filter((r) => r.subject !== s),
        f
      );
      if (b === null) continue;
      const l = lostRuns(
        rows.filter((r) => r.subject === s),
        f,
        b
      );
      if (l.length) per.push(`${s} (min ${b.toFixed(2)}): ${l.length}`);
      lost.push(...l);
    }
    const b = bound(rows, f);
    const heldChair = rows.filter((r) => r.clipId === CHAIR_CLIP && r.held);
    const blocked =
      b === null
        ? 0
        : heldChair.filter((r) => Number.isFinite(r[f]) && r[f] < b).length;
    const pass = lost.length === 0 && blocked === heldChair.length;
    L.push(
      `| ${f} | ${b === null ? '—' : b.toFixed(2)} | ${lost.length}${per.length ? ` (${per.join('; ')})` : ''} | ${blocked}/${heldChair.length} | ${pass ? 'đạt' : 'không'} |`
    );
  }
  console.log(L.join('\n'));
}

if (require.main === module) main();
