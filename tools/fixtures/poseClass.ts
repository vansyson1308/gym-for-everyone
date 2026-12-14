/**
 * R11 part A (e), report only: would whole-body pose classification, as in
 * Google ML Kit's pose classification sample and PoseRAC, tell the hard
 * negatives from real reps better than the start posture in body units
 * (ADR-0011)?
 *
 * Sources: https://developers.google.com/ml-kit/vision/pose-detection/classifying-poses
 * (embedding: landmarks centred on the hips, scaled by max(2.5 × torso,
 * farthest landmark), pairwise vectors; k-NN on mean absolute distance,
 * mirrored pose compared too) and PoseRAC (arXiv 2303.08450: the two
 * "salient poses" of a repetition, its top and bottom).
 *
 * Method (fixed before the run):
 * - clusters per exercise and camera view: the top frame (where the cycle
 *   leaves rest) and the bottom frame (the frame of the cycle farthest from
 *   the top in embedding space) of every rep the engine counted on a
 *   positive or fault set on setup, dev, native rate, σ 0;
 * - a cycle's score = max(distance of its top to the top cluster, of its
 *   bottom to the bottom cluster); distance to a cluster = mean of the
 *   K = 10 smallest embedding distances;
 * - bound τ = 1.25 × p99 of the training reps' scores, each scored without
 *   the samples of its own clip;
 * - leave-one-subject-out: clusters and τ from the other subjects; reported
 *   on the left-out subject's counted reps (all conditions: σ 0, σ 0.003
 *   and 0.005 × seeds 1–10; mp-full and mediapipe) and on its negative
 *   cycles; compared with the start posture check (ratio < 0.60) on the
 *   same cycles;
 * - data needed: the same with clusters from only n training subjects
 *   (n = 1, 2, 4, 8; a fixed shuffled order per fold).
 * Nothing here changes the engine or content.
 *
 *   yarn tsx tools/fixtures/poseClass.ts
 */
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef, PoseFrame } from '@gfe/core';
import {
  isOnSetup,
  loadDefs,
  predictWithEngine,
  readManifestViews,
} from './evalLib';
import { CONDITIONS, DETECTORS } from './evidence';
import { transformFrames } from './gates';
import { subjectOf } from './simulate';
import { loadDev } from './startPose';

const ROOT = path.resolve(__dirname, '../..');
export const K = 10;
export const TAU_MARGIN = 1.25;
export const START_MIN = 0.6;
const EXERCISES = ['squat', 'pushup'];

// MediaPipe indices.
const L = { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 };
const R = { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28 };
const BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
/** ML Kit's pairs (2-D), one side each, plus the left↔right ones. */
const PAIRS: ReadonlyArray<[number, number]> = [
  [L.sh, L.el],
  [R.sh, R.el],
  [L.el, L.wr],
  [R.el, R.wr],
  [L.hip, L.kn],
  [R.hip, R.kn],
  [L.kn, L.an],
  [R.kn, R.an],
  [L.sh, L.wr],
  [R.sh, R.wr],
  [L.hip, L.an],
  [R.hip, R.an],
  [L.hip, L.wr],
  [R.hip, R.wr],
  [L.sh, L.an],
  [R.sh, R.an],
  [L.el, R.el],
  [L.kn, R.kn],
  [L.wr, R.wr],
  [L.an, R.an],
];
const MIRROR = new Map<number, number>(
  Object.keys(L).map((k) => [L[k as keyof typeof L], R[k as keyof typeof R]])
);
for (const [a, b] of [...MIRROR]) MIRROR.set(b, a);

type P = { x: number; y: number };

