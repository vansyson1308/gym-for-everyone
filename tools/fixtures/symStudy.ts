/**
 * R14 part B (docs/adr/0018-symmetric-count-signal.md): choice of the
 * symmetric pooling of the count signal, by the rule written in the ADR
 * before measuring.
 *
 * For the current content ("0: best", R13) and each pooling method (1
 * weighted, 2 steep, 3 pick), on dev:
 * - lost reps by category on the degraded replays (lostReps.ts), per person;
 * - the dev gates (G1, G2 + f_min, G3, G5 against the R13 cells, G6, G7);
 * then leave-one-person-out on the swap lost reps of `dark` + `blur`, among
 * the methods that pass every gate. Also `D_swap`, the median swap episode.
 *
 *   yarn tsx tools/fixtures/symStudy.ts <replay-fixtures dir> [--quick]
 *   yarn tsx tools/fixtures/symStudy.ts g5-baseline <out.json>
 *
 * `--quick` skips the gates (lost reps only). `g5-baseline` writes the G5
 * cells of the committed content and fixtures (run once on the R13 state).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { ExerciseDef, PoolMethod, PoseFrame } from '@gfe/core';
import {
  findDegraded,
  isSwap,
  MATCH_TOL_MS,
  seesPerson,
  degradeResult,
} from './degrade';
import {
  applyWindow,
  loadClips,
  loadDefs,
  readJsonMaybeGz,
  readManifestViews,
  type Clip,
} from './evalLib';
import { G6_GATE_LEVEL, g6Detector, g6Level } from './g6';
import { gateReport, type G5Cell } from './gatesReport';
import { runCondition, scoreRun } from './gates';
import { diagnose, type Category } from './lostReps';
import {
  measureNoise,
  MIN_AMPLITUDE_EXCEPTIONS,
  MIN_NOISE_FRAMES,
  NOISE_FACTOR,
  recommendedMinAmplitude,
} from './noise';
import { subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');
const DETECTOR = 'mp-full';
/**
 * G6 of the R14 prompt (section 6): at least 45 of 48 core clips in the real
 * frame-skip replay at the gate level, 0 phantom. The CI gate (`g6.ts`) only
 * asks G1 - 2, so the stricter number is checked here.
 */
export const R14_G6_MIN_CORE = 45;
const G5_BASELINE = path.join(__dirname, 'g5-r13.json');

/** ADR-0018 scope: count-signal measures of symmetric two-sided exercises. */
export const SYM_SCOPE: Readonly<
  Record<string, { limb: readonly string[]; trunk: readonly string[] }>
> = {
  squat: { limb: ['knee'], trunk: [] },
  pushup: { limb: ['shoulderLift'], trunk: [] },
  situp: { limb: ['headHip', 'hip'], trunk: ['torsoRise'] },
};

export const METHODS: readonly PoolMethod[] = ['weighted', 'steep', 'pick'];
/** Candidate label: 0 = the committed content (R13: `best`). */
export type Candidate = 'best' | PoolMethod;
export const CANDIDATES: readonly Candidate[] = ['best', ...METHODS];
export const NUMBER: Record<Candidate, number> = {
  best: 0,
  weighted: 1,
  steep: 2,
  pick: 3,
};

const TRUNK: Readonly<Record<string, string>> = {
  hip: 'mid_hip',
  shoulder: 'mid_shoulder',
};

/**
 * The definitions with the ADR-0018 signal: limb measures `side: sym` with
 * `pool: method`; trunk measures on midpoints. `best`: unchanged copies
 * with every `sym` measure of the scope back to the R13 `best` side.
 */
