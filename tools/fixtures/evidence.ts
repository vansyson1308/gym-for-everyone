/**
 * Choice of the set-opening evidence parameters (R10, ADR-0010, QC-R09
 * "Quyết định PM" mục 3): leave-one-subject-out on the dev clips, at native
 * rate and with the design noise σ ∈ {0.003, 0.005} (white, seeds 1–10).
 * Never on G2/G5/G6 cells (G5 uses σ 0.002 / 0.004 at 15 and 10 fps) and
 * never on holdout clips.
 *
 * Candidates (fixed before the sweep): threshold, the four weights (equal,
 * or one term doubled), clarity before the noise is measured, and the
 * noise factor k of the minimum amplitude (keep 1 or drop to 0). The other
 * evidence constants come from the cycle diagnosis (cycles.ts).
 *
 * Rule, fixed before the sweep: among the candidates with no phantom rep on
 * any negative clip (every condition and seed, both detectors), the one
 * with the most core rep runs counted exactly (squat + push-up on setup),
 * then the most rep runs of every exercise on setup; ties go to the earlier
 * candidate, and candidates are listed safest first (higher threshold, then
 * k 1 before 0). Detectors: mp-full (the app's) and the Python mediapipe
 * reference, summed (one constant set for both). With no phantom-free
 * candidate, the fewest phantoms first.
 *
 * Usage:
 *   yarn tsx tools/fixtures/evidence.ts --detector mp-full --part 0/4 --out a.json
 *   yarn tsx tools/fixtures/evidence.ts --merge a.json b.json ...  (report)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import type { EvidenceParams, ExerciseDef } from '@gfe/core';
import {
  evaluateAll,
  loadClips,
  loadDefs,
  readManifestViews,
  type Clip,
  type ClipResult,
} from './evalLib';
import { CORE_REP_EXERCISES, transformFrames } from './gates';
import { DEFAULT_SEEDS, subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

export type Candidate = {
  id: string;
  noiseK: number;
  evidence: Partial<EvidenceParams>;
};

const THRESHOLDS = [2, 1.75, 1.5] as const;
const WEIGHTS: ReadonlyArray<[string, [number, number, number, number]]> = [
  ['1111', [1, 1, 1, 1]],
  ['2111', [2, 1, 1, 1]],
  ['1211', [1, 2, 1, 1]],
  ['1121', [1, 1, 2, 1]],
  ['1112', [1, 1, 1, 2]],
];
const CLARITY_UNKNOWN = [0.5, 1] as const;
const NOISE_KS = [1, 0] as const;

/** The grid, safest first. */
export function candidates(): Candidate[] {
  const out: Candidate[] = [];
  for (const threshold of THRESHOLDS)
    for (const noiseK of NOISE_KS)
      for (const [w, weights] of WEIGHTS)
        for (const clarityUnknown of CLARITY_UNKNOWN)
          out.push({
            id: `θ${threshold}-k${noiseK}-w${w}-u${clarityUnknown}`,
            noiseK,
            evidence: { threshold, weights, clarityUnknown },
          });
  return out;
}

/** Design conditions: σ 0 once, σ 0.003 and 0.005 with seeds 1–10. */
export const CONDITIONS: ReadonlyArray<{ sigma: number; seed: number }> = [
  { sigma: 0, seed: 0 },
  ...[0.003, 0.005].flatMap((sigma) =>
    DEFAULT_SEEDS.map((seed) => ({ sigma, seed }))
  ),
];

export const DETECTORS = ['mp-full', 'mediapipe'] as const;

export type Score = {
  coreExact: number;
  coreRuns: number;
  exact: number;
  runs: number;
  phantoms: number;
};

const ZERO: Score = {
  coreExact: 0,
  coreRuns: 0,
  exact: 0,
  runs: 0,
  phantoms: 0,
};

function add(a: Score, b: Score): Score {
  return {
    coreExact: a.coreExact + b.coreExact,
    coreRuns: a.coreRuns + b.coreRuns,
    exact: a.exact + b.exact,
    runs: a.runs + b.runs,
    phantoms: a.phantoms + b.phantoms,
  };
}

/**
 * Per subject: rep runs on setup counted exactly (core and all) and phantom
 * reps on every negative clip, on or off setup (as G1 counts them).
 */
