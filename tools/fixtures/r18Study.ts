/**
 * R18 engine study (dev only, ADR-0027): phantom squat reps on movements that
 * look like a squat to the knee signal only.
 *
 *   bun tools/fixtures/r18Study.ts parts
 *   bun tools/fixtures/r18Study.ts hard      [--opts JSON] [--seeds n] [--shard i/n] [--deg dir] [--near files]
 *   bun tools/fixtures/r18Study.ts sum       <file>...   (adds the shards up)
 *   bun tools/fixtures/r18Study.ts a8        (step back, then squats; ADR-0029)
 *
 * `hard` runs the squat engine on the harder negatives (hardNegatives.ts:
 * dev negative clips under another tempo, size, framing or mirrored, and
 * their own bends and sits repeated), clean and with landmark noise σ 0.002
 * / 0.004 / 0.006. With `--deg` the same set is built from the dark, blur
 * and lowres replays of a Device run (`replay-fixtures-<sha>` artifact),
 * cut at the times found on the clean landmarks, clean and with σ 0.004.
 *
 * `--near a.jsonl,b.jsonl` keeps only the runs which those rows (the engine
 * without options) opened or brought to an evidence of 1.5 or more: the
 * candidates only refuse cycles, so the others cannot open.
 *
 * The candidates of ADR-0027 and their commands (`bounds`, `loso`, `margin`)
 * are at the commit named in the ADR: they lost real reps and are not here.
 *
 * Reported per condition: runs, runs that opened a set, phantom reps, and
 * the largest evidence a held chain reached (a set opens at 2; an opened
 * set counts as 2).
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import { squatBody } from '../../packages/core/src/__tests__/helpers';
import { ExerciseEngine } from '../../packages/core/src/engine';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  SEGMENTS,
} from '../../packages/core/src/synth';
import { findDegraded } from './degrade';
import {
  applyWindow,
  readJsonMaybeGz,
  type Clip,
  type EvalEngineOptions,
} from './evalLib';
import { excursions, hardNegatives, type HardClip } from './hardNegatives';
import { DEFS, loadDev, negatives, phantomRun, seeds } from './r16Study';
import { addNoise } from './simulate';

export const HARD_SIGMAS = [0.002, 0.004, 0.006] as const;

export type HardRow = {
  profile: string;
  source: string;
  family: string;
  name: string;
  sigma: number;
  seed: number;
  reps: number;
  evidence: number;
};

const arg = (argv: readonly string[], name: string) => {
  const j = argv.indexOf(name);
  return j < 0 ? undefined : argv[j + 1];
};

/** Clean landmarks, or every degraded profile found under `dir`. */
export function hardSets(
  dir?: string
): Array<{ profile: string; clips: HardClip[] }> {
  const clean = loadDev();
  if (!dir) return [{ profile: 'sạch', clips: hardNegatives(clean) }];
  const found = findDegraded(dir);
  return [...found.keys()].sort().map((profile) => {
    const files = found.get(profile)!;
    const clips = negatives(clean).flatMap((c): Clip[] => {
      const file = files.get(c.id);
      if (!file) return [];
      const doc = readJsonMaybeGz(file) as { frames: PoseFrame[] };
      return [{ ...c, frames: applyWindow(doc.frames, c.labels.window) }];
    });
    return { profile, clips: hardNegatives(clips, clean) };
  });
}

const rowKey = (r: Pick<HardRow, 'profile' | 'source' | 'name'>, at: string) =>
  `${r.profile}|${r.source}|${r.name}|${at}`;

/** Runs of `--near` files worth measuring again, or null for all. */
function nearSet(argv: readonly string[]): Set<string> | null {
  const files = arg(argv, '--near');
  if (!files) return null;
  return new Set(
    readRows(files.split(','))
      .filter((r) => r.reps > 0 || r.evidence >= 1.5)
      .map((r) => rowKey(r, `${r.sigma}|${r.seed}`))
  );
}

function hard(argv: readonly string[]): void {
  const opts = JSON.parse(arg(argv, '--opts') ?? '{}') as EvalEngineOptions;
  const n = Number(arg(argv, '--seeds') ?? 30);
  const [si, sn] = (arg(argv, '--shard') ?? '0/1').split('/').map(Number) as [
    number,
    number,
  ];
  const dir = arg(argv, '--deg');
  const def = DEFS.get('squat')!;
  const sigmas = dir ? [0.004] : HARD_SIGMAS;
  const near = nearSet(argv);
  for (const { profile, clips } of hardSets(dir)) {
    clips.forEach((h, k) => {
      if (k % sn !== si || !h.frames.length) return;
      for (const [sigma, seed] of [
        [0, 0] as const,
        ...sigmas.flatMap((s) => seeds(n).map((x) => [s, x] as const)),
      ]) {
        const key = rowKey({ profile, ...h }, `${sigma}|${seed}`);
        if (near && !near.has(key)) continue;
        const fr = sigma ? addNoise(h.frames, { sigma }, seed) : h.frames;
        const r = phantomRun(fr, def, opts);
        const row: HardRow = {
          profile,
          source: h.source,
          family: h.family,
          name: h.name,
          sigma,
          seed,
          reps: r.reps,
          evidence: r.maxEvidence,
        };
        console.log(JSON.stringify(row));
      }
    });
  }
}

