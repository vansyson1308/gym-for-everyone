/**
 * R12 part D (QC-R11 "Quyết định PM" mục 5), diagnosis only, no engine
 * change: why core reps are lost on degraded video (dark room, motion blur).
 *
 * For every core clip on its setup (squat, push-up; dev) the engine runs on
 * the clean replay and on each degraded replay of the same clip, like
 * `eval:fixtures` (armed for the whole clip, reps after SIGNAL_TOO_NOISY not
 * counted). A clean rep is matched to the degraded rep whose cycle
 * [startT, endT] overlaps it most (one to one); a clean rep with no match is
 * lost. Each lost rep gets the first category that applies, checked in this
 * order over the clean rep's cycle (rules fixed before the first run, R12):
 * 1. person lost: the degraded engine was in POSE_LOST during the cycle, or
 *    ≥ 10 % of the degraded frames in it see no person;
 * 2. left/right swap: ≥ 10 % of the degraded frames in it swap shoulders or
 *    hips against the clean frame (degrade.ts isSwap);
 * 3. counting ended: the degraded engine raised SIGNAL_TOO_NOISY before the
 *    cycle ended (timer mode, nothing more is counted);
 * 4. posture rejected: the degraded engine's posture gate was closed
 *    (before the first POSTURE_OK, or POSTURE_LOST … POSTURE_OK) or the view
 *    was refused (VIEW_MISMATCH … VIEW_OK) during the cycle;
 * 5. short amplitude: the degraded counter never left rest during the cycle
 *    (its signal stayed under the counter's threshold);
 * 6. other: the counter left rest but no rep was counted (cycle rejected or
 *    held and cancelled, REP_CANCELLED).
 * Frames are paired by the nearest timestamp within MATCH_TOL_MS.
 *
 * The clean reference is the replay of the same run (`<clip>.mp-full
 * .landmarks.json` in <dir>, cut from the same clip bytes) when present,
 * else the committed fixture.
 *
 *   yarn tsx tools/fixtures/lostReps.ts <dir> [profile ...]
 */
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import {
  ExerciseEngine,
  sourceSupport,
  type EngineEvent,
  type ExerciseDef,
  type PoseFrame,
  type RepRecord,
} from '@gfe/core';
import { findDegraded, isSwap, MATCH_TOL_MS, seesPerson } from './degrade';
import {
  applyWindow,
  evaluateAll,
  loadClips,
  loadDefs,
  readJsonMaybeGz,
  readManifestViews,
  type Clip,
} from './evalLib';
import { CORE_REP_EXERCISES } from './gates';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';
/** Share of a cycle's frames for categories 1 and 2. */
export const LOST_SHARE = 0.1;