export function scoreBySubject(
  results: readonly ClipResult[]
): Record<string, Score> {
  const out: Record<string, Score> = {};
  for (const r of results) {
    if (r.synthetic || r.mode !== 'rep') continue;
    const s = subjectOf(r.clipId);
    const e = { ...(out[s] ?? ZERO) };
    if (r.kind === 'negative') {
      e.phantoms += r.predReps;
    } else if (r.onSetup === true) {
      const hit = r.predReps === r.labelReps ? 1 : 0;
      e.runs++;
      e.exact += hit;
      if ((CORE_REP_EXERCISES as readonly string[]).includes(r.exercise)) {
        e.coreRuns++;
        e.coreExact += hit;
      }
    }
    out[s] = e;
  }
  return out;
}

export function sumScores(
  m: Readonly<Record<string, Score>>,
  except?: string
): Score {
  let t = ZERO;
  for (const [s, v] of Object.entries(m)) if (s !== except) t = add(t, v);
  return t;
}

/** Better = fewer phantoms, then more core exact, then more exact. */
function better(a: Score, b: Score): boolean {
  if (a.phantoms !== b.phantoms) return a.phantoms < b.phantoms;
  if (a.coreExact !== b.coreExact) return a.coreExact > b.coreExact;
  return a.exact > b.exact;
}

/** The rule (see the header); `perCand` in candidate order. */
export function choose(
  perCand: ReadonlyArray<[string, Readonly<Record<string, Score>>]>,
  except?: string
): string {
  let best: string | null = null;
  let bestScore: Score | null = null;
  for (const [id, m] of perCand) {
    const t = sumScores(m, except);
    if (bestScore === null || better(t, bestScore)) {
      best = id;
      bestScore = t;
    }
  }
  if (best === null) throw new Error('no candidate');
  return best;
}

export type LosoRow = {
  subject: string;
  chosen: string;
  train: Score;
  held: Score;
};

export function loso(
  perCand: ReadonlyArray<[string, Readonly<Record<string, Score>>]>
): { final: string; rows: LosoRow[] } {
  const subjects = new Set<string>();
  for (const [, m] of perCand) for (const s of Object.keys(m)) subjects.add(s);
  const get = (id: string) => perCand.find(([c]) => c === id)![1];
  const rows = [...subjects].sort().map((subject) => {
    const chosen = choose(perCand, subject);
    return {
      subject,
      chosen,
      train: sumScores(get(chosen), subject),
      held: get(chosen)[subject] ?? ZERO,
    };
  });
  return { final: choose(perCand), rows };
}

function loadDev(detector: string): Clip[] {
  return loadClips(
    path.join(ROOT, 'fixtures'),
    detector === 'mediapipe' ? undefined : detector
  ).filter(
    (c) =>
      !c.synthetic &&
      c.labels.split === 'dev' &&
      c.labels.evaluate.some((e) => e.exercise !== 'plank')
  );
}

/** Scores of the given candidates, summed over conditions and detectors. */
export function sweep(
  cands: readonly Candidate[],
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>,
  log: (s: string) => void = () => {},
  detectors: readonly string[] = DETECTORS
): Array<[string, Record<string, Score>]> {
  const acc = new Map<string, Record<string, Score>>(
    cands.map((c) => [c.id, {}])
  );
  // Rep evaluations only: the counter does not touch holds.
  const repDefs = new Map([...defs].filter(([, d]) => d.mode === 'rep'));
  for (const detector of detectors) {
    const clips = loadDev(detector).map((c) => ({
      ...c,
      labels: {
        ...c.labels,
        evaluate: c.labels.evaluate.filter((e) => repDefs.has(e.exercise)),
      },
    }));
    for (const cond of CONDITIONS) {
      const moved =
        cond.sigma > 0
          ? clips.map((c) => ({
              ...c,
              frames: transformFrames(
                c.frames,
                { noise: { sigma: cond.sigma } },
                cond.seed
              ),
            }))
          : clips;
      for (const cand of cands) {
        const res = evaluateAll(moved, repDefs, views, {
          noiseK: cand.noiseK,
          evidence: cand.evidence,
        });
        const m = acc.get(cand.id)!;
        for (const [s, v] of Object.entries(scoreBySubject(res))) {
          m[s] = add(m[s] ?? ZERO, v);
        }
      }
      log(`${detector} σ ${cond.sigma} seed ${cond.seed}`);
    }
  }
  return cands.map((c) => [c.id, acc.get(c.id)!]);
}

