/**
 * R19 engine study (dev only, ADR-0030): a squat cycle is a rep only if the
 * hips really go down.
 *
 *   bun tools/fixtures/r19Study.ts dist  [--seeds n]             # D per signal, thresholds by the rule
 *   bun tools/fixtures/r19Study.ts loso  [--seeds n] [--shard i/n]   # C1, one JSON row per run
 *   bun tools/fixtures/r19Study.ts loso-sum <file>...            # adds the shards up
 *   bun tools/fixtures/r19Study.ts lifts [--seeds n]             # synthetic foot lifts, front view
 *   bun tools/fixtures/r19Study.ts march [--seeds n]             # synthetic marching, side view (information)
 *
 * `dist` measures hip drop ÷ leg length of every rep the engine counted on
 * the dev squat runs, with the check off, and prints the threshold the rule
 * of the ADR gives per signal, for everyone and with each person left out.
 * `loso` runs every dev squat run with the check off and with the threshold
 * of the fold that leaves its person out. `lifts` runs a synthetic person
 * who lifts one foot at a time, with the check off and as declared in the
 * content.
 *
 * Every number comes from the committed dev fixtures (`mp-full`) or from
 * synthetic poses; no holdout clip is read.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { CycleTrace, ExerciseDef, PoseFrame } from '@gfe/core';
import { footLiftFrames } from '../../packages/core/src/__tests__/helpers';
import {
  renderSequence,
  SEGMENTS,
  sideBody,
} from '../../packages/core/src/synth';
import { predictWithEngine, type Clip } from './evalLib';
import { DEFS, loadDev, personOf, seeds } from './r16Study';
import { positiveRuns } from './r17Study';
import { addNoise } from './simulate';

export const SIGMAS = [0.002, 0.004, 0.006] as const;
/** Rounding step of a threshold (ADR-0011). */
const STEP = 0.05;
const DEG = Math.PI / 180;

const arg = (argv: readonly string[], name: string) => {
  const j = argv.indexOf(name);
  return j < 0 ? undefined : argv[j + 1];
};

type Signals = NonNullable<ExerciseDef['counter']>['signals'];
type View = keyof Signals;

/** Signal key as the counter reports it (`view:index`). */
const keysOf = (def: ExerciseDef): string[] =>
  Object.entries(def.counter?.signals ?? {}).flatMap(([view, list]) =>
    (list ?? []).map((_, i) => `${view}:${i}`)
  );

/**
 * A copy of `def` whose signals declare the hip drop bounds of `min` (by
 * signal key) and no other; a bound of 0 or none means not declared.
 */
export function withHipDrop(
  def: ExerciseDef,
  min: Readonly<Record<string, number>>
): ExerciseDef {
  const counter = def.counter!;
  const signals: Signals = {};
  for (const [view, list] of Object.entries(counter.signals)) {
    signals[view as View] = (list ?? []).map((s, i) => {
      const rest = { ...s };
      delete rest.hipDrop;
      const m = min[`${view}:${i}`] ?? 0;
      return m > 0
        ? {
            ...rest,
            hipDrop: { unit: 'leg' as const, min: m, reason: 'r19Study' },
          }
        : rest;
    });
  }
  return { ...def, counter: { ...counter, signals } };
}

/**
 * g of the ADR: the hip drop, in leg lengths, of the shallowest cycle the
 * content lets the signal count, if the hips did all of it.
 */
export function shallowestDrop(def: ExerciseDef, key: string): number {
  const [view, i] = key.split(':') as [View, string];
  const sig = def.counter!.signals[view]![Number(i)]!;
  if (sig.scale === 'rest') return sig.minAmplitude;
  const start = sig.rom?.start ?? 180;
  return (
    Math.sin((start / 2) * DEG) -
    Math.sin(((start - sig.minAmplitude) / 2) * DEG)
  );
}

/** Threshold of the rule: half the smaller of min D and g, rounded down. */
export function threshold(minD: number, g: number): number {
  const half = 0.5 * Math.min(minD, g);
  return Math.floor(half / STEP + 1e-9) * STEP;
}

type Cond = { name: string; sigma: number; seed: number };
const conditions = (n: number): Cond[] => [
  { name: 'sạch', sigma: 0, seed: 0 },
  ...SIGMAS.flatMap((sigma) =>
    seeds(n).map((seed) => ({ name: `σ ${sigma}`, sigma, seed }))
  ),
];
const framesOf = (clip: Clip, c: Cond): PoseFrame[] =>
  c.sigma ? addNoise(clip.frames, { sigma: c.sigma }, c.seed) : clip.frames;

const squatRuns = () =>
  positiveRuns(loadDev()).filter((r) => r.exercise === 'squat');
