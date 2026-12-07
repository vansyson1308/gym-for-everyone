/**
 * G6 (R10, docs/adr/0006-pose-detector.md round 4): the real frame-skip
 * replay, scored offline. device-replay ran mp-full on only the frames a
 * phone pipeline at each level would take (example/src/replay/frameSkip.ts)
 * and exported `<id>.mp-full-g6-<level>.landmarks.json`; this scores those
 * fixtures with the core, next to the landmark simulation of the same level
 * on the native-rate mp-full fixtures (same frames, jitter 0, no noise): the
 * two differ only by what the detector saw (its tracking runs on fewer
 * frames).
 *
 * Pass (ADR-0006 round 4, QC-R09): at 10 fps, core exact ≥ G1 − 2 over the
 * whole core group, 0 phantom reps, hold error ≤ 1.5 s. f_min = the lowest
 * level such that it and every higher level pass both G2 and G6.
 */
import type { ExerciseDef } from '@gfe/core';
import { G6_LEVELS } from '../../example/src/replay/frameSkip';
import type { Clip, ClipResult } from './evalLib';
import {
  g2MinCoreP10,
  g6MinCore,
  GATES,
  runCondition,
  runLevel,
  scoreRun,
  type GateVerdict,
  type RunScore,
} from './gates';

export const G6_GATE_LEVEL = '10';
export const G6_DETECTOR = 'mp-full';

export const g6Detector = (level: string) => `${G6_DETECTOR}-g6-${level}`;

export type G6Level = {
  level: string;
  /** Clips with a G6 fixture at this level. */
  clips: number;
  device: RunScore | null;
  sim: RunScore | null;
  verdict: GateVerdict;
  /** Clips where the device replay and the simulation count differently. */
  differ: Array<{
    clipId: string;
    exercise: string;
    label: number | null;
    device: number | null;
    sim: number | null;
  }>;
};

export function g6Verdict(device: RunScore | null, g1: RunScore): GateVerdict {
  if (!device) return { pass: false, why: ['chưa có fixture G6'] };
  const why: string[] = [];
  if (device.coreRuns !== g1.coreRuns) {
    why.push(`nhóm lõi ${device.coreRuns}/${g1.coreRuns} lượt có fixture`);
  }
  const min = g6MinCore(g1.coreExact);
  if (device.coreExact < min) why.push(`lõi ${device.coreExact} < ${min}`);
  if (device.phantomReps > 0) why.push(`${device.phantomReps} rep ảo`);
  if (
    device.maxHoldErrorMs !== null &&
    device.maxHoldErrorMs > GATES.maxHoldErrorMs
  ) {
    why.push(`giữ lệch ${(device.maxHoldErrorMs / 1000).toFixed(1)} s`);
  }
  return { pass: why.length === 0, why };
}

const key = (r: ClipResult) => `${r.clipId}|${r.exercise}|${r.kind ?? ''}`;

export function g6Level(
  level: string,
  deviceClips: readonly Clip[],
  nativeClips: readonly Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  g1: RunScore
): G6Level {
  const cell = G6_LEVELS[level];
  if (!cell) throw new Error(`unknown G6 level ${level}`);
  if (deviceClips.length === 0) {
    return {
      level,
      clips: 0,
      device: null,
      sim: null,
      verdict: g6Verdict(null, g1),
      differ: [],
    };
  }
  const ids = new Set(deviceClips.map((c) => c.id));
  const devRes = runCondition(deviceClips, defs, views, {}, 0);
  const simRes = runCondition(
    nativeClips.filter((c) => ids.has(c.id)),
    defs,
    views,
    { cell, jitter: 0 },
    0
  );
  const sims = new Map(simRes.map((r) => [key(r), r]));
  const differ = devRes
    .filter(
      (r) => r.mode === 'rep' && sims.get(key(r))?.predReps !== r.predReps
    )
    .map((r) => ({
      clipId: r.clipId,
      exercise: r.exercise,
      label: r.labelReps,
      device: r.predReps,
      sim: sims.get(key(r))?.predReps ?? null,
    }));
  const device = scoreRun(devRes);
  return {
    level,
    clips: deviceClips.length,
    device,
    sim: scoreRun(simRes),
    verdict: g6Verdict(device, g1),
    differ,
  };
}

/** f_min over levels from high to low: G2 and G6 both pass, here and above. */
export function g6FMin(
  levels: readonly { level: string; g2: boolean; g6: boolean }[]
): string | null {
  let best: string | null = null;
  for (const l of levels) {
    if (!(l.g2 && l.g6)) break;
    best = l.level;
  }
  return best;
}

const sec = (ms: number | null) =>
  ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`;
const ok = (b: boolean) => (b ? 'đạt' : 'trượt');
const score = (s: RunScore | null) =>
  s
    ? `${s.coreExact}/${s.coreRuns} · ảo ${s.phantomReps} · giữ ${sec(s.maxHoldErrorMs)}`
    : '—';

export function g6Report(
  nativeClips: readonly Clip[],
  deviceClips: (level: string) => Clip[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  seeds?: readonly number[]
): { markdown: string; pass: boolean; fMin: string | null } {
  const g1 = scoreRun(runCondition(nativeClips, defs, views, {}, 0));
  const g2Min = g2MinCoreP10(g1.coreExact);
  const rows = Object.keys(G6_LEVELS).map((level) => {
    const r = g6Level(level, deviceClips(level), nativeClips, defs, views, g1);
    const g2 = runLevel(nativeClips, defs, views, level, {}, g2Min, seeds);
    return { ...r, g2: g2.pass };
  });
  const gate = rows.find((r) => r.level === G6_GATE_LEVEL)!;
  const fMin = g6FMin(
    rows.map((r) => ({ level: r.level, g2: r.g2, g6: r.verdict.pass }))
  );
  const out = [
    `### G6 — phát lại bỏ khung thật trên emulator (${G6_DETECTOR})`,
    '',
    `G1 ${G6_DETECTOR} tốc độ gốc: lõi ${g1.coreExact}/${g1.coreRuns} → G6 cần lõi ≥ ${g6MinCore(g1.coreExact)}, 0 rep ảo, giữ lệch ≤ ${GATES.maxHoldErrorMs / 1000} s. Mô phỏng: cùng mức trên fixture tốc độ gốc, dao động 0, không nhiễu (cùng khung với phát lại).`,
    '',
    '| Mức | Camera / L | Clip | Phát lại thật (lõi · rep ảo · giữ) | Mô phỏng landmark | G6 | G2 | Clip đếm khác nhau (nhãn: thật / mô phỏng) |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => {
      const c = G6_LEVELS[r.level]!;
      const d = r.differ
        .map(
          (x) =>
            `${x.clipId} ${x.exercise} (${x.label ?? '—'}: ${x.device ?? '—'} / ${x.sim ?? '—'})`
        )
        .join('; ');
      return `| ${r.level} | ${c.cameraFps} / ${c.busyMs} ms | ${r.clips} | ${score(r.device)} | ${score(r.sim)} | ${ok(r.verdict.pass)}${r.verdict.why.length ? ` (${r.verdict.why.join('; ')})` : ''} | ${ok(r.g2)} | ${d || '—'} |`;
    }),
    '',
    `G6 (${G6_GATE_LEVEL} khung/s): **${gate.verdict.pass ? 'ĐẠT' : 'CHƯA ĐẠT'}** · **f_min (G2 và G6) = ${fMin ?? 'không có'}**`,
    '',
  ];
  return { markdown: out.join('\n'), pass: gate.verdict.pass, fMin };
}
