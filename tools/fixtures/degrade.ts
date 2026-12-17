/**
 * R11 part D (QC-R10 "Quyết định PM" mục 4), report only: landmark noise of
 * degraded videos against the clean replay of the same clip, on the same
 * detector (`mp-full` in device-replay).
 *
 * device-replay replays the core group on its setup and every negative dev
 * clip a second time per degrade profile (tools/device/replayLib.ts
 * DEGRADE_PROFILES: dark room, motion blur, low resolution); the device
 * job writes their landmarks as `<clip>.mp-full-deg-<profile>.landmarks.json`
 * (replay.ts fixtures). This tool reads them from <dir> and the clean
 * `mp-full` fixtures committed in fixtures/, and reports per profile:
 * - landmark noise: per clip and joint, the standard deviation of
 *   (degraded − clean) over the frames where both see the joint (v ≥ 0.5),
 *   x and y in normalized image units like G5's σ; per joint group the
 *   root mean of those variances; p50 / p90 over clips. Frames with a
 *   left/right swap are left out of the noise and counted apart;
 * - person lost: clean frames with a person whose degraded frame has none
 *   (no landmark with v > 0: the replay records such frames with every
 *   landmark at v = 0, like the app's hasPerson).
 *   Frames are paired by the nearest timestamp within MATCH_TOL_MS: the
 *   degraded clip is a second encode, so a frame's millisecond can differ by
 *   one from the clean replay's. A clean frame with no degraded frame that
 *   close is counted apart as unmatched (not as lost);
 * - left/right swaps (shoulders, hips): the degraded pair matches the clean
 *   pair crossed better than straight, with the clean pair ≥ 0.02 apart;
 * - reps (core group on setup) and phantom reps (negative clips), scored
 *   by the engine like `eval:fixtures`.
 * It also proposes a G5 σ: p50 and p90 over clips of the dark profile's
 * noise, all body joint groups pooled. The proposal is not applied (R11).
 *
 *   yarn tsx tools/fixtures/degrade.ts <dir>
 */
import { existsSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import {
  applyWindow,
  evaluateAll,
  loadClips,
  loadDefs,
  readJsonMaybeGz,
  readManifestViews,
  type Clip,
  type ClipResult,
} from './evalLib';
import { DEGRADE_PROFILES } from '../device/replayLib';
import { CORE_REP_EXERCISES, type GateVerdict } from './gates';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';
const MIN_VIS = 0.5;
/**
 * A degraded frame pairs with the clean frame nearest in time when they are
 * at most this far apart (ms); frames are ≥ 33 ms apart.
 */
export const MATCH_TOL_MS = 5;
/** Clean left/right pair closer than this: side view, no swap is counted. */
export const SWAP_MIN_GAP = 0.02;

/** MediaPipe indices of the body joint groups (left, right). */
export const JOINT_GROUPS: Readonly<Record<string, readonly number[]>> = {
  shoulders: [11, 12],
  elbows: [13, 14],
  wrists: [15, 16],
  hips: [23, 24],
  knees: [25, 26],
  ankles: [27, 28],
};
const SWAP_PAIRS: ReadonlyArray<[number, number]> = [
  [11, 12],
  [23, 24],
];

/** The frame has a person: some landmark is visible (app hasPerson). */
export const seesPerson = (f: PoseFrame): boolean =>
  f.lm.some((l) => !!l && l.v > 0);

const dist = (
  a: { x: number; y: number },
  b: { x: number; y: number }
): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The frame swaps left and right against the clean frame. */
export function isSwap(deg: PoseFrame, clean: PoseFrame): boolean {
  for (const [l, r] of SWAP_PAIRS) {
    const dl = deg.lm[l];
    const dr = deg.lm[r];
    const cl = clean.lm[l];
    const cr = clean.lm[r];
    if (!dl || !dr || !cl || !cr) continue;
    if (dist(cl, cr) < SWAP_MIN_GAP) continue;
    if (dist(dl, cr) + dist(dr, cl) < dist(dl, cl) + dist(dr, cr)) return true;
  }
  return false;
}

export type ClipNoise = {
  /** Clean frames with a person. */
  frames: number;
  /** Clean frames with no degraded frame within MATCH_TOL_MS. */
  unmatched: number;
  lost: number;
  swaps: number;
  /** Joint group → noise (std of degraded − clean), NaN without samples. */
  groups: Record<string, number>;
  /** All groups pooled. */
  all: number;
};

function variance(xs: readonly number[]): number {
  if (xs.length < 2) return Number.NaN;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
}

/** Noise, person lost and swaps of one degraded clip against its clean one. */
export function clipNoise(
  deg: readonly PoseFrame[],
  clean: readonly PoseFrame[]
): ClipNoise {
  const sorted = [...deg].sort((a, b) => a.t - b.t);
  const nearest = (t: number): PoseFrame | undefined => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (sorted[mid]!.t < t) lo = mid + 1;
      else hi = mid;
    }
    let best: PoseFrame | undefined;
    for (const f of [sorted[lo - 1], sorted[lo]]) {
      if (!f || Math.abs(f.t - t) > MATCH_TOL_MS) continue;
      if (!best || Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
    }
    return best;
  };
  const series = new Map<number, { x: number[]; y: number[] }>();
  let frames = 0;
  let unmatched = 0;
  let lost = 0;
  let swaps = 0;
  for (const c of clean) {
    if (!seesPerson(c)) continue;
    frames++;
    const d = nearest(c.t);
    if (!d) {
      unmatched++;
      continue;
    }
    if (!seesPerson(d)) {
      lost++;
      continue;
    }
    if (isSwap(d, c)) {
      swaps++;
      continue;
    }
    for (const idx of Object.values(JOINT_GROUPS).flat()) {
      const a = d.lm[idx];
      const b = c.lm[idx];
      if (!a || !b || a.v < MIN_VIS || b.v < MIN_VIS) continue;
      const s = series.get(idx) ?? { x: [], y: [] };
      s.x.push(a.x - b.x);
      s.y.push(a.y - b.y);
      series.set(idx, s);
    }
  }
  const pooled = (ids: readonly number[]) => {
    const vs: number[] = [];
    for (const i of ids) {
      const s = series.get(i);
      if (!s) continue;
      for (const v of [variance(s.x), variance(s.y)]) {
        if (Number.isFinite(v)) vs.push(v);
      }
    }
    return vs.length
      ? Math.sqrt(vs.reduce((a, b) => a + b, 0) / vs.length)
      : Number.NaN;
  };
  const groups: Record<string, number> = {};
  for (const [g, ids] of Object.entries(JOINT_GROUPS)) groups[g] = pooled(ids);
  return {
    frames,
    unmatched,
    lost,
    swaps,
    groups,
    all: pooled(Object.values(JOINT_GROUPS).flat()),
  };
}

export function quantileOf(xs: readonly number[], q: number): number {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return Number.NaN;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
}