const exact = (r: { reps: number; alt: number[] }, n: number) =>
  n === r.reps || r.alt.includes(n);

/** Counted cycles of one run: the traces whose end is a rep's end. */
function counted(clip: Clip, frames: PoseFrame[], def: ExerciseDef) {
  const traces: CycleTrace[] = [];
  const p = predictWithEngine({ ...clip, frames }, def, {
    onCycle: (c) => traces.push(c),
  });
  const ends = new Set(p.repCycleEnds);
  return { reps: p.reps, cycles: traces.filter((c) => ends.has(c.endT)) };
}

const q = (xs: readonly number[], p: number) =>
  xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]! : NaN;
const f3 = (x: number) => (Number.isFinite(x) ? x.toFixed(3) : 'NaN');

type DRow = { key: string; person: string; cond: string; ratio: number };

function measureD(n: number): DRow[] {
  const off = withHipDrop(DEFS.get('squat')!, {});
  const rows: DRow[] = [];
  for (const run of squatRuns()) {
    for (const c of conditions(n)) {
      for (const cy of counted(run.clip, framesOf(run.clip, c), off).cycles) {
        rows.push({
          key: cy.key ?? '?',
          person: personOf(run.clip.id),
          cond: c.name,
          ratio: cy.hipDrop / cy.legUnit,
        });
      }
    }
  }
  return rows;
}

/** Thresholds per signal key from the rows of everyone but `without`. */
function thresholds(
  rows: readonly DRow[],
  def: ExerciseDef,
  without?: string
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of keysOf(def)) {
    const d = rows
      .filter((r) => r.key === key && r.person !== without)
      .map((r) => r.ratio)
      .filter(Number.isFinite);
    out[key] = d.length
      ? threshold(Math.min(...d), shallowestDrop(def, key))
      : 0;
  }
  return out;
}

function dist(argv: readonly string[]): void {
  const n = Number(arg(argv, '--seeds') ?? 30);
  const def = DEFS.get('squat')!;
  const rows = measureD(n);
  const persons = [...new Set(squatRuns().map((r) => personOf(r.clip.id)))];
  console.log(
    `squat runs ${squatRuns().length}, persons ${persons.length}, conditions ${conditions(n).length}`
  );
  console.log(
    '| Tín hiệu | Nhóm | n | NaN | min / p1 / p10 / p50 / p90 / max |'
  );
  console.log('|---|---|---|---|---|');
  const line = (key: string, name: string, rs: readonly DRow[]) => {
    const xs = rs
      .map((r) => r.ratio)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    console.log(
      `| ${key} | ${name} | ${rs.length} | ${rs.length - xs.length} | ${[0, 0.01, 0.1, 0.5, 0.9, 1].map((p) => f3(q(xs, p))).join(' / ')} |`
    );
  };
  for (const key of keysOf(def)) {
    const of = rows.filter((r) => r.key === key);
    line(key, 'mọi điều kiện', of);
    for (const c of ['sạch', ...SIGMAS.map((s) => `σ ${s}`)]) {
      line(
        key,
        c,
        of.filter((r) => r.cond === c)
      );
    }
    for (const p of persons) {
      const rs = of.filter((r) => r.person === p);
      if (rs.length) line(key, p, rs);
    }
  }
  console.log('\n| Bỏ ra | ' + keysOf(def).join(' | ') + ' |');
  console.log(
    '|---|' +
      keysOf(def)
        .map(() => '---|')
        .join('')
  );
  const show = (name: string, t: Record<string, number>) =>
    console.log(
      `| ${name} | ${keysOf(def)
        .map((k) => `${t[k]!.toFixed(2)} (g ${f3(shallowestDrop(def, k))})`)
        .join(' | ')} |`
    );
  show('không ai', thresholds(rows, def));
  for (const p of persons) show(p, thresholds(rows, def, p));
}

type LosoRow = {
  clip: string;
  person: string;
  cond: string;
  seed: number;
  label: number;
  base: number;
  fold: number;
  all: number;
  okBase: boolean;
  okFold: boolean;
  okAll: boolean;
};

/**
 * C1: every squat run with the check off (`base`), with the thresholds of
 * the fold that leaves its person out (`fold`) and with the thresholds from
 * everyone (`all`). The D rows come from a full `dist` pass first.
 */
