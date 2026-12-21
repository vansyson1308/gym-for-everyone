/**
 * R18 engine study (dev only, ADR-0027): phantom squat reps on movements that
 * look like a squat to the knee signal only.
 *
 *   bun tools/fixtures/r18Study.ts parts
 *   bun tools/fixtures/r18Study.ts hard      [--opts JSON] [--seeds n] [--shard i/n] [--deg dir] [--near files]
 *   bun tools/fixtures/r18Study.ts sum       <file>...   (adds the shards up)
 *   bun tools/fixtures/r18Study.ts bounds    (κ and λ by the rule, all people and leave one out)
 *   bun tools/fixtures/r18Study.ts loso      [--opts JSON] [--folds JSON] [--shard i/n]
 *   bun tools/fixtures/r18Study.ts a8        (step back, then squats; ADR-0029)
 *   bun tools/fixtures/r18Study.ts margin    --key rise|share|shoulders [--opts JSON] [--near files]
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
 * `loso` counts the squat runs right before ADR-0027 (`BEFORE`) that the
 * engine with the options loses;
 * `--folds {"person": opts}` gives a person the bounds of the others.
 * `margin` lowers one bound in steps of 0.01 until a phantom set opens.
 *
 * Reported per condition: runs, runs that opened a set, phantom reps, and
 * the largest evidence a held chain reached (a set opens at 2; an opened
 * set counts as 2).
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace, PoseFrame } from '@gfe/core';
import { squatBody } from '../../packages/core/src/__tests__/helpers';
import { ExerciseEngine } from '../../packages/core/src/engine';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  SEGMENTS,
} from '../../packages/core/src/synth';
import { POSTURE_V2 } from '../../packages/core/src/posture';
import { findDegraded } from './degrade';
import {
  applyWindow,
  predictWithEngine,
  readJsonMaybeGz,
  type Clip,
  type EvalEngineOptions,
} from './evalLib';
import { excursions, hardNegatives, type HardClip } from './hardNegatives';
import {
  DEFS,
  loadDev,
  negatives,
  personOf,
  phantomRun,
  seeds,
} from './r16Study';
import { conditions, ok, positiveRuns } from './r17Study';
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

/** The start checks of before ADR-0027 (squat only: one posture family). */
export const BEFORE: EvalEngineOptions = {
  uprightRise: null,
  hipDescent: null,
};
const SQUAT = () => DEFS.get('squat')!;
const squatRuns = () =>
  positiveRuns(loadDev()).filter((r) => r.exercise === 'squat');
const round05 = (x: number) => Math.floor(x / 0.05 + 1e-9) * 0.05;
const p1 = (xs: readonly number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s[Math.floor(0.01 * s.length)] ?? Number.NaN;
};

/** κ, λ: 0.7 × p1 over the squat cycles of dev sets, down to 0.05. */
function bounds(): void {
  const by = new Map<string, CycleTrace[]>();
  for (const run of squatRuns()) {
    const who = personOf(run.clip.id);
    const list = by.get(who) ?? [];
    by.set(who, list);
    for (const sigma of [0, 0.004, 0.006]) {
      for (const sd of sigma ? [1, 2, 3] : [0]) {
        const frames = addNoise(run.clip.frames, { sigma }, sd);
        predictWithEngine({ ...run.clip, frames }, SQUAT(), {
          ...BEFORE,
          onCycle: (c) => list.push(c),
        });
      }
    }
  }
  const row = (name: string, cs: readonly CycleTrace[]) => {
    const share = cs.map((c) => c.hipShare);
    const ratio = cs
      .filter((c) => c.shoulderDrop > 0)
      .map((c) => c.hipDrop / c.shoulderDrop);
    const f = (x: number) => x.toFixed(2);
    console.log(
      `| ${name} | ${cs.length} | ${f(p1(share))} | ${f(round05(0.7 * p1(share)))} | ${f(p1(ratio))} | ${f(round05(0.7 * p1(ratio)))} | ${f(p1(cs.map((c) => c.topRise)))} |`
    );
  };
  console.log(
    '| Tính từ | Chu kỳ | p1 `share` | κ | p1 hông ÷ vai | λ | p1 `rise` |'
  );
  console.log('|---|---|---|---|---|---|---|');
  row('mọi người', [...by.values()].flat());
  for (const who of [...by.keys()].sort()) {
    row(
      `bỏ ${who}`,
      [...by].filter(([k]) => k !== who).flatMap(([, v]) => v)
    );
  }
}