/** Markdown of the rows: per profile, family and σ, then per variant. */
export function summarise(rows: readonly HardRow[]): string {
  const out = [
    '| Hồ sơ | Nhóm | σ | Lượt | Lượt mở hiệp ảo | Rep ảo | Bằng chứng lớn nhất khi chưa mở |',
    '|---|---|---|---|---|---|---|',
  ];
  const by = new Map<string, HardRow[]>();
  for (const r of rows) {
    const k = `${r.profile} | ${r.family === 'spliced' ? 'ghép đoạn' : 'đổi nhịp, cỡ, khung'} | ${r.sigma}`;
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  const line = (k: string, rs: readonly HardRow[]) => {
    const open = rs.filter((r) => r.reps > 0);
    const ev = Math.max(0, ...rs.filter((r) => !r.reps).map((r) => r.evidence));
    return `| ${k} | ${rs.length} | ${open.length} | ${open.reduce((s, r) => s + r.reps, 0)} | ${ev.toFixed(2)} |`;
  };
  for (const k of [...by.keys()].sort()) out.push(line(k, by.get(k)!));
  out.push(line('**mọi** | | ', rows));
  const variant = new Map<string, HardRow[]>();
  for (const r of rows) {
    const k = `${r.profile} · ${r.source} · ${r.name}`;
    variant.set(k, [...(variant.get(k) ?? []), r]);
  }
  out.push('', '| Bản thử còn mở hiệp ảo | Lượt mở / lượt |', '|---|---|');
  for (const [k, rs] of variant) {
    const open = rs.filter((r) => r.reps > 0).length;
    if (open) out.push(`| ${k} | ${open}/${rs.length} |`);
  }
  return out.join('\n');
}

/**
 * A8 (ADR-0011 addendum, ADR-0029): a synthetic person 4 s close to the
 * phone (×1.3), one step back (×0.65), six squats at once.
 */
function a8(): void {
  const REP1_END = 6000;
  const side = (k: number) => squatBody(lerp(178, 85, k), lerp(5, 35, k));
  const front = (k: number) => {
    const thighDrop = SEGMENTS.thigh * (1 - k);
    const shinDrop = SEGMENTS.shin * lerp(1, 0.9, k);
    return frontBody({
      hip: { x: 0.28, y: 0.85 - thighDrop - shinDrop },
      thighDrop,
      shinDrop,
      kneeSpread: lerp(0.06, 0.09, k),
    });
  };
  console.log(
    '| Góc | Khung/s | Lượt | Đủ 6/6 | Số đầu so với hết rep 1 (s) | Lượt có lần huỷ |'
  );
  console.log('|---|---|---|---|---|---|');
  for (const [view, body] of [
    ['ngang', side],
    ['chính diện', front],
  ] as const) {
    for (const fps of [30, 10]) {
      const late: number[] = [];
      let full = 0;
      let cancelled = 0;
      for (const noise of [0, 0.002, 0.004]) {
        for (const seed of seeds(5)) {
          const frames = renderSequence(
            (t) => body(repProfile(t, 6, 2000, 600, 4000)),
            21_000,
            view === 'ngang' ? { mirrorFarSide: 0.5 } : {},
            { fps, noise, seed }
          ).map((f) => {
            const k = f.t < 4000 ? 1.3 : 0.65;
            const lm = f.lm.map((p) => {
              const x = 0.5 + (p.x - 0.5) * k;
              const y = 0.5 + (p.y - 0.5) * k;
              const out = x < 0 || x > 1 || y < 0 || y > 1;
              return { ...p, x, y, v: out ? 0.05 : p.v };
            });
            return { ...f, lm };
          });
          const engine = new ExerciseEngine(DEFS.get('squat')!);
          const events = frames.flatMap((f) => engine.process(f));
          const first = events.find(
            (e) => e.type === 'REP_PENDING' || e.type === 'REP_DONE'
          );
          late.push(first ? (first.t - REP1_END) / 1000 : Infinity);
          if (events.filter((e) => e.type === 'REP_DONE').length === 6) full++;
          if (events.some((e) => e.type === 'REP_CANCELLED')) cancelled++;
        }
      }
      console.log(
        `| ${view} | ${fps} | ${late.length} | ${full} | ${Math.min(...late).toFixed(2)} … ${Math.max(...late).toFixed(2)} | ${cancelled} |`
      );
    }
  }
}

function parts(): void {
  for (const c of negatives(loadDev())) {
    const ps = excursions(c);
    console.log(
      `${c.id}: ${ps.length}${ps.map((p) => ` · ${(p.from / 1000).toFixed(1)}–${(p.to / 1000).toFixed(1)} s ${p.source}`).join('')}`
    );
  }
}

export function readRows(files: readonly string[]): HardRow[] {
  return files.flatMap((f) =>
    readFileSync(path.resolve(f), 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l) as HardRow)
  );
}

function main(argv: string[]): void {
  const cmd = argv[0];
  if (cmd === 'parts') parts();
  else if (cmd === 'hard') hard(argv);
  else if (cmd === 'a8') a8();
  else if (cmd === 'sum') console.log(summarise(readRows(argv.slice(1))));
  else console.log('usage: r18Study.ts parts|hard|sum|a8');
}

if (require.main === module) main(process.argv.slice(2));