/** ML Kit-style embedding of one frame (null without the body joints). */
export function embed(f: PoseFrame, mirror = false): number[] | null {
  const aspect = f.width > 0 && f.height > 0 ? f.width / f.height : 1;
  const pt = (i: number): P | null => {
    const j = mirror ? (MIRROR.get(i) ?? i) : i;
    const p = f.lm[j];
    if (!p) return null;
    return { x: (mirror ? 1 - p.x : p.x) * aspect, y: p.y };
  };
  const pts = new Map<number, P>();
  for (const i of BODY) {
    const p = pt(i);
    if (!p) return null;
    pts.set(i, p);
  }
  const mid = (a: P, b: P) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const hips = mid(pts.get(L.hip)!, pts.get(R.hip)!);
  const shoulders = mid(pts.get(L.sh)!, pts.get(R.sh)!);
  const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y);
  let far = 0;
  for (const p of pts.values())
    far = Math.max(far, Math.hypot(p.x - hips.x, p.y - hips.y));
  const size = Math.max(torso * 2.5, far);
  if (!(size > 0)) return null;
  const n = (p: P) => ({ x: (p.x - hips.x) / size, y: (p.y - hips.y) / size });
  const out: number[] = [];
  for (const i of BODY) {
    const p = n(pts.get(i)!);
    out.push(p.x, p.y);
  }
  const s = n(shoulders);
  out.push(s.x, s.y);
  for (const [a, b] of PAIRS) {
    const pa = n(pts.get(a)!);
    const pb = n(pts.get(b)!);
    out.push(pb.x - pa.x, pb.y - pa.y);
  }
  return out;
}

export function dist(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
  return s / a.length;
}

export type Sample = {
  clipId: string;
  subject: string;
  e: number[];
  m: number[];
};

/** Mean of the K smallest distances (the pose or its mirror) to `cluster`. */
export function clusterDistance(
  q: Pick<Sample, 'e' | 'm'>,
  cluster: readonly Sample[],
  skipClip?: string
): number {
  const ds: number[] = [];
  for (const s of cluster) {
    if (s.clipId === skipClip) continue;
    ds.push(Math.min(dist(q.e, s.e), dist(q.m, s.e)));
  }
  if (!ds.length) return Number.NaN;
  ds.sort((a, b) => a - b);
  const k = ds.slice(0, K);
  return k.reduce((a, b) => a + b, 0) / k.length;
}

/** Top and bottom frames of a cycle, embedded (null if not embeddable). */
export function salient(
  frames: readonly PoseFrame[],
  startT: number,
  endT: number
): { top: Pick<Sample, 'e' | 'm'>; bottom: Pick<Sample, 'e' | 'm'> } | null {
  const inCycle = frames.filter((f) => f.t >= startT && f.t <= endT);
  const first = inCycle[0];
  if (!first) return null;
  const te = embed(first);
  const tm = embed(first, true);
  if (!te || !tm) return null;
  let best: PoseFrame | null = null;
  let bd = -1;
  for (const f of inCycle) {
    const e = embed(f);
    if (!e) continue;
    const d = dist(e, te);
    if (d > bd) {
      bd = d;
      best = f;
    }
  }
  if (!best) return null;
  return {
    top: { e: te, m: tm },
    bottom: { e: embed(best)!, m: embed(best, true)! },
  };
}

type Row = {
  detector: string;
  subject: string;
  clipId: string;
  key: string;
  kind: string;
  sigma: number;
  counted: boolean;
  held: boolean;
  startRatio: number;
  top: Pick<Sample, 'e' | 'm'>;
  bottom: Pick<Sample, 'e' | 'm'>;
};

