/**
 * R13 part E c (study only, no engine change): what the left/right swaps of
 * the degraded replays look like, and how well a detector that has no
 * clean reference would find them. Reference label per frame: the swap of
 * each left/right joint pair against the clean replay of the same clip
 * (time-matched, as degrade.ts), counted only where the pair is apart in
 * the clean frame (≥ SWAP_MIN_GAP).
 *
 * Candidates (online, causal, landmarks only):
 * - continuity: per pair, keep the labels or exchange them, whichever is
 *   closer to the previous (already corrected) frame of the same pair;
 * - chain continuity: the same decision for the whole body at once (all
 *   pairs together), so a frame is either kept or mirrored; also with a
 *   margin (the exchange must be MARGIN closer in summed distance);
 * - symmetric signal: no detection; a side-agnostic signal (e.g. the pair of
 *   knee angles as a set) is unchanged by a whole-body swap, so only frames
 *   with a partial swap would still hurt.
 *
 *   yarn tsx tools/fixtures/swapStudy.ts <replay-fixtures dir> [profile...]
 */
import { existsSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import { MATCH_TOL_MS, SWAP_MIN_GAP, seesPerson } from './degrade';
import { readJsonMaybeGz } from './evalLib';

/** Left/right pairs: shoulders, elbows, wrists, hips, knees, ankles. */
export const PAIRS: ReadonlyArray<[number, number]> = [
  [11, 12],
  [13, 14],
  [15, 16],
  [23, 24],
  [25, 26],
  [27, 28],
];
const MIN_VIS = 0.5;
/** Indices in PAIRS of the limb pairs (not shoulders or hips). */
const LIMB_PAIRS = [1, 2, 4, 5];

type P = { x: number; y: number; v: number };
const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Pair k is swapped in `deg` against `ref` (both visible, apart in ref). */
export function pairSwapped(
  deg: PoseFrame,
  ref: PoseFrame,
  k: number
): boolean | null {
  const [l, r] = PAIRS[k]!;
  const dl = deg.lm[l];
  const dr = deg.lm[r];
  const cl = ref.lm[l];
  const cr = ref.lm[r];
  if (!dl || !dr || !cl || !cr) return null;
  if (dl.v < MIN_VIS || dr.v < MIN_VIS || cl.v < MIN_VIS || cr.v < MIN_VIS)
    return null;
  if (d(cl, cr) < SWAP_MIN_GAP) return null;
  return d(dl, cr) + d(dr, cl) < d(dl, cl) + d(dr, cr);
}

/** Exchanges the labels of pair k (a copy). */
function exchange(f: PoseFrame, ks: readonly number[]): PoseFrame {
  const lm = f.lm.slice();
  for (const k of ks) {
    const [l, r] = PAIRS[k]!;
    const a = lm[l]!;
    lm[l] = lm[r]!;
    lm[r] = a;
  }
  return { ...f, lm };
}

/**
 * Continuity decisions over a frame sequence: for each frame, the pairs the
 * detector exchanges. `whole`: one decision for all pairs.
 */
export function continuity(
  frames: readonly PoseFrame[],
  whole: boolean,
  margin = 0
): Array<Set<number>> {
  const out: Array<Set<number>> = [];
  let prev: PoseFrame | null = null;
  for (const f of frames) {
    const ex = new Set<number>();
    if (prev && seesPerson(f)) {
      const cost = (k: number, swap: boolean): number | null => {
        const [l, r] = PAIRS[k]!;
        const a = f.lm[l];
        const b = f.lm[r];
        const pa = prev!.lm[l];
        const pb = prev!.lm[r];
        if (!a || !b || !pa || !pb) return null;
        if (a.v < MIN_VIS || b.v < MIN_VIS || pa.v < MIN_VIS || pb.v < MIN_VIS)
          return null;
        return swap ? d(a, pb) + d(b, pa) : d(a, pa) + d(b, pb);
      };
      if (whole) {
        let keep = 0;
        let swap = 0;
        for (let k = 0; k < PAIRS.length; k++) {
          const c0 = cost(k, false);
          const c1 = cost(k, true);
          if (c0 === null || c1 === null) continue;
          keep += c0;
          swap += c1;
        }
        if (swap + margin < keep)
          for (let k = 0; k < PAIRS.length; k++) ex.add(k);
      } else {
        for (let k = 0; k < PAIRS.length; k++) {
          const c0 = cost(k, false);
          const c1 = cost(k, true);
          if (c0 !== null && c1 !== null && c1 + margin < c0) ex.add(k);
        }
      }
    }
    out.push(ex);
    const fixed = exchange(f, [...ex]);
    if (seesPerson(f)) prev = fixed;
  }
  return out;
}

export type StudyRow = {
  profile: string;
  clips: number;
  frames: number;
  /** Frames with at least one swapped pair. */
  swapFrames: number;
  /** ... of which every assessable pair is swapped (a mirrored body). */
  whole: number;
  partial: number;
  /** Swapped frames by pair. */
  byPair: number[];
  /**
   * Swapped frames that a swap-invariant signal would not see: torso pairs
   * (shoulders, hips) used through their midpoints, limb pairs (elbows,
   * wrists, knees, ankles) through a symmetric aggregate of the two sides,
   * which holds when no limb pair or every assessable limb pair is swapped.
   */
  invariant: number;
  /** Episode lengths (consecutive swapped frames). */
  episodes: number[];
  /** Pair decisions: [true pos, false pos, false neg] after correction. */
  perPair: [number, number, number];
  wholeBody: [number, number, number];
  /** Whole-body decision with a margin of MARGIN (normalized units). */
  wholeMargin: [number, number, number];
};

/** Margin of the third candidate: the exchange must win by this much. */
export const MARGIN = 0.05;

const framesOf = (f: string) =>
  (readJsonMaybeGz(f) as { frames: PoseFrame[] }).frames;

function files(dir: string, detector: string): Map<string, string> {
  const out = new Map<string, string>();
  const suffix = `.${detector}.landmarks.json`;
  const walk = (dd: string) => {
    for (const e of readdirSync(dd, { withFileTypes: true })) {
      const full = path.join(dd, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(suffix) || e.name.endsWith(`${suffix}.gz`))
        out.set(e.name.slice(0, e.name.indexOf(suffix)), full);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

/** Nearest frame by time within the match tolerance. */
function matcher(frames: readonly PoseFrame[]) {
  const s = [...frames].sort((a, b) => a.t - b.t);
  return (t: number): PoseFrame | undefined => {
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (s[mid]!.t < t) lo = mid + 1;
      else hi = mid;
    }
    let best: PoseFrame | undefined;
    for (const f of [s[lo - 1], s[lo]])
      if (
        f &&
        Math.abs(f.t - t) <= MATCH_TOL_MS &&
        (!best || Math.abs(f.t - t) < Math.abs(best.t - t))
      )
        best = f;
    return best;
  };
}

/** Scores a detector's exchanges: does the corrected frame still swap? */
function score(
  deg: PoseFrame,
  ref: PoseFrame,
  ex: Set<number>,
  acc: [number, number, number]
) {
  for (let k = 0; k < PAIRS.length; k++) {
    const truth = pairSwapped(deg, ref, k);
    if (truth === null) continue;
    const flagged = ex.has(k);
    if (truth && flagged) acc[0]++;
    else if (!truth && flagged) acc[1]++;
    else if (truth && !flagged) acc[2]++;
  }
}

export function study(dir: string, profile: string): StudyRow {
  const clean = files(dir, 'mp-full');
  const deg = files(dir, `mp-full-deg-${profile}`);
  const row: StudyRow = {
    profile,
    clips: 0,
    frames: 0,
    swapFrames: 0,
    whole: 0,
    partial: 0,
    invariant: 0,
    byPair: PAIRS.map(() => 0),
    episodes: [],
    perPair: [0, 0, 0],
    wholeBody: [0, 0, 0],
    wholeMargin: [0, 0, 0],
  };
  for (const [id, df] of [...deg].sort()) {
    const cf = clean.get(id);
    if (!cf) continue;
    row.clips++;
    const dframes = [...framesOf(df)].sort((a, b) => a.t - b.t);
    const near = matcher(framesOf(cf));
    const per = continuity(dframes, false);
    const all = continuity(dframes, true);
    const allM = continuity(dframes, true, MARGIN);
    let run = 0;
    dframes.forEach((f, i) => {
      const ref = near(f.t);
      if (!ref || !seesPerson(f) || !seesPerson(ref)) {
        if (run) row.episodes.push(run);
        run = 0;
        return;
      }
      row.frames++;
      const flags = PAIRS.map((_, k) => pairSwapped(f, ref, k));
      const assessable = flags.filter((x) => x !== null).length;
      const swapped = flags.filter((x) => x === true).length;
      flags.forEach((x, k) => {
        if (x) row.byPair[k]!++;
      });
      if (swapped) {
        row.swapFrames++;
        if (swapped === assessable) row.whole++;
        else row.partial++;
        const limbs = LIMB_PAIRS.map((k) => flags[k]).filter((x) => x !== null);
        const limbSwaps = limbs.filter((x) => x === true).length;
        if (limbSwaps === 0 || limbSwaps === limbs.length) row.invariant++;
        run++;
      } else if (run) {
        row.episodes.push(run);
        run = 0;
      }
      score(f, ref, per[i]!, row.perPair);
      score(f, ref, all[i]!, row.wholeBody);
      score(f, ref, allM[i]!, row.wholeMargin);
    });
    if (run) row.episodes.push(run);
  }
  return row;
}

const pc = (a: number, b: number) =>
  b ? `${((100 * a) / b).toFixed(1)}%` : '—';
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0;
};

export function studyMarkdown(rows: readonly StudyRow[]): string {
  const names = ['vai', 'khuỷu', 'cổ tay', 'hông', 'gối', 'cổ chân'];
  const out = [
    '| Hồ sơ | Clip | Khung thấy người | Khung có đổi | Đổi cả thân | Đổi một phần | Tín hiệu bất biến không thấy | Theo cặp: ' +
      names.join(' / ') +
      ' | Đợt đổi: số, p50 / p90 / max khung |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of rows)
    out.push(
      `| ${r.profile} | ${r.clips} | ${r.frames} | ${r.swapFrames} (${pc(r.swapFrames, r.frames)}) | ${r.whole} (${pc(r.whole, r.swapFrames)}) | ${r.partial} (${pc(r.partial, r.swapFrames)}) | ${r.invariant} (${pc(r.invariant, r.swapFrames)}) | ${r.byPair.join(' / ')} | ${r.episodes.length}, ${q(r.episodes, 0.5)} / ${q(r.episodes, 0.9)} / ${Math.max(0, ...r.episodes)} |`
    );
  out.push(
    '',
    '| Hồ sơ | Cách dò (không cần bản sạch) | Cặp đổi bắt đúng | Cặp báo nhầm | Cặp bỏ sót | Độ chính xác | Độ phủ |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  );
  for (const r of rows)
    for (const [name, [tp, fp, fn]] of [
      ['liên tục từng cặp', r.perPair],
      ['liên tục cả thân', r.wholeBody],
      [`liên tục cả thân, phải hơn ${MARGIN}`, r.wholeMargin],
    ] as const)
      out.push(
        `| ${r.profile} | ${name} | ${tp} | ${fp} | ${fn} | ${pc(tp, tp + fp)} | ${pc(tp, tp + fn)} |`
      );
  return out.join('\n') + '\n';
}

if (require.main === module) {
  const [dir, ...profiles] = process.argv.slice(2);
  if (!dir) {
    console.error('usage: swapStudy.ts <replay-fixtures dir> [profile...]');
    process.exit(2);
  }
  const ps = profiles.length ? profiles : ['dark', 'blur', 'lowres'];
  process.stdout.write(studyMarkdown(ps.map((p) => study(dir, p))));
}