function pct(s: Score): string {
  return `${s.coreExact}/${s.coreRuns} lõi, ${s.exact}/${s.runs} tất cả, ${s.phantoms} rep ảo`;
}

export function reportMarkdown(
  perCand: ReadonlyArray<[string, Readonly<Record<string, Score>>]>
): string {
  const { final, rows } = loso(perCand);
  const lines: string[] = [];
  lines.push(
    `Tổng trên ${DETECTORS.join(' + ')}, ${CONDITIONS.length} lượt mỗi bộ nhận dạng (σ 0; σ 0,003 và 0,005 × 10 seed), tốc độ gốc.\n`
  );
  lines.push('| bỏ ra | chọn trên phần còn lại | phần còn lại | người bỏ ra |');
  lines.push('|---|---|---|---|');
  for (const r of rows) {
    lines.push(
      `| ${r.subject} | ${r.chosen} | ${pct(r.train)} | ${pct(r.held)} |`
    );
  }
  const chosenCount = new Map<string, number>();
  for (const r of rows)
    chosenCount.set(r.chosen, (chosenCount.get(r.chosen) ?? 0) + 1);
  lines.push(
    `\nChọn trên mọi người tập: **${final}** (${pct(sumScores(perCand.find(([c]) => c === final)![1]))}). LOSO chọn: ${[...chosenCount].map(([c, n]) => `${c} × ${n}`).join(', ')}.`
  );
  const held = rows.reduce((t, r) => add(t, r.held), ZERO);
  lines.push(`Tổng người bỏ ra (LOSO): ${pct(held)}.`);
  lines.push('\n| ứng viên | tổng |');
  lines.push('|---|---|');
  for (const [id, m] of perCand) lines.push(`| ${id} | ${pct(sumScores(m))} |`);
  return lines.join('\n');
}

function main(argv: string[]): void {
  const mi = argv.indexOf('--merge');
  if (mi >= 0) {
    // Parts: {detector, results}; every candidate needs every detector once.
    const acc = new Map<string, Record<string, Score>>();
    const seen = new Map<string, string[]>();
    for (const f of argv.slice(mi + 1)) {
      const part = JSON.parse(readFileSync(f, 'utf8')) as {
        detector: string;
        results: Array<[string, Record<string, Score>]>;
      };
      for (const [id, m] of part.results) {
        const into = acc.get(id) ?? {};
        for (const [s, v] of Object.entries(m))
          into[s] = add(into[s] ?? ZERO, v);
        acc.set(id, into);
        seen.set(id, [...(seen.get(id) ?? []), part.detector]);
      }
    }
    const order = candidates().map((c) => c.id);
    for (const id of order) {
      const d = (seen.get(id) ?? []).sort().join(',');
      if (d !== [...DETECTORS].sort().join(',')) {
        throw new Error(`${id}: detectors ${d || 'none'}`);
      }
    }
    console.log(reportMarkdown(order.map((id) => [id, acc.get(id)!])));
    return;
  }
  const pi = argv.indexOf('--part');
  const [k, n] = pi >= 0 ? argv[pi + 1]!.split('/').map(Number) : [0, 1];
  const oi = argv.indexOf('--out');
  const di = argv.indexOf('--detector');
  const detector = di >= 0 ? argv[di + 1]! : null;
  if (
    detector !== null &&
    !(DETECTORS as readonly string[]).includes(detector)
  ) {
    throw new Error(`--detector: one of ${DETECTORS.join(', ')}`);
  }
  const all = candidates();
  const mine = all.filter((_, i) => i % n! === k);
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  if (oi < 0 || detector === null) throw new Error('--detector and --out');
  const res = sweep(
    mine,
    defs,
    views,
    (s) => console.error(`[${k}/${n}] ${s}`),
    [detector]
  );
  writeFileSync(argv[oi + 1]!, JSON.stringify({ detector, results: res }));
}

if (require.main === module) main(process.argv.slice(2));