export function withPool(
  defs: ReadonlyMap<string, ExerciseDef>,
  c: Candidate
): Map<string, ExerciseDef> {
  const out = new Map<string, ExerciseDef>();
  for (const [id, def] of defs) {
    const scope = SYM_SCOPE[id];
    if (!scope) {
      out.set(id, def);
      continue;
    }
    const copy = JSON.parse(JSON.stringify(def)) as ExerciseDef;
    for (const a of copy.angles) {
      const m = a as {
        side?: string;
        pool?: PoolMethod;
        points: string[];
        id: string;
      };
      if (scope.limb.includes(a.id)) {
        delete m.side;
        delete m.pool;
        if (c !== 'best') {
          m.side = 'sym';
          m.pool = c;
        }
      }
      if (scope.trunk.includes(a.id)) {
        delete m.side;
        delete m.pool;
        const mids = m.points.map((p) => TRUNK[p] ?? p);
        const back = m.points.map(
          (p) => Object.entries(TRUNK).find(([, v]) => v === p)?.[0] ?? p
        );
        m.points = c === 'best' ? back : mids;
      }
    }
    out.set(id, copy);
  }
  return out;
}

/**
 * The standing noise rule (R06, R07, R09: minAmplitude = 3 x the mp-full
 * noise floor on dev rest frames, tools/fixtures/noise.ts) applied to a
 * candidate: pooling changes a signal, so its floor too. Repeated until the
 * values no longer move (at most 3 passes). Returns the changes made.
 */
export function withNoiseRule(defs: ReadonlyMap<string, ExerciseDef>): {
  defs: Map<string, ExerciseDef>;
  changes: string[];
} {
  const out = new Map(defs);
  const changes = new Map<string, string>();
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const r of measureNoise(NOISE_FACTOR, DETECTOR, out)) {
      const key = `${r.exercise}/${r.view}/${r.measure}`;
      if (r.frames < MIN_NOISE_FRAMES || MIN_AMPLITUDE_EXCEPTIONS[key])
        continue;
      const want = recommendedMinAmplitude(r);
      const def = out.get(r.exercise)!;
      const view = r.view as 'side';
      const sig = def.counter!.signals[view]!.find(
        (x) => x.measure === r.measure
      )!;
      if (sig.minAmplitude === want) continue;
      const copy = JSON.parse(JSON.stringify(def)) as ExerciseDef;
      copy.counter!.signals[view]!.find(
        (x) => x.measure === r.measure
      )!.minAmplitude = want;
      out.set(r.exercise, copy);
      const first = changes.get(key)?.split(' → ')[0] ?? sig.minAmplitude;
      changes.set(key, `${first} → ${want}`);
      moved = true;
    }
    if (!moved) break;
  }
  return {
    defs: out,
    changes: [...changes].map(([k, v]) => `${k} ${v}`),
  };
}

/** Person of a clip (Mendeley sNNN, MM-Fit wNN, one per other source). */
export const personOf = (clipId: string): string => subjectOf(clipId);

type LostByPerson = Map<string, Record<Category, number>>;

/** Lost reps by category and person, for some profiles. */
export function lostByPerson(
  rows: ReturnType<typeof diagnose>['rows'],
  profiles: readonly string[]
): LostByPerson {
  const out: LostByPerson = new Map();
  for (const r of rows) {
    if (!profiles.includes(r.profile)) continue;
    const p = personOf(r.clipId);
    const e =
      out.get(p) ??
      ({
        person: 0,
        swap: 0,
        noisy: 0,
        posture: 0,
        amplitude: 0,
        other: 0,
      } as Record<Category, number>);
    for (const l of r.lost) e[l.category]++;
    out.set(p, e);
  }
  return out;
}

/**
 * Leave-one-person-out (ADR-0018): for each person, among `eligible`
 * candidates, the one with the fewest swap lost reps on the other persons
 * (ties → the smaller number); its swap lost reps on the held-out person.
 * The final choice: picked in most folds, ties → the smaller number.
 */