function loso(argv: readonly string[]): void {
  const n = Number(arg(argv, '--seeds') ?? 30);
  const [si, sn] = (arg(argv, '--shard') ?? '0/1').split('/').map(Number) as [
    number,
    number,
  ];
  const def = DEFS.get('squat')!;
  const rows = measureD(n);
  const off = withHipDrop(def, {});
  const all = thresholds(rows, def);
  const defAll = withHipDrop(def, all);
  console.log(JSON.stringify({ thresholds: all }));
  squatRuns().forEach((run, k) => {
    if (k % sn !== si) return;
    const person = personOf(run.clip.id);
    const t = thresholds(rows, def, person);
    const same = keysOf(def).every((key) => t[key] === all[key]);
    const defFold = same ? defAll : withHipDrop(def, t);
    console.log(JSON.stringify({ person, clip: run.clip.id, fold: t }));
    for (const c of conditions(n)) {
      const fr = framesOf(run.clip, c);
      const clip = { ...run.clip, frames: fr };
      const base = predictWithEngine(clip, off).reps;
      const a = predictWithEngine(clip, defAll).reps;
      const f = same ? a : predictWithEngine(clip, defFold).reps;
      const row: LosoRow = {
        clip: run.clip.id,
        person,
        cond: c.name,
        seed: c.seed,
        label: run.reps,
        base,
        fold: f,
        all: a,
        okBase: exact(run, base),
        okFold: exact(run, f),
        okAll: exact(run, a),
      };
      console.log(JSON.stringify(row));
    }
  });
}

function losoSum(files: readonly string[]): void {
  const rows = files.flatMap((f) =>
    readFileSync(path.resolve(f), 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('{"clip"'))
      .map((l) => JSON.parse(l) as LosoRow)
  );
  const lost = (k: 'okFold' | 'okAll') => rows.filter((r) => r.okBase && !r[k]);
  const gained = (k: 'okFold' | 'okAll') =>
    rows.filter((r) => !r.okBase && r[k]);
  const differs = rows.filter((r) => r.base !== r.fold || r.base !== r.all);
  console.log(
    JSON.stringify({
      runs: rows.length,
      exactBase: rows.filter((r) => r.okBase).length,
      exactFold: rows.filter((r) => r.okFold).length,
      exactAll: rows.filter((r) => r.okAll).length,
      lostFold: lost('okFold').length,
      lostAll: lost('okAll').length,
      gainedFold: gained('okFold').length,
      gainedAll: gained('okAll').length,
      countDiffers: differs.length,
    })
  );
  for (const r of differs) {
    console.log(
      `  diff: ${r.cond} seed ${r.seed} ${r.clip} label ${r.label}: ${r.base} → fold ${r.fold}, all ${r.all}`
    );
  }
}

/**
 * Synthetic foot lifts (core test helper): ten lifts standing, and five
 * squats then three lifts, with the check off and as the content declares
 * it. The ratio is the largest hip drop ÷ leg of any cycle of a foot lift.
 */
function lifts(argv: readonly string[]): void {
  const n = Number(arg(argv, '--seeds') ?? 30);
  const def = DEFS.get('squat')!;
  const off = withHipDrop(def, {});
  console.log(
    '| Chuỗi | σ | Lượt | Rep (tắt): nhỏ nhất … lớn nhất | Rep (nội dung): nhỏ nhất … lớn nhất | Lượt đúng (nội dung) | Tỉ lệ lớn nhất của chu kỳ nhấc chân |'
  );
  console.log('|---|---|---|---|---|---|---|');
  for (const [name, o, want] of [
    ['10 lần nhấc chân', { lifts: 10 }, 0],
    ['10 lần nhấc chân cao 0,15', { lifts: 10, liftHeight: 0.15 }, 0],
    ['5 squat rồi 3 lần nhấc chân', { squats: 5, lifts: 3 }, 5],
    [
      '5 squat nông (0,25) rồi 3 lần nhấc chân',
      { squats: 5, depth: 0.25, lifts: 3 },
      5,
    ],
  ] as const) {
    for (const sigma of [0, ...SIGMAS]) {
      const a: number[] = [];
      const b: number[] = [];
      let right = 0;
      let top = 0;
      for (const seed of sigma ? seeds(n) : [1]) {
        const frames = footLiftFrames({ ...o, noise: sigma, seed });
        const run = (d: ExerciseDef) => {
          const traces: CycleTrace[] = [];
          const clip = { id: 'synthetic', frames } as unknown as Clip;
          const p = predictWithEngine(clip, d, {
            onCycle: (c) => traces.push(c),
          });
          return { reps: p.reps, traces };
        };
        const x = run(off);
        const y = run(def);
        a.push(x.reps);
        b.push(y.reps);
        if (y.reps === want) right++;
        // Foot lifts last 400 ms on the signal; squats 1.3 s and more.
        for (const c of x.traces) {
          if (c.durationMs < 1000) top = Math.max(top, c.hipDrop / c.legUnit);
        }
      }
      console.log(
        `| ${name} | ${sigma} | ${a.length} | ${Math.min(...a)} … ${Math.max(...a)} | ${Math.min(...b)} … ${Math.max(...b)} | ${right}/${a.length} | ${f3(top)} |`
      );
    }
  }
}