/** Degraded landmark files under `dir`: profile → clip id → file. */
export function findDegraded(dir: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const re = new RegExp(
    `^(.+)\\.${DETECTOR}-deg-([a-z0-9]+)\\.landmarks\\.json(\\.gz)?$`
  );
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else {
        const m = e.name.match(re);
        if (!m) continue;
        const byClip = out.get(m[2]!) ?? new Map<string, string>();
        byClip.set(m[1]!, full);
        out.set(m[2]!, byClip);
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

const f4 = (x: number) => (Number.isFinite(x) ? x.toFixed(4) : '—');
const pct = (a: number, b: number) =>
  b ? `${((100 * a) / b).toFixed(1)}%` : '—';

export type Scores = {
  coreExact: number;
  coreRuns: number;
  reps: number;
  phantoms: Map<string, number>;
};

/** Core exact counts (on setup) and phantom reps of negative clips. */
export function scores(results: readonly ClipResult[]): Scores {
  const phantoms = new Map<string, number>();
  let coreExact = 0;
  let coreRuns = 0;
  let reps = 0;
  for (const r of results) {
    if (r.mode !== 'rep') continue;
    if (r.kind === 'negative') {
      if (r.predReps) {
        const k = `${r.clipId} (${r.exercise})`;
        phantoms.set(k, (phantoms.get(k) ?? 0) + r.predReps);
      }
      continue;
    }
    if (
      r.onSetup !== true ||
      !(CORE_REP_EXERCISES as readonly string[]).includes(r.exercise)
    )
      continue;
    coreRuns++;
    reps += r.predReps ?? 0;
    if (r.predReps === r.labelReps) coreExact++;
  }
  return { coreExact, coreRuns, reps, phantoms };
}

/**
 * G7 (QC-R11 "Quyết định PM" mục 4): real degraded video through the
 * detector. Required: every degrade profile replayed and 0 phantom reps on
 * the negative clips of each. Core exact counts are reported only.
 */
export function g7Verdict(
  phantomsByProfile: ReadonlyMap<string, number>
): GateVerdict {
  const why: string[] = [];
  for (const p of Object.keys(DEGRADE_PROFILES)) {
    const n = phantomsByProfile.get(p);
    if (n === undefined) why.push(`thiếu hồ sơ ${p}`);
    else if (n > 0) why.push(`${p}: ${n} rep ảo`);
  }
  return { pass: why.length === 0, why };
}

export function degradeReport(dir: string): string {
  return degradeResult(dir).markdown;
}

export function degradeResult(
  dir: string,
  defsIn?: ReadonlyMap<string, ExerciseDef>,
  committedIn?: readonly Clip[]
): {
  markdown: string;
  g7: GateVerdict;
} {
  const found = findDegraded(dir);
  const clean = new Map(
    (committedIn ?? loadClips(path.join(ROOT, 'fixtures'), DETECTOR))
      .filter((c) => !c.synthetic && c.labels.split === 'dev')
      .map((c) => [c.id, c])
  );
  const defs = defsIn ?? loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const out: string[] = [
    '### Video xuống cấp — nhiễu landmark (R11 phần D, chỉ báo cáo)',
    '',
    `Bộ nhận dạng \`${DETECTOR}\` (device-replay), so với lần phát lại sạch đã commit. Nhiễu = độ lệch chuẩn của (xuống cấp − sạch) theo thời gian, x và y, đơn vị ảnh chuẩn hoá (như σ của G5); khớp thấy ≥ ${MIN_VIS} ở cả hai; khung đổi trái/phải bị loại khỏi nhiễu. p50 / p90 trên các clip. Khung xuống cấp ghép với khung sạch có mốc thời gian gần nhất, lệch ≤ ${MATCH_TOL_MS} ms (bản mã hoá lại có thể lệch 1 ms); khung sạch không ghép được đếm riêng (cột cuối, trong ngoặc: số clip không ghép được khung nào), không tính là mất người.`,
    '',
  ];
  if (found.size === 0) {
    out.push(`Không tìm thấy landmark xuống cấp nào trong \`${dir}\`.`, '');
    const g7 = g7Verdict(new Map());
    return { markdown: out.join('\n'), g7 };
  }
  const groups = Object.keys(JOINT_GROUPS);
  out.push(
    `| Profile | Clip | ${groups.join(' | ')} | Tất cả | Mất người | Đổi trái/phải | Khung không ghép được |`,
    `|---|---|${groups.map(() => '---').join('|')}|---|---|---|---|`
  );
  const evalRows: string[] = [];
  let proposal = '';
  const cleanScore = new Map<string, Scores>();
  const phantomsByProfile = new Map<string, number>();
  for (const profile of [...found.keys()].sort()) {
    const files = found.get(profile)!;
    const noises: ClipNoise[] = [];
    const degClips: Clip[] = [];
    const cleanClips: Clip[] = [];
    for (const [id, file] of [...files].sort()) {
      const c = clean.get(id);
      if (!c) continue;
      const doc = readJsonMaybeGz(file) as { frames: PoseFrame[] };
      const frames = applyWindow(doc.frames, c.labels.window);
      noises.push(clipNoise(frames, c.frames));
      degClips.push({ ...c, frames });
      cleanClips.push(c);
    }
    const sum = (k: 'frames' | 'unmatched' | 'lost' | 'swaps') =>
      noises.reduce((a, n) => a + n[k], 0);
    const q = (pick: (n: ClipNoise) => number) => {
      const xs = noises.map(pick);
      return `${f4(quantileOf(xs, 0.5))} / ${f4(quantileOf(xs, 0.9))}`;
    };
    out.push(
      `| ${profile} | ${noises.length} | ${groups.map((g) => q((n) => n.groups[g]!)).join(' | ')} | ${q((n) => n.all)} | ${pct(sum('lost'), sum('frames'))} (${sum('lost')}/${sum('frames')}) | ${pct(sum('swaps'), sum('frames'))} (${sum('swaps')}) | ${sum('unmatched')} (${noises.filter((n) => n.frames > 0 && n.unmatched === n.frames).length} clip) |`
    );
    if (profile === 'dark') {
      const xs = noises.map((n) => n.all);
      proposal = `Đề xuất σ G5 từ profile dark (mọi nhóm khớp gộp, ${noises.length} clip): p50 ${f4(quantileOf(xs, 0.5))}, p90 ${f4(quantileOf(xs, 0.9))}. G5 hiện dùng σ 0,002 và 0,004; **không đổi ở R11**.`;
    }
    const key = cleanClips.map((c) => c.id).join(',');
    if (!cleanScore.has(key)) {
      cleanScore.set(key, scores(evaluateAll(cleanClips, defs, views)));
    }
    const s0 = cleanScore.get(key)!;
    const s1 = scores(evaluateAll(degClips, defs, views));
    phantomsByProfile.set(
      profile,
      [...s1.phantoms.values()].reduce((a, b) => a + b, 0)
    );
    const ph = (s: Scores) =>
      [...s.phantoms].map(([k, v]) => `${k} ${v}`).join('; ') || '0';
    evalRows.push(
      `| ${profile} | ${s0.coreExact}/${s0.coreRuns} → ${s1.coreExact}/${s1.coreRuns} | ${s0.reps} → ${s1.reps} | ${ph(s0)} → ${ph(s1)} |`
    );
  }
  out.push(
    '',
    'Rep và rep ảo, engine chấm trên landmark (như `eval:fixtures`, dev, tốc độ gốc), sạch → xuống cấp:',
    '',
    '| Profile | Lượt lõi đếm đúng | Tổng rep lõi | Rep ảo trên clip âm |',
    '|---|---|---|---|',
    ...evalRows,
    '',
    proposal,
    ''
  );
  const g7 = g7Verdict(phantomsByProfile);
  out.push(
    `**G7 — video suy giảm thật** (bắt buộc 0 rep ảo ở ${Object.keys(DEGRADE_PROFILES).join(', ')}; lượt lõi đúng chỉ báo cáo): **${g7.pass ? 'ĐẠT' : 'CHƯA ĐẠT'}**${g7.why.length ? ` (${g7.why.join('; ')})` : ''}`,
    ''
  );
  return { markdown: out.join('\n'), g7 };
}

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir) {
    console.error(
      'usage: degrade.ts <dir with degraded landmark fixtures> [--g7]'
    );
    process.exit(2);
  }
  const r = degradeResult(dir);
  process.stdout.write(r.markdown);
  // --g7: fail on the gate (device-replay, R12); without it, report only.
  if (process.argv.includes('--g7') && !r.g7.pass) process.exitCode = 1;
}