export const CATEGORIES = [
  'person',
  'swap',
  'noisy',
  'posture',
  'amplitude',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_VI: Record<Category, string> = {
  person: 'Mất người',
  swap: 'Đổi trái/phải',
  noisy: 'Nhiễu → đếm giờ',
  posture: 'Tư thế bị từ chối',
  amplitude: 'Biên độ hụt',
  other: 'Khác',
};

export type EngineRun = {
  events: EngineEvent[];
  reps: RepRecord[];
  noisyAt: number | null;
};

/** The engine over a clip, as eval:fixtures runs it (predictWithEngine). */
export function runEngine(
  frames: readonly PoseFrame[],
  def: ExerciseDef
): EngineRun | null {
  const source = frames[0]?.src ?? 'mediapipe';
  if (!sourceSupport(def, source).def) return null;
  const engine = new ExerciseEngine(def, { source, armed: true });
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  const noisy = events.findIndex((e) => e.type === 'SIGNAL_TOO_NOISY');
  const counted = noisy < 0 ? events : events.slice(0, noisy);
  return {
    events,
    reps: counted.flatMap((e) => (e.type === 'REP_DONE' ? [e.rep] : [])),
    noisyAt: noisy < 0 ? null : events[noisy]!.t,
  };
}

type Interval = [number, number];

/** Intervals between an `on` event and the next `off` event. */
export function intervals(
  events: readonly EngineEvent[],
  on: EngineEvent['type'],
  off: EngineEvent['type'],
  startsOn: boolean
): Interval[] {
  const out: Interval[] = [];
  let since: number | null = startsOn ? Number.NEGATIVE_INFINITY : null;
  for (const e of events) {
    if (e.type === on && since === null) since = e.t;
    else if (e.type === off && since !== null) {
      out.push([since, e.t]);
      since = null;
    }
  }
  if (since !== null) out.push([since, Number.POSITIVE_INFINITY]);
  return out;
}

const overlaps = (iv: readonly Interval[], s: number, e: number) =>
  iv.some(([a, b]) => a <= e && b >= s);

const overlap = (a: RepRecord, b: RepRecord) =>
  Math.min(a.endT, b.endT) - Math.max(a.startT, b.startT);

/** Clean reps with no degraded rep overlapping them (one to one). */
export function lostReps(
  clean: readonly RepRecord[],
  deg: readonly RepRecord[]
): { lost: RepRecord[]; extra: number } {
  const used = new Set<number>();
  const lost: RepRecord[] = [];
  for (const c of clean) {
    let best = -1;
    let bestOv = 0;
    deg.forEach((d, i) => {
      const ov = overlap(c, d);
      if (!used.has(i) && ov > bestOv) {
        best = i;
        bestOv = ov;
      }
    });
    if (best < 0) lost.push(c);
    else used.add(best);
  }
  return { lost, extra: deg.length - used.size };
}

export type FrameShares = { frames: number; noPerson: number; swaps: number };

/** Degraded frames in [s, e]: how many see no person, how many swap. */
export function frameShares(
  deg: readonly PoseFrame[],
  clean: readonly PoseFrame[],
  s: number,
  e: number
): FrameShares {
  const sorted = [...clean].sort((a, b) => a.t - b.t);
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
  let frames = 0;
  let noPerson = 0;
  let swaps = 0;
  for (const d of deg) {
    if (d.t < s || d.t > e) continue;
    frames++;
    if (!seesPerson(d)) {
      noPerson++;
      continue;
    }
    const c = nearest(d.t);
    if (c && seesPerson(c) && isSwap(d, c)) swaps++;
  }
  return { frames, noPerson, swaps };
}

/** The category of one lost rep (rules in the file comment, in order). */
export function categorize(
  rep: Pick<RepRecord, 'startT' | 'endT'>,
  deg: EngineRun,
  shares: FrameShares,
  restPhase: string
): Category {
  const s = rep.startT;
  const e = rep.endT;
  const share = (n: number) => (shares.frames ? n / shares.frames : 0);
  if (
    overlaps(intervals(deg.events, 'POSE_LOST', 'POSE_FOUND', false), s, e) ||
    share(shares.noPerson) >= LOST_SHARE
  )
    return 'person';
  if (share(shares.swaps) >= LOST_SHARE) return 'swap';
  if (deg.noisyAt !== null && deg.noisyAt <= e) return 'noisy';
  if (
    overlaps(intervals(deg.events, 'POSTURE_LOST', 'POSTURE_OK', true), s, e) ||
    overlaps(intervals(deg.events, 'VIEW_MISMATCH', 'VIEW_OK', false), s, e)
  )
    return 'posture';
  // The counter's phase is the rest phase until its signal crosses the
  // threshold (engine.ts processCounter: PHASE rest / peak).
  let before: string | null = null;
  let leftRest = false;
  for (const ev of deg.events) {
    if (ev.type !== 'PHASE') continue;
    if (ev.t > e) break;
    if (ev.t < s) before = ev.phase;
    else if (ev.phase !== restPhase) leftRest = true;
  }
  if (before !== null && before !== restPhase) leftRest = true;
  if (!leftRest) return 'amplitude';
  return 'other';
}

export type LostRow = {
  profile: string;
  clipId: string;
  exercise: string;
  clean: number;
  degraded: number;
  lost: Array<{ index: number; category: Category; shares: FrameShares }>;
  extra: number;
};

/** Every core clip on setup that has a degraded replay in `dir`. */
export function diagnose(
  dir: string,
  profiles?: readonly string[],
  defsIn?: ReadonlyMap<string, ExerciseDef>,
  committedIn?: readonly Clip[]
) {
  const found = findDegraded(dir);
  const committed = (
    committedIn ?? loadClips(path.join(ROOT, 'fixtures'), DETECTOR)
  ).filter((c) => !c.synthetic && c.labels.split === 'dev');
  const defs = defsIn ?? loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const core = new Set(
    evaluateAll(committed, defs, views)
      .filter(
        (r) =>
          r.mode === 'rep' &&
          r.onSetup === true &&
          r.kind !== 'negative' &&
          (CORE_REP_EXERCISES as readonly string[]).includes(r.exercise)
      )
      .map((r) => `${r.clipId}\u0000${r.exercise}`)
  );
  const byId = new Map(committed.map((c) => [c.id, c]));
  const rows: LostRow[] = [];
  let runClean = 0;
  let fallbackClean = 0;
  for (const profile of [...found.keys()].sort()) {
    if (profiles?.length && !profiles.includes(profile)) continue;
    for (const [id, file] of [...found.get(profile)!].sort()) {
      const c = byId.get(id);
      if (!c) continue;
      const exercises = c.labels.evaluate
        .map((ev) => ev.exercise)
        .filter((ex) => core.has(`${id}\u0000${ex}`));
      if (!exercises.length) continue;
      const own = path.join(
        path.dirname(file),
        `${id}.${DETECTOR}.landmarks.json`
      );
      const ownGz = `${own}.gz`;
      const cleanFile = existsSync(own)
        ? own
        : existsSync(ownGz)
          ? ownGz
          : null;
      if (cleanFile) runClean++;
      else fallbackClean++;
      const window = c.labels.window;
      const cleanFrames: PoseFrame[] = cleanFile
        ? applyWindow(
            (readJsonMaybeGz(cleanFile) as { frames: PoseFrame[] }).frames,
            window
          )
        : c.frames;
      const degFrames = applyWindow(
        (readJsonMaybeGz(file) as { frames: PoseFrame[] }).frames,
        window
      );
      for (const ex of exercises) {
        const def = defs.get(ex)!;
        const r0 = runEngine(cleanFrames, def);
        const r1 = runEngine(degFrames, def);
        if (!r0 || !r1) continue;
        const { lost, extra } = lostReps(r0.reps, r1.reps);
        rows.push({
          profile,
          clipId: id,
          exercise: ex,
          clean: r0.reps.length,
          degraded: r1.reps.length,
          lost: lost.map((rep) => {
            const shares = frameShares(
              degFrames,
              cleanFrames,
              rep.startT,
              rep.endT
            );
            return {
              index: rep.index,
              category: categorize(rep, r1, shares, def.repSequence[0]!),
              shares,
            };
          }),
          extra,
        });
      }
    }
  }
  return { rows, runClean, fallbackClean };
}

const pct = (a: number, b: number) =>
  b ? `${Math.round((100 * a) / b)}%` : '—';

export function lostRepsMarkdown(
  rows: readonly LostRow[],
  runClean: number,
  fallbackClean: number
): string {
  const out = [
    '### Chẩn đoán rep mất khi video xuống cấp (R12 phần D, chỉ chẩn đoán)',
    '',
    `Nhóm lõi trên setup (squat, push-up; dev), engine chấm như \`eval:fixtures\`. Mốc sạch: lần phát lại sạch của cùng run (${runClean} cặp clip × hồ sơ)${fallbackClean ? `, fixture đã commit (${fallbackClean} cặp, không có bản sạch trong thư mục)` : ''}. Một rep sạch không có rep xuống cấp nào chồng lên chu kỳ của nó là rep mất. Loại xét theo thứ tự: mất người (engine POSE_LOST hoặc ≥ ${LOST_SHARE * 100} % khung không thấy người) → đổi trái/phải (≥ ${LOST_SHARE * 100} % khung) → nhiễu đã chuyển sang đếm giờ → tư thế/hướng quay bị từ chối → biên độ hụt (bộ đếm không rời trạng thái nghỉ) → khác.`,
    '',
    `| Profile | Lượt lõi | Lượt đếm đúng như sạch | Rep sạch | Rep mất | ${CATEGORIES.map((c) => CATEGORY_VI[c]).join(' | ')} | Rep thừa |`,
    `|---|---|---|---|---|${CATEGORIES.map(() => '---').join('|')}|---|`,
  ];
  const profiles = [...new Set(rows.map((r) => r.profile))];
  for (const p of profiles) {
    const rs = rows.filter((r) => r.profile === p);
    const lost = rs.flatMap((r) => r.lost);
    const n = (c: Category) => lost.filter((l) => l.category === c).length;
    out.push(
      `| ${p} | ${rs.length} | ${rs.filter((r) => r.clean === r.degraded).length} | ${rs.reduce((a, r) => a + r.clean, 0)} | ${lost.length} | ${CATEGORIES.map((c) => `${n(c)} (${pct(n(c), lost.length)})`).join(' | ')} | ${rs.reduce((a, r) => a + r.extra, 0)} |`
    );
  }
  out.push(
    '',
    'Từng lượt có rep mất (sạch → xuống cấp; rep mất: số thứ tự = loại, % khung không thấy người / % khung đổi bên):',
    '',
    '| Profile | Clip | Bài | Sạch → xuống cấp | Rep mất |',
    '|---|---|---|---|---|'
  );
  for (const r of rows) {
    if (!r.lost.length && r.clean === r.degraded) continue;
    out.push(
      `| ${r.profile} | ${r.clipId} | ${r.exercise} | ${r.clean} → ${r.degraded} | ${
        r.lost
          .map(
            (l) =>
              `#${l.index} ${CATEGORY_VI[l.category]} (${pct(l.shares.noPerson, l.shares.frames)} / ${pct(l.shares.swaps, l.shares.frames)})`
          )
          .join('; ') || '—'
      } |`
    );
  }
  out.push('');
  return out.join('\n');
}

if (require.main === module) {
  const [dir, ...profiles] = process.argv.slice(2);
  if (!dir) {
    console.error(
      'usage: lostReps.ts <dir with degraded landmarks> [profile ...]'
    );
    process.exit(2);
  }
  const { rows, runClean, fallbackClean } = diagnose(dir, profiles);
  process.stdout.write(lostRepsMarkdown(rows, runClean, fallbackClean));
}

export type { Clip };