export function leaveOnePersonOut(
  eligible: readonly Candidate[],
  swaps: ReadonlyMap<Candidate, ReadonlyMap<string, number>>
): {
  folds: Array<{ person: string; chosen: Candidate | null; held: number }>;
  final: Candidate | null;
} {
  const persons = new Set<string>();
  for (const m of swaps.values()) for (const p of m.keys()) persons.add(p);
  const order = [...eligible].sort((a, b) => NUMBER[a] - NUMBER[b]);
  const folds = [...persons].sort().map((person) => {
    let chosen: Candidate | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const c of order) {
      let n = 0;
      for (const [p, v] of swaps.get(c) ?? []) if (p !== person) n += v;
      if (n < best) {
        best = n;
        chosen = c;
      }
    }
    const held = chosen ? (swaps.get(chosen)?.get(person) ?? 0) : 0;
    return { person, chosen, held };
  });
  const votes = new Map<Candidate, number>();
  for (const f of folds)
    if (f.chosen) votes.set(f.chosen, (votes.get(f.chosen) ?? 0) + 1);
  let final: Candidate | null = null;
  for (const c of order) {
    if (!votes.has(c)) continue;
    if (final === null || votes.get(c)! > votes.get(final)!) final = c;
  }
  return { folds, final };
}

/** G5 cells worse than the baseline (lower core p10 or more phantom reps). */
export function g5Worse(
  cells: readonly G5Cell[],
  baseline: readonly G5Cell[]
): string[] {
  const key = (c: G5Cell) => `${c.noise} · ${c.level} · ${c.cell}`;
  const base = new Map(baseline.map((c) => [key(c), c]));
  const out: string[] = [];
  for (const c of cells) {
    const b = base.get(key(c));
    if (!b) {
      out.push(`${key(c)}: không có ô R13`);
      continue;
    }
    if (c.coreP10 < b.coreP10 || c.phantomMax > b.phantomMax)
      out.push(
        `${key(c)}: p10 ${b.coreP10} → ${c.coreP10}, rep ảo ${b.phantomMax} → ${c.phantomMax}`
      );
  }
  return out;
}

/**
 * Swap episodes (ADR-0018 D_swap): maximal runs of consecutive degraded
 * frames, matched to a clean frame within MATCH_TOL_MS, where isSwap holds.
 * Duration = last − first frame time + the clip's median frame interval.
 */
