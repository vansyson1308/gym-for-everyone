/**
 * Choice of NOISE_K, the factor of the in-session noise floor (R09, QC-R08
 * "Bổ sung" mục 4): effective minAmplitude = max(content value, k × the
 * peak-to-peak jitter measured in the start posture, noise.ts).
 *
 * k is chosen on data with real movement and real detector noise: the dev
 * clips at their own frame rate, in every detector export (mediapipe
 * fixture, mp-full, mp-lite, mlkit). Never on the simulated cells of G2/G5
 * (those measure the choice) and never on holdout clips.
 *
 * Rule: among the candidates with no phantom rep on any negative clip, the
 * largest k whose result (rep clips of every exercise on its camera setup,
 * summed over the detectors: k is one constant for all of them) equals the
 * best one. Larger k is safer against noise; it is taken as long as it
 * costs no correct clip. Too large a k costs clips through timer mode: the
 * threshold passes the ROM limit, SIGNAL_TOO_NOISY ends rep counting
 * (evalLib `timerModeAt`). Leave-one-subject-out: the rule is applied
 * without each subject in turn and the choice is scored on that subject.
 * The core group (squat + push-up) is also reported on its own.
 *
 * Usage: yarn noisek:fixtures [--k 0,6,12,...]
 */
import * as path from 'node:path';
import type { ExerciseDef } from '@gfe/core';
import {
  evaluateAll,
  loadClips,
  loadDefs,
  readManifestViews,
  type Clip,
  type ClipResult,
} from './evalLib';
import { CORE_REP_EXERCISES } from './gates';
import { subjectOf } from './simulate';

const ROOT = path.resolve(__dirname, '../..');

/** Candidates, fixed before the sweep (0: content value only). */
export const K_GRID = [0, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16] as const;
/** Detector exports of the sweep (undefined: the Python mediapipe fixture). */
export const K_DETECTORS = [undefined, 'mp-full', 'mp-lite', 'mlkit'] as const;

/** One subject's result for one k, summed over the detectors. */
export type SubjectScore = {
  exact: number;
  runs: number;
  phantoms: number;
  coreExact: number;
  coreRuns: number;
};

const ZERO: SubjectScore = {
  exact: 0,
  runs: 0,
  phantoms: 0,
  coreExact: 0,
  coreRuns: 0,
};

/**
 * Per subject: rep clips on setup counted exactly (all exercises and the
 * core group) and phantom reps on negative clips on setup.
 */
export function subjectScores(
  results: readonly ClipResult[]
): Map<string, SubjectScore> {
  const out = new Map<string, SubjectScore>();
  for (const r of results) {
    if (r.synthetic || r.onSetup !== true || r.mode !== 'rep') continue;
    const s = subjectOf(r.clipId);
    const e = { ...(out.get(s) ?? ZERO) };
    if (r.kind === 'negative') {
      e.phantoms += r.predReps ?? 0;
    } else {
      const hit = r.predReps === r.labelReps ? 1 : 0;
      e.runs += 1;
      e.exact += hit;
      if ((CORE_REP_EXERCISES as readonly string[]).includes(r.exercise)) {
        e.coreRuns += 1;
        e.coreExact += hit;
      }
    }
    out.set(s, e);
  }
  return out;
}

export function addScores(
  a: Map<string, SubjectScore>,
  b: ReadonlyMap<string, SubjectScore>
): Map<string, SubjectScore> {
  for (const [s, v] of b) a.set(s, plus(a.get(s) ?? ZERO, v));
  return a;
}

function plus(a: SubjectScore, b: SubjectScore): SubjectScore {
  return {
    exact: a.exact + b.exact,
    runs: a.runs + b.runs,
    phantoms: a.phantoms + b.phantoms,
    coreExact: a.coreExact + b.coreExact,
    coreRuns: a.coreRuns + b.coreRuns,
  };
}

/** Sum of every subject but `except`. */
export function total(
  m: ReadonlyMap<string, SubjectScore>,
  except?: string
): SubjectScore {
  let t = ZERO;
  for (const [s, v] of m) if (s !== except) t = plus(t, v);
  return t;
}

/**
 * The rule: largest k with no phantom rep whose exact count equals the best
 * of those; null when every candidate has phantom reps.
 */
export function chooseK(
  perK: ReadonlyMap<number, ReadonlyMap<string, SubjectScore>>,
  except?: string
): number | null {
  let best = -1;
  let chosen: number | null = null;
  const ks = [...perK.keys()].sort((a, b) => b - a);
  for (const k of ks) {
    const t = total(perK.get(k)!, except);
    if (t.phantoms > 0) continue;
    if (t.exact > best) {
      best = t.exact;
      chosen = k;
    }
  }
  return chosen;
}

export type LosoRow = {
  subject: string;
  chosen: number | null;
  train: SubjectScore;
  held: SubjectScore;
  /** Held-out result with the k chosen on all subjects. */
  heldAtFinal: SubjectScore;
};