function collect(
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  log: (s: string) => void
): Row[] {
  const rows: Row[] = [];
  for (const detector of DETECTORS) {
    const clips = loadDev(detector).filter((c) =>
      c.labels.evaluate.some((e) => EXERCISES.includes(e.exercise))
    );
    for (const cond of CONDITIONS) {
      for (const c0 of clips) {
        const frames =
          cond.sigma > 0
            ? transformFrames(
                c0.frames,
                { noise: { sigma: cond.sigma } },
                cond.seed
              )
            : c0.frames;
        const view = views.get(c0.id) ?? null;
        for (const ev of c0.labels.evaluate) {
          if (!EXERCISES.includes(ev.exercise)) continue;
          const def = defs.get(ev.exercise)!;
          const onSetup = isOnSetup(def, view);
          if (ev.kind !== 'negative' && !onSetup) continue;
          const traces: CycleTrace[] = [];
          const p = predictWithEngine({ ...c0, frames }, def, {
            onCycle: (t) => traces.push(t),
          });
          const ends = new Set(p.repCycleEnds ?? []);
          for (const t of traces) {
            const counted = ends.has(t.endT);
            if (ev.kind !== 'negative' && !counted) continue;
            const s = salient(frames, t.startT, t.endT);
            if (!s) continue;
            rows.push({
              detector,
              subject: subjectOf(c0.id),
              clipId: c0.id,
              key: `${ev.exercise}/${view}`,
              kind: ev.kind,
              sigma: cond.sigma,
              counted,
              held: !t.setOpen ? t.chainLength > 0 : t.opened,
              startRatio: t.startRatio,
              ...s,
            });
          }
        }
      }
      log(`${detector} σ ${cond.sigma} seed ${cond.seed}`);
    }
  }
  return rows;
}

type Model = { top: Sample[]; bottom: Sample[]; tau: number };

export function p99(xs: readonly number[]): number {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return Number.NaN;
  const i = (s.length - 1) * 0.99;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo);
}

function train(rows: readonly Row[]): Model | null {
  const pos = rows.filter((r) => r.kind !== 'negative' && r.sigma === 0);
  if (!pos.length) return null;
  const top = pos.map((r) => ({
    clipId: r.clipId,
    subject: r.subject,
    ...r.top,
  }));
  const bottom = pos.map((r) => ({
    clipId: r.clipId,
    subject: r.subject,
    ...r.bottom,
  }));
  const scores = pos.map((r) =>
    Math.max(
      clusterDistance(r.top, top, r.clipId),
      clusterDistance(r.bottom, bottom, r.clipId)
    )
  );
  return { top, bottom, tau: TAU_MARGIN * p99(scores) };
}

const score = (m: Model, r: Row) =>
  Math.max(clusterDistance(r.top, m.top), clusterDistance(r.bottom, m.bottom));

type Tally = {
  pos: number;
  posLost: number;
  posLostStart: number;
  neg: number;
  negPass: number;
  negPassStart: number;
  held: number;
  heldPass: number;
  heldPassStart: number;
};
const ZERO: Tally = {
  pos: 0,
  posLost: 0,
  posLostStart: 0,
  neg: 0,
  negPass: 0,
  negPassStart: 0,
  held: 0,
  heldPass: 0,
  heldPassStart: 0,
};

function tally(m: Model, rows: readonly Row[], t: Tally = { ...ZERO }): Tally {
  for (const r of rows) {
    const pass = score(m, r) <= m.tau;
    const startPass = !(r.startRatio < START_MIN);
    if (r.kind !== 'negative') {
      t.pos++;
      if (!pass) t.posLost++;
      if (!startPass) t.posLostStart++;
    } else {
      t.neg++;
      if (pass) t.negPass++;
      if (startPass) t.negPassStart++;
      if (r.held) {
        t.held++;
        if (pass) t.heldPass++;
        if (startPass) t.heldPassStart++;
      }
    }
  }
  return t;
}