/**
 * Side view, marching in place (information only: the knee signal declares
 * no hip drop). The hips stay; one thigh at a time swings `deg` forward
 * with the shin hanging, every 1.2 s, each lift `ms` long.
 */
function sideMarch(
  count: number,
  deg: number,
  ms: number,
  noise: number,
  seed: number
) {
  const every = 1200;
  const lead = 1500;
  const stand = sideBody({
    ankle: { x: 0.28, y: 0.85 },
    facing: 1,
    shin: 0,
    thigh: 0,
    torso: 3,
    upperArm: 170,
    forearm: 170,
  });
  const leg = (lift: number) => {
    const hip = stand.LEFT_HIP!;
    const a = (lift * deg * Math.PI) / 180;
    const knee = {
      x: hip.x + Math.sin(a) * SEGMENTS.thigh,
      y: hip.y + Math.cos(a) * SEGMENTS.thigh,
    };
    const ankle = { x: knee.x, y: knee.y + SEGMENTS.shin };
    return {
      knee,
      ankle,
      heel: { x: ankle.x - 0.02, y: ankle.y },
      toe: { x: ankle.x + SEGMENTS.foot, y: ankle.y },
    };
  };
  return renderSequence(
    (t) => {
      const local = t - lead;
      const i = Math.floor(local / every);
      const x = local - i * every;
      const on = local >= 0 && i < count && x <= ms;
      const k = on ? (1 - Math.cos((2 * Math.PI * x) / ms)) / 2 : 0;
      const near = leg(i % 2 === 0 ? k : 0);
      const far = leg(i % 2 ? k : 0);
      return {
        ...stand,
        LEFT_KNEE: near.knee,
        LEFT_ANKLE: near.ankle,
        LEFT_HEEL: near.heel,
        LEFT_FOOT_INDEX: near.toe,
        RIGHT_HIP: { x: stand.LEFT_HIP!.x + 0.008, y: stand.LEFT_HIP!.y },
        RIGHT_KNEE: far.knee,
        RIGHT_ANKLE: far.ankle,
        RIGHT_HEEL: far.heel,
        RIGHT_FOOT_INDEX: far.toe,
      };
    },
    lead + count * every + 1500,
    { mirrorFarSide: 0.5 },
    { fps: 30, noise, seed }
  );
}

function march(argv: readonly string[]): void {
  const n = Number(arg(argv, '--seeds') ?? 30);
  const def = DEFS.get('squat')!;
  console.log(
    '| Chuỗi (góc ngang) | σ | Lượt | Lượt có rep | Rep: nhỏ nhất … lớn nhất | Tín hiệu | Hông hạ ÷ chân lớn nhất |'
  );
  console.log('|---|---|---|---|---|---|---|');
  for (const [deg, ms] of [
    [30, 500],
    [45, 500],
    [60, 500],
    [60, 800],
    [80, 800],
  ] as const) {
    for (const sigma of [0, ...SIGMAS]) {
      const reps: number[] = [];
      const keys = new Set<string>();
      let top = 0;
      for (const seed of sigma ? seeds(n) : [1]) {
        const frames = sideMarch(10, deg, ms, sigma, seed);
        const traces: CycleTrace[] = [];
        const clip = { id: 'synthetic', frames } as unknown as Clip;
        const p = predictWithEngine(clip, def, {
          onCycle: (c) => traces.push(c),
        });
        reps.push(p.reps);
        for (const c of traces) {
          keys.add(c.key ?? '?');
          top = Math.max(top, c.hipDrop / c.legUnit);
        }
      }
      console.log(
        `| 10 lần nhấc đùi ${deg}°, ${ms} ms | ${sigma} | ${reps.length} | ${reps.filter((r) => r > 0).length} | ${Math.min(...reps)} … ${Math.max(...reps)} | ${[...keys].join(', ') || '(không chu kỳ)'} | ${f3(top)} |`
      );
    }
  }
}

function main(argv: string[]): void {
  const cmd = argv[0];
  if (cmd === 'dist') dist(argv);
  else if (cmd === 'loso') loso(argv);
  else if (cmd === 'loso-sum') losoSum(argv.slice(1));
  else if (cmd === 'lifts') lifts(argv);
  else if (cmd === 'march') march(argv);
  else console.log('usage: r19Study.ts dist|loso|loso-sum|lifts|march');
}

if (require.main === module) main(process.argv.slice(2));