export function losoK(
  perK: ReadonlyMap<number, ReadonlyMap<string, SubjectScore>>
): { final: number | null; rows: LosoRow[] } {
  const final = chooseK(perK);
  const subjects = new Set<string>();
  for (const m of perK.values()) for (const s of m.keys()) subjects.add(s);
  const zero = ZERO;
  const rows = [...subjects].sort().map((subject) => {
    const chosen = chooseK(perK, subject);
    return {
      subject,
      chosen,
      train: chosen === null ? zero : total(perK.get(chosen)!, subject),
      held: chosen === null ? zero : (perK.get(chosen)!.get(subject) ?? zero),
      heldAtFinal:
        final === null ? zero : (perK.get(final)!.get(subject) ?? zero),
    };
  });
  return { final, rows };
}

/** Runs the sweep: per k, per subject, summed over the detectors. */
export function sweepK(
  ks: readonly number[],
  data: ReadonlyArray<{ detector: string; clips: readonly Clip[] }>,
  defs: ReadonlyMap<string, ExerciseDef>,
  views: ReadonlyMap<string, string>
): {
  perK: Map<number, Map<string, SubjectScore>>;
  perDetector: Map<string, Map<number, SubjectScore>>;
} {
  const perK = new Map<number, Map<string, SubjectScore>>();
  const perDetector = new Map<string, Map<number, SubjectScore>>();
  for (const k of ks) {
    const acc = new Map<string, SubjectScore>();
    for (const { detector, clips } of data) {
      const s = subjectScores(evaluateAll(clips, defs, views, { noiseK: k }));
      addScores(acc, s);
      const d = perDetector.get(detector) ?? new Map<number, SubjectScore>();
      d.set(k, total(s));
      perDetector.set(detector, d);
    }
    perK.set(k, acc);
  }
  return { perK, perDetector };
}

function main(argv: string[]): void {
  const i = argv.indexOf('--k');
  const ks = i >= 0 ? argv[i + 1]!.split(',').map(Number) : [...K_GRID];
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const data = K_DETECTORS.map((d) => ({
    detector: d ?? 'mediapipe',
    clips: loadClips(path.join(ROOT, 'fixtures'), d).filter(
      (c) => c.labels.split === 'dev'
    ),
  }));
  const { perK, perDetector } = sweepK(ks, data, defs, views);
  console.log(
    `Chọn NOISE_K trên clip dev tốc độ gốc · ${data.map((d) => `${d.detector} ${d.clips.length} clip`).join(' · ')}\n`
  );
  console.log(
    `| k | ${data.map((d) => `${d.detector}: clip rep đúng · lõi · rep ảo`).join(' | ')} | tổng clip rep đúng | tổng lõi | tổng rep ảo |`
  );
  console.log(`|---|${data.map(() => '---|').join('')}---|---|---|`);
  for (const k of ks) {
    const t = total(perK.get(k)!);
    const cells = data.map((d) => {
      const v = perDetector.get(d.detector)!.get(k)!;
      return `${v.exact}/${v.runs} · ${v.coreExact}/${v.coreRuns} · ${v.phantoms}`;
    });
    console.log(
      `| ${k} | ${cells.join(' | ')} | ${t.exact}/${t.runs} | ${t.coreExact}/${t.coreRuns} | ${t.phantoms} |`
    );
  }
  const { final, rows } = losoK(perK);
  console.log(
    `\nk chọn trên toàn bộ dev: **${final ?? '— (mọi k có rep ảo)'}**\n`
  );
  console.log(
    '| Người tập bỏ ra | k chọn trên phần còn lại | Clip rep đúng phần còn lại | Người bỏ ra (k đó): clip rep đúng · lõi · rep ảo | Người bỏ ra (k cuối): clip rep đúng · lõi |'
  );
  console.log('|---|---|---|---|---|');
  for (const r of rows) {
    console.log(
      `| ${r.subject} | ${r.chosen ?? '—'} | ${r.train.exact}/${r.train.runs} | ${r.held.exact}/${r.held.runs} · ${r.held.coreExact}/${r.held.coreRuns} · ${r.held.phantoms} | ${r.heldAtFinal.exact}/${r.heldAtFinal.runs} · ${r.heldAtFinal.coreExact}/${r.heldAtFinal.coreRuns} |`
    );
  }
  const held = rows.reduce((a, r) => plus(a, r.held), ZERO);
  console.log(
    `\nLOSO (tổng trên người bỏ ra, 4 bộ nhận dạng): clip rep đúng ${held.exact}/${held.runs} · lõi ${held.coreExact}/${held.coreRuns} · rep ảo ${held.phantoms} · k chọn: ${[...new Set(rows.map((r) => r.chosen))].join(', ')}`
  );
}

if (require.main === module) main(process.argv.slice(2));