/** Squat runs right before ADR-0027 and wrong with the person's fold bounds. */
function loso(argv: readonly string[]): void {
  const opts = JSON.parse(arg(argv, '--opts') ?? '{}') as EvalEngineOptions;
  const folds = JSON.parse(arg(argv, '--folds') ?? '{}') as Record<
    string,
    EvalEngineOptions
  >;
  const [si, sn] = (arg(argv, '--shard') ?? '0/1').split('/').map(Number) as [
    number,
    number,
  ];
  let runs = 0;
  let base = 0;
  let kept = 0;
  let gained = 0;
  const min = {
    topRise: Infinity,
    share: Infinity,
    ratio: Infinity,
  };
  const lost: string[] = [];
  const conds = conditions();
  squatRuns().forEach((run, k) => {
    if (k % sn !== si) return;
    const mine = { ...opts, ...folds[personOf(run.clip.id)] };
    for (const cond of conds) {
      for (const sd of cond.seeds) {
        const frames = cond.frames(run.clip, sd);
        if (!frames) continue;
        runs++;
        const a = predictWithEngine(
          { ...run.clip, frames },
          SQUAT(),
          BEFORE
        ).reps;
        // Cycles that opened the set: the real side of every margin.
        let chain: CycleTrace[] = [];
        const b = predictWithEngine({ ...run.clip, frames }, SQUAT(), {
          ...mine,
          onCycle: (c) => {
            if (c.setOpen) return;
            chain = c.startRefused ? [] : [...chain, c];
            if (!c.opened) return;
            for (const x of chain.slice(-2)) {
              min.topRise = Math.min(min.topRise, x.topRise);
              // Not measured for a cycle cut off at the bottom.
              if (x.hipShare < min.share) min.share = x.hipShare;
              if (x.shoulderDrop > 0)
                min.ratio = Math.min(min.ratio, x.hipDrop / x.shoulderDrop);
            }
          },
        }).reps;
        if (ok(run, a)) base++;
        if (ok(run, a) && ok(run, b)) kept++;
        if (!ok(run, a) && ok(run, b)) gained++;
        if (ok(run, a) && !ok(run, b))
          lost.push(`${cond.name} seed ${sd} ${run.clip.id} ${a} → ${b}`);
      }
    }
  });
  console.log(
    JSON.stringify({
      cmd: 'loso',
      runs,
      base,
      kept,
      gained,
      lost: lost.length,
      min,
    })
  );
  for (const l of lost) console.log(`  lost: ${l}`);
}

/** Highest value of one bound at which a run of the hard set opens. */
function margin(argv: readonly string[]): void {
  const opts = JSON.parse(arg(argv, '--opts') ?? '{}') as EvalEngineOptions;
  const key = arg(argv, '--key') ?? 'rise';
  const near = nearSet(argv);
  const d = opts.hipDescent ?? SQUAT().counter!.hipDescent!;
  const at = (b: number): EvalEngineOptions =>
    key === 'rise'
      ? { ...opts, uprightRise: b }
      : {
          ...opts,
          hipDescent: {
            minShare: key === 'share' ? b : d.minShare,
            minOfShoulders: key === 'shoulders' ? b : d.minOfShoulders,
          },
        };
  const from =
    key === 'rise'
      ? (opts.uprightRise ?? POSTURE_V2.standingUprightRise)
      : key === 'share'
        ? d.minShare
        : d.minOfShoulders;
  let worst = Number.NEGATIVE_INFINITY;
  let who = '—';
  let runs = 0;
  for (const h of hardNegatives(loadDev())) {
    for (const [sigma, seed] of [
      [0, 0] as const,
      ...HARD_SIGMAS.flatMap((s) => seeds(10).map((x) => [s, x] as const)),
    ]) {
      if (
        near &&
        !near.has(rowKey({ profile: 'sạch', ...h }, `${sigma}|${seed}`))
      )
        continue;
      const fr = sigma ? addNoise(h.frames, { sigma }, seed) : h.frames;
      runs++;
      const opens = (b: number) => phantomRun(fr, SQUAT(), at(b)).reps > 0;
      if (!opens(from - 0.4)) continue;
      for (let b = from; b > Math.max(worst, from - 0.4); b -= 0.01) {
        if (!opens(b)) continue;
        worst = b;
        who = `${h.source} · ${h.name} · σ ${sigma} seed ${seed}`;
        break;
      }
    }
  }
  console.log(
    JSON.stringify({
      cmd: 'margin',
      key,
      runs,
      from,
      opensAt: worst,
      margin: from - worst,
      who,
    })
  );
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
          const engine = new ExerciseEngine(SQUAT());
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
  else if (cmd === 'bounds') bounds();
  else if (cmd === 'loso') loso(argv);
  else if (cmd === 'margin') margin(argv);
  else if (cmd === 'a8') a8();
  else if (cmd === 'sum') console.log(summarise(readRows(argv.slice(1))));
  else console.log('usage: r18Study.ts parts|hard|sum|bounds|loso|margin|a8');
}

if (require.main === module) main(process.argv.slice(2));