/** Deterministic shuffle (fixed seed) of the training subjects. */
function shuffled<T>(xs: readonly T[], seed: number): T[] {
  const a = [...xs];
  let s = Math.abs(Math.floor(seed)) % 4294967296 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const pc = (a: number, b: number) =>
  b ? `${a}/${b} (${((100 * a) / b).toFixed(1)}%)` : '—';

function main(): void {
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const rows = collect(defs, views, (s) => console.error(s));
  const keys = [...new Set(rows.map((r) => r.key))].sort();
  const out: string[] = [
    `Dev, ${DETECTORS.join(' + ')}, ${CONDITIONS.length} lượt mỗi bộ nhận dạng. Cụm từ rep đếm được ở σ 0; chấm ở mọi lượt. K = ${K}, τ = ${TAU_MARGIN} × p99. "Mất" = rep dương bị từ chối; "qua" = chu kỳ âm không bị từ chối. Cột "tư thế bắt đầu" = luật ADR-0011 (tỉ lệ < ${START_MIN} bị từ chối) trên cùng chu kỳ.\n`,
    '| Bài/view | Rep dương mất: phân loại / tư thế bắt đầu | Chu kỳ âm qua: phân loại / tư thế bắt đầu | Chu kỳ âm được giữ qua: phân loại / tư thế bắt đầu |',
    '|---|---|---|---|',
  ];
  const curve: string[] = [
    '\n| Bài/view | Người tập để học | Rep dương mất | Chu kỳ âm được giữ qua |',
    '|---|---|---|---|',
  ];
  const perClip = new Map<string, { n: number; pass: number; start: number }>();
  for (const key of keys) {
    const kr = rows.filter((r) => r.key === key);
    const posSubjects = [
      ...new Set(kr.filter((r) => r.kind !== 'negative').map((r) => r.subject)),
    ].sort();
    if (posSubjects.length < 2) continue;
    const subjects = [...new Set(kr.map((r) => r.subject))].sort();
    let all = { ...ZERO };
    const byN = new Map<number, Tally>();
    for (const s of subjects) {
      const test = kr.filter((r) => r.subject === s);
      const trainRows = kr.filter((r) => r.subject !== s);
      const m = train(trainRows);
      if (!m) continue;
      all = tally(m, test, all);
      for (const r of test) {
        if (r.kind !== 'negative' || !r.held) continue;
        const k = `${r.clipId} (${key})`;
        const v = perClip.get(k) ?? { n: 0, pass: 0, start: 0 };
        v.n++;
        if (score(m, r) <= m.tau) v.pass++;
        if (!(r.startRatio < START_MIN)) v.start++;
        perClip.set(k, v);
      }
      const others = shuffled(
        posSubjects.filter((x) => x !== s),
        s.length * 7919 + s.charCodeAt(s.length - 1)
      );
      for (const n of [1, 2, 4, 8]) {
        if (n > others.length) continue;
        const use = new Set(others.slice(0, n));
        const mn = train(trainRows.filter((r) => use.has(r.subject)));
        if (!mn) continue;
        byN.set(n, tally(mn, test, byN.get(n) ?? { ...ZERO }));
      }
    }
    out.push(
      `| ${key} | ${pc(all.posLost, all.pos)} / ${pc(all.posLostStart, all.pos)} | ${pc(all.negPass, all.neg)} / ${pc(all.negPassStart, all.neg)} | ${pc(all.heldPass, all.held)} / ${pc(all.heldPassStart, all.held)} |`
    );
    for (const [n, t] of [...byN].sort((a, b) => a[0] - b[0])) {
      curve.push(
        `| ${key} | ${n} | ${pc(t.posLost, t.pos)} | ${pc(t.heldPass, t.held)} |`
      );
    }
    curve.push(
      `| ${key} | tất cả trừ người bỏ ra (${posSubjects.length - 1}) | ${pc(all.posLost, all.pos)} | ${pc(all.heldPass, all.held)} |`
    );
  }
  out.push(...curve);
  out.push(
    '\n| Clip âm (bài/view) | Chu kỳ được giữ | Qua phân loại | Qua tư thế bắt đầu |',
    '|---|---|---|---|'
  );
  for (const [k, v] of [...perClip].sort((a, b) => a[0].localeCompare(b[0]))) {
    out.push(`| ${k} | ${v.n} | ${v.pass} | ${v.start} |`);
  }
  console.log(out.join('\n'));
}

if (require.main === module) main();