export function swapEpisodes(
  deg: readonly PoseFrame[],
  clean: readonly PoseFrame[]
): number[] {
  const sorted = [...clean].sort((a, b) => a.t - b.t);
  const dts: number[] = [];
  for (let i = 1; i < deg.length; i++) dts.push(deg[i]!.t - deg[i - 1]!.t);
  dts.sort((a, b) => a - b);
  const step = dts.length ? dts[Math.floor((dts.length - 1) / 2)]! : 0;
  const nearest = (t: number) => {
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
  const out: number[] = [];
  let start: number | null = null;
  let last = 0;
  for (const d of deg) {
    const c = nearest(d.t);
    const swap = !!c && seesPerson(d) && seesPerson(c) && isSwap(d, c);
    if (swap) {
      if (start === null) start = d.t;
      last = d.t;
    } else if (start !== null) {
      out.push(last - start + step);
      start = null;
    }
  }
  if (start !== null) out.push(last - start + step);
  return out;
}

/** D_swap: median episode over `profiles`, rounded up to 100 ms. */
export function dSwap(
  dir: string,
  profiles: readonly string[],
  committed: readonly Clip[]
): { ms: number; episodes: number; p50: number; p90: number } {
  const found = findDegraded(dir);
  const byId = new Map(committed.map((c) => [c.id, c]));
  const all: number[] = [];
  for (const profile of profiles) {
    for (const [id, file] of found.get(profile) ?? []) {
      const c = byId.get(id);
      if (!c) continue;
      const deg = applyWindow(
        (readJsonMaybeGz(file) as { frames: PoseFrame[] }).frames,
        c.labels.window
      );
      all.push(...swapEpisodes(deg, c.frames));
    }
  }
  all.sort((a, b) => a - b);
  const q = (p: number) =>
    all.length
      ? all[Math.min(all.length - 1, Math.ceil(p * all.length) - 1)]!
      : 0;
  return {
    ms: Math.ceil(q(0.5) / 100) * 100,
    episodes: all.length,
    p50: q(0.5),
    p90: q(0.9),
  };
}

type Gates = {
  g1: boolean;
  g2: boolean;
  fMin: string | null;
  g3: boolean;
  g5Worse: string[];
  g6: boolean;
  /** Core clips right in the G6 replay at the gate level. */
  g6Core: number | null;
  g7: boolean;
  g1Line: string;
};

function gates(
  dir: string,
  defs: ReadonlyMap<string, ExerciseDef>,
  clips: readonly Clip[],
  views: ReadonlyMap<string, string>,
  baseline: readonly G5Cell[]
): Gates {
  const fixtures = path.join(ROOT, 'fixtures');
  const dev = (c: Clip) => c.labels.split === 'dev';
  const r = gateReport(DETECTOR, clips, defs, views);
  const g1 = scoreRun(runCondition(clips, defs, views, {}, 0));
  const g6 = g6Level(
    G6_GATE_LEVEL,
    loadClips(fixtures, g6Detector(G6_GATE_LEVEL)).filter(dev),
    clips,
    defs,
    views,
    g1
  );
  const g7 = degradeResult(dir, defs, clips);
  const g1Line =
    r.markdown.split('\n').find((l) => l.startsWith('**G1**')) ?? '';
  return {
    g1: r.g1Pass,
    g2: r.g2Pass && r.fMin !== null && Number(r.fMin) <= 7.5,
    fMin: r.fMin,
    g3: r.g3Pass,
    g5Worse: g5Worse(r.g5Cells, baseline),
    g6: g6.verdict.pass && (g6.device?.coreExact ?? 0) >= R14_G6_MIN_CORE,
    g6Core: g6.device?.coreExact ?? null,
    g7: g7.g7.pass,
    g1Line,
  };
}

const ok = (b: boolean) => (b ? '✓' : '✗');

function study(dir: string, quick: boolean): string {
  const base = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = loadClips(path.join(ROOT, 'fixtures'), DETECTOR).filter(
    (c) => c.labels.split === 'dev'
  );
  const baseline = quick
    ? []
    : (JSON.parse(readFileSync(G5_BASELINE, 'utf8')) as G5Cell[]);
  const profiles = ['dark', 'blur', 'lowres'];
  const out: string[] = [
    '### Phần B — ba cách gộp tín hiệu đếm (ADR-0018, dev)',
    '',
    `Landmark: \`${DETECTOR}\` đã commit (sạch) và bản phát lại xuống cấp trong \`${path.basename(dir)}\`. Rep mất theo loại (\`lostReps.ts\`). 0 = nội dung R13 (\`best\`).`,
    '',
    '| Cách | Profile | Rep mất | Mất người | Đổi trái/phải | Nhiễu → đếm giờ | Tư thế | Biên độ hụt | Khác |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  const swaps = new Map<Candidate, Map<string, number>>();
  const gateRows: string[] = [];
  const eligible: Candidate[] = [];
  const noiseNotes: string[] = [];
  for (const c of CANDIDATES) {
    const { defs, changes } = withNoiseRule(withPool(base, c));
    noiseNotes.push(
      `${NUMBER[c]} ${c}: ${changes.length ? changes.join(', ') : 'không đổi'}`
    );
    const { rows } = diagnose(dir, profiles, defs, clips);
    for (const p of profiles) {
      const byP = lostByPerson(rows, [p]);
      const sum = (k: Category) =>
        [...byP.values()].reduce((a, v) => a + v[k], 0);
      const total = (
        ['person', 'swap', 'noisy', 'posture', 'amplitude', 'other'] as const
      ).reduce((a, k) => a + sum(k), 0);
      out.push(
        `| ${NUMBER[c]} ${c} | ${p} | ${total} | ${sum('person')} | ${sum('swap')} | ${sum('noisy')} | ${sum('posture')} | ${sum('amplitude')} | ${sum('other')} |`
      );
    }
    const db = lostByPerson(rows, ['dark', 'blur']);
    swaps.set(c, new Map([...db].map(([p, v]) => [p, v.swap])));
    if (!quick) {
      const g = gates(dir, defs, clips, views, baseline);
      const pass =
        g.g1 && g.g2 && g.g3 && g.g5Worse.length === 0 && g.g6 && g.g7;
      if (pass && c !== 'best') eligible.push(c);
      gateRows.push(
        `| ${NUMBER[c]} ${c} | ${ok(g.g1)} | ${ok(g.g2)} (f_min ${g.fMin ?? '—'}) | ${ok(g.g3)} | ${g.g5Worse.length ? `✗ ${g.g5Worse.join('; ')}` : '✓'} | ${ok(g.g6)} (${g.g6Core ?? '—'}/48) | ${ok(g.g7)} | ${ok(pass)} |`,
        `|  | ${g.g1Line.replace(/\|/g, '/')} | | | | | | |`
      );
    } else if (c !== 'best') eligible.push(c);
  }
  out.push(
    '',
    `minAmplitude theo luật nhiễu (3 × nền nhiễu mp-full, R06) cho từng cách: ${noiseNotes.join(' · ')}.`
  );
  if (gateRows.length) {
    out.push(
      '',
      'Cổng §6 đo được trên dev (G5: so từng ô với R13, `g5-r13.json`):',
      '',
      '| Cách | G1 | G2 | G3 | G5 | G6 | G7 | Đạt mọi cổng |',
      '|---|---|---|---|---|---|---|---|',
      ...gateRows
    );
  }
  const loo = leaveOnePersonOut(eligible, swaps);
  out.push(
    '',
    `Bỏ một người (rep mất do đổi bên, \`dark\` + \`blur\`; ứng viên đạt mọi cổng: ${eligible.map((c) => `${NUMBER[c]} ${c}`).join(', ') || 'không có'}):`,
    '',
    `| Người bỏ ra | ${CANDIDATES.map((c) => `${NUMBER[c]} ${c}`).join(' | ')} | Chọn (trên người còn lại) | Rep mất trên người bỏ ra |`,
    `|---|${CANDIDATES.map(() => '---').join('|')}|---|---|`,
    ...loo.folds.map(
      (f) =>
        `| ${f.person} | ${CANDIDATES.map((c) => swaps.get(c)?.get(f.person) ?? 0).join(' | ')} | ${f.chosen ? `${NUMBER[f.chosen]} ${f.chosen}` : '—'} | ${f.held} |`
    ),
    '',
    `Tổng trên toàn dev: ${CANDIDATES.map((c) => `${NUMBER[c]} ${c} ${[...(swaps.get(c)?.values() ?? [])].reduce((a, b) => a + b, 0)}`).join(' · ')}. Tổng bỏ-một-người: ${loo.folds.reduce((a, f) => a + f.held, 0)}.`,
    '',
    `**Cách được chọn: ${loo.final ? `${NUMBER[loo.final]} ${loo.final}` : 'không có (luật dừng: giữ code cũ)'}**`
  );
  const d = dSwap(dir, ['dark', 'blur'], clips);
  out.push(
    '',
    `D_swap (trung vị độ dài đợt đổi bên, \`dark\` + \`blur\`, ${d.episodes} đợt): trung vị ${d.p50.toFixed(0)} ms, p90 ${d.p90.toFixed(0)} ms → **${d.ms} ms**.`,
    ''
  );
  return out.join('\n');
}

if (require.main === module) {
  const [a, b] = process.argv.slice(2);
  if (a === 'g5-baseline' && b) {
    const defs = loadDefs(path.join(ROOT, 'content/exercises'));
    const clips = loadClips(path.join(ROOT, 'fixtures'), DETECTOR).filter(
      (c) => c.labels.split === 'dev'
    );
    const views = readManifestViews(
      path.join(ROOT, 'tools/fixtures/manifest.yaml')
    );
    const r = gateReport(DETECTOR, clips, defs, views);
    writeFileSync(b, JSON.stringify(r.g5Cells, null, 2) + '\n');
    console.log(`${r.g5Cells.length} G5 cells`);
  } else if (a) {
    console.log(study(a, process.argv.includes('--quick')));
  } else {
    console.error(
      'usage: symStudy.ts <replay-fixtures dir> [--quick] | g5-baseline <out.json>'
    );
    process.exit(2);
  }
}
