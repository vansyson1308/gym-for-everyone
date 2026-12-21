/**
 * `yarn workspace @gfe/web-demo scan-count-ux` (R15-web, ADR-0020): what a
 * person sees and hears of the count on the dev clips, measured for the MVP
 * checklist rows A3–A6 (docs/MVP_CHECKLIST.md).
 *
 * Engine + session exactly as the preview mode runs them
 * (`previewLib.simulate`), on the committed `mp-full` landmarks:
 *
 * - positives: every dev clip of squat and push-up with labelled reps,
 *   filmed in the exercise's own view (`camera.view` or `altViews`):
 *   A3 steps of the shown number above +1, A4 a count line at the frame of
 *   the 1st and of the 2nd increase, A5 decreases of the shown number;
 * - negatives: every dev negative clip as filmed, run as squat and as
 *   push-up: A6 the highest number ever shown, how long until it was taken
 *   back, and the summary count (must be 0);
 * - both (R18, ADR-0028): correction lines, and withdrawals of a spoken
 *   number without one on the same frame.
 *
 * Holdout clips are never opened (`previewLib.isDevClip`). Prints markdown.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { HELD_PATIENCE_MS, type SessionState } from '@gfe/session';
import { readManifest } from '../../../tools/device/replayLib';
import {
  devClips,
  devNegativeClips,
  loadDef,
  readLandmarks,
  ROOT,
  simulate,
  windowed,
} from './previewLib';

/** Rep exercises of the MVP core (plank is a hold: no count). */
export const CORE_REP_EXERCISES = ['squat', 'pushup'] as const;

export type Increase = {
  /** ms from the first frame. */
  t: number;
  to: number;
  step: number;
  /** A count line with this number was produced on this very frame. */
  said: boolean;
};

export type CountTrace = {
  increases: Increase[];
  decreases: Array<{ t: number; from: number; to: number }>;
  maxShown: number;
  /** Times an unconfirmed number was on the screen, with how each ended. */
  flashes: Flash[];
  /**
   * Longest time an unconfirmed number stayed without the shown number
   * going up, ms (what a fixed time limit with no motion evidence would
   * have to allow).
   */
  maxHeldWaitMs: number;
  /** Correction lines spoken (ADR-0028). */
  corrections: number;
  /** A spoken number taken back with no correction on that frame. */
  uncorrected: number;
};

export type Flash = {
  /** First frame with a number above the confirmed count, ms. */
  firstT: number;
  /** Last increase inside the flash, ms. */
  lastRiseT: number;
  max: number;
  /** Frame the number was taken back, ms; null: still shown at clip end. */
  backT: number | null;
  /** Clip end, ms (for a number still shown at the end). */
  endT: number;
};

/** The shown number over a run: increases, decreases, flashes. */
export function traceCount(states: readonly SessionState[]): CountTrace {
  const t0 = states[0]?.t ?? 0;
  const endT = (states[states.length - 1]?.t ?? 0) - t0;
  const increases: Increase[] = [];
  const decreases: CountTrace['decreases'] = [];
  const flashes: Flash[] = [];
  let prev = 0;
  let prevLines = 0;
  let maxShown = 0;
  let maxHeldWaitMs = 0;
  let lastRiseT = 0;
  let open: Flash | null = null;
  let corrections = 0;
  let uncorrected = 0;
  let spoken = 0;
  for (const s of states) {
    const fresh = s.transcript.slice(prevLines);
    const recounts = fresh.filter((l) => l.id.startsWith('session.recount.'));
    corrections += recounts.length;
    const d = s.reps.shown;
    const t = s.t - t0;
    if (d > prev) {
      const said = fresh.some((l) => l.rep === d && l.t === s.t);
      if (said) spoken = d;
      increases.push({ t, to: d, step: d - prev, said });
      lastRiseT = t;
    } else if (d < prev) {
      decreases.push({ t, from: prev, to: d });
      if (spoken > d && recounts.length === 0) uncorrected++;
      spoken = Math.min(spoken, d);
    }
    // A flash: an unconfirmed number on the screen (held > 0).
    if (s.reps.held > 0) {
      maxHeldWaitMs = Math.max(maxHeldWaitMs, t - lastRiseT);
      if (!open) {
        open = { firstT: t, lastRiseT: t, max: d, backT: null, endT };
        flashes.push(open);
      } else if (d > prev) {
        open.lastRiseT = t;
        open.max = Math.max(open.max, d);
      }
    } else if (open) {
      // Ended by a withdrawal (the number went down) or by confirmation.
      if (d < prev) open.backT = t;
      else flashes.pop();
      open = null;
    }
    maxShown = Math.max(maxShown, d);
    prev = d;
    prevLines = s.transcript.length;
  }
  return {
    increases,
    decreases,
    maxShown,
    flashes,
    maxHeldWaitMs,
    corrections,
    uncorrected,
  };
}

export type PositiveRow = {
  id: string;
  exercise: string;
  kind: string;
  view: string;
  labelReps: number;
  finalCount: number;
  /** A3: steps of the shown number above +1. */
  bigSteps: number;
  /** A4: a count line at the frame of the 1st and of the 2nd increase. */
  line1: boolean;
  line2: boolean;
  /** Increases with a count line / all increases. */
  saidIncreases: number;
  increases: number;
  /** A5: times the shown number went down. */
  decreases: number;
  /** ms from the first frame to the first shown number. */
  firstShownMs: number | null;
  /** Longest wait of an unconfirmed number for the next increase, ms. */
  maxHeldWaitMs: number;
  /** ADR-0028: correction lines (must be 0 on a positive). */
  corrections: number;
};

export type NegativeRow = {
  id: string;
  exercise: string;
  /** A6: highest number ever on the screen. */
  maxShown: number;
  flashes: Flash[];
  /** Count lines spoken (numbers the coach said). */
  countLines: number;
  /** ADR-0028: correction lines, and spoken numbers taken back without. */
  corrections: number;
  uncorrected: number;
  /** The set summary's count: must be 0. */
  summaryCount: number;
};

type Ev = { exercise: string; kind?: string; reps?: number };

export function scanPositives(): PositiveRow[] {
  const manifest = readManifest(
    readFileSync(path.join(ROOT, 'tools/fixtures/manifest.yaml'), 'utf8')
  );
  const rows: PositiveRow[] = [];
  for (const clip of devClips()) {
    if (!(CORE_REP_EXERCISES as readonly string[]).includes(clip.exercise))
      continue;
    const def = loadDef(clip.exercise);
    const labels = JSON.parse(readFileSync(clip.labelsFile, 'utf8')) as {
      evaluate?: Ev[];
    };
    const ev = labels.evaluate?.find((e) => e.exercise === clip.exercise);
    // A labelled positive: a human counted reps in it (clean or with faults).
    if (!ev || ev.kind === 'negative' || !ev.reps) continue;
    const view = manifest.get(clip.id)?.view ?? null;
    const views = [def.camera.view, ...(def.camera.altViews ?? [])];
    if (view === null || !(views as string[]).includes(view)) continue;
    const frames = windowed(
      readLandmarks(clip.landmarksFile).frames,
      clip.window
    );
    const { states, final } = simulate(def, frames, null);
    const tr = traceCount(states);
    rows.push({
      id: clip.id,
      exercise: clip.exercise,
      kind: ev.kind ?? 'positive',
      view,
      labelReps: ev.reps,
      finalCount: final.summary?.confirmedReps ?? final.reps.confirmed,
      bigSteps: tr.increases.filter((i) => i.step > 1).length,
      line1: tr.increases[0]?.said === true,
      line2: tr.increases[1]?.said === true,
      saidIncreases: tr.increases.filter((i) => i.said).length,
      increases: tr.increases.length,
      decreases: tr.decreases.length,
      firstShownMs: tr.increases[0]?.t ?? null,
      maxHeldWaitMs: tr.maxHeldWaitMs,
      corrections: tr.corrections,
    });
  }
  return rows;
}

export function scanNegatives(): NegativeRow[] {
  const rows: NegativeRow[] = [];
  for (const clip of devNegativeClips()) {
    let frames: ReturnType<typeof windowed> | null = null;
    for (const exercise of CORE_REP_EXERCISES) {
      if (!clip.exercises.includes(exercise)) continue;
      frames ??= windowed(
        readLandmarks(clip.landmarksFile).frames,
        clip.window
      );
      const { states, final } = simulate(loadDef(exercise), frames, null);
      const tr = traceCount(states);
      rows.push({
        id: clip.id,
        exercise,
        maxShown: tr.maxShown,
        flashes: tr.flashes,
        countLines: final.transcript.filter((l) => l.rep !== null).length,
        corrections: tr.corrections,
        uncorrected: tr.uncorrected,
        summaryCount: final.summary?.confirmedReps ?? final.reps.confirmed,
      });
    }
  }
  return rows;
}

export type CountUxTotals = {
  positives: number;
  /** A3: clips with a step above +1. */
  a3Clips: number;
  /** A4: clips with a count line at the 1st and at the 2nd increase. */
  a4Clips: number;
  /** A5: decreases of the shown number, all positive clips. */
  a5Decreases: number;
  /**
   * Positive clips where an unconfirmed number waited ≥ `fixedLimitMs` for
   * the next increase: a fixed limit with no motion evidence would take the
   * number back on them (the alternative ADR-0020 did not choose).
   */
  fixedLimitMs: number;
  fixedLimitClips: number;
  /** Longest such wait on a positive clip, ms. */
  maxHeldWaitMs: number;
  negativeRuns: number;
  /** A6: runs that ever showed a number. */
  a6Runs: number;
  a6Flashes: number;
  /** Longest time from the last increase to the withdrawal, ms. */
  a6MaxStaleMs: number | null;
  /** Longest time from the first shown number to the withdrawal, ms. */
  a6MaxFlashMs: number | null;
  /** Flashes still on the screen when the clip ended. */
  a6OpenAtEnd: number;
  /** Longest time such a number had been shown since its last increase, ms. */
  a6MaxOpenStaleMs: number | null;
  /** Negative runs whose summary is not 0. */
  a6SummaryNonZero: number;
  /** Negative runs with a spoken number, and the numbers spoken in them. */
  spokenRuns: number;
  spokenNumbers: number;
  /** ADR-0028: corrections on positives (0) and negatives, most in one run. */
  positiveCorrections: number;
  negativeCorrections: number;
  maxCorrectionsPerRun: number;
  /** Spoken numbers taken back with no correction on that frame (0). */
  uncorrected: number;
};

export function totals(
  pos: readonly PositiveRow[],
  neg: readonly NegativeRow[]
): CountUxTotals {
  const flashes = neg.flatMap((r) => r.flashes);
  const closed = flashes.filter((f) => f.backT !== null);
  const open = flashes.filter((f) => f.backT === null);
  const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
  return {
    positives: pos.length,
    a3Clips: pos.filter((r) => r.bigSteps > 0).length,
    a4Clips: pos.filter((r) => r.line1 && r.line2).length,
    a5Decreases: pos.reduce((s, r) => s + r.decreases, 0),
    fixedLimitMs: HELD_PATIENCE_MS,
    fixedLimitClips: pos.filter((r) => r.maxHeldWaitMs >= HELD_PATIENCE_MS)
      .length,
    maxHeldWaitMs: Math.max(0, ...pos.map((r) => r.maxHeldWaitMs)),
    negativeRuns: neg.length,
    a6Runs: neg.filter((r) => r.maxShown > 0).length,
    a6Flashes: flashes.length,
    a6MaxStaleMs: max(closed.map((f) => f.backT! - f.lastRiseT)),
    a6MaxFlashMs: max(closed.map((f) => f.backT! - f.firstT)),
    a6OpenAtEnd: open.length,
    a6MaxOpenStaleMs: max(open.map((f) => f.endT - f.lastRiseT)),
    a6SummaryNonZero: neg.filter((r) => r.summaryCount !== 0).length,
    spokenRuns: neg.filter((r) => r.countLines > 0).length,
    spokenNumbers: neg.reduce((s, r) => s + r.countLines, 0),
    positiveCorrections: pos.reduce((s, r) => s + r.corrections, 0),
    negativeCorrections: neg.reduce((s, r) => s + r.corrections, 0),
    maxCorrectionsPerRun: max(neg.map((r) => r.corrections)) ?? 0,
    uncorrected: neg.reduce((s, r) => s + r.uncorrected, 0),
  };
}

const sec = (ms: number | null) =>
  ms === null ? '—' : (ms / 1000).toFixed(2).replace('.', ',');

export function toMarkdown(
  pos: readonly PositiveRow[],
  neg: readonly NegativeRow[]
): string {
  const t = totals(pos, neg);
  const out: string[] = [
    '### Clip dương (dev, squat và push-up, đúng góc quay)',
    '',
    '| clip | nhãn | số cuối | lần tăng | A3 bước > 1 | A4 câu đếm ở lần tăng 1 / 2 | A5 lần giảm | số đầu hiện ở (s) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...pos.map(
      (r) =>
        `| ${r.id} | ${r.labelReps} | ${r.finalCount} | ${r.increases} (${r.saidIncreases} có câu) | ${r.bigSteps} | ` +
        `${r.line1 ? 'có' : 'KHÔNG'} / ${r.line2 ? 'có' : 'KHÔNG'} | ${r.decreases} | ${sec(r.firstShownMs)} |`
    ),
    '',
    `- **A3:** ${t.a3Clips} clip có bước > 1 (trên ${t.positives} clip).`,
    `- **A4:** ${t.a4Clips}/${t.positives} clip có câu đếm ở đúng khung số lên lần 1 và lần 2` +
      ` (${t.positives ? ((100 * t.a4Clips) / t.positives).toFixed(0) : '—'}%).`,
    `- **A5:** ${t.a5Decreases} lần số giảm trên ${t.positives} clip dương.`,
    `- Số đang giữ chờ lần tăng kế lâu nhất ${sec(t.maxHeldWaitMs)} s. Một hạn cứng ${sec(t.fixedLimitMs)} s tính từ lần tăng cuối` +
      ` (không xét cử động) sẽ rút nhầm số trên ${t.fixedLimitClips}/${t.positives} clip dương.`,
    '',
    '### Clip âm (dev, như đã quay; mỗi clip chạy với squat và push-up)',
    '',
    '| clip | bài | số lớn nhất từng hiện | từ lần tăng cuối tới lúc rút (s) | từ lần hiện đầu tới lúc rút (s) | còn hiện khi hết clip | câu đếm đã đọc | tổng kết |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...neg.map((r) => {
      const closed = r.flashes.filter((f) => f.backT !== null);
      const open = r.flashes.filter((f) => f.backT === null);
      return (
        `| ${r.id} | ${r.exercise} | ${r.maxShown} | ` +
        `${closed.map((f) => sec(f.backT! - f.lastRiseT)).join(' · ') || '—'} | ` +
        `${closed.map((f) => sec(f.backT! - f.firstT)).join(' · ') || '—'} | ` +
        `${open.map((f) => `số ${f.max}, đã hiện ${sec(f.endT - f.lastRiseT)} s`).join(' · ') || '—'} | ` +
        `${r.countLines} | ${r.summaryCount} |`
      );
    }),
    '',
    `- **A6:** ${t.a6Runs}/${t.negativeRuns} lượt từng hiện số > 0 (${t.a6Flashes} lần hiện).` +
      ` Rút chậm nhất kể từ lần tăng cuối: ${sec(t.a6MaxStaleMs)} s;` +
      ` cả đợt hiện dài nhất (từ lần hiện đầu): ${sec(t.a6MaxFlashMs)} s.`,
    `- ${t.a6OpenAtEnd} lần số còn trên màn khi clip hết` +
      (t.a6OpenAtEnd
        ? ` (lâu nhất ${sec(t.a6MaxOpenStaleMs)} s kể từ lần tăng cuối, chưa tới hạn rút).`
        : '.'),
    `- Tổng kết khác 0: ${t.a6SummaryNonZero}/${t.negativeRuns} lượt.`,
    `- **Câu sửa khi rút số (ADR-0028):** ${t.spokenNumbers} số đã đọc trên ${t.spokenRuns}/${t.negativeRuns} lượt âm;` +
      ` ${t.negativeCorrections} câu sửa (nhiều nhất ${t.maxCorrectionsPerRun} trong một lượt);` +
      ` số đã đọc bị rút mà không có câu sửa: ${t.uncorrected}. Clip dương: ${t.positiveCorrections} câu sửa.`,
  ];
  return out.join('\n');
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]).endsWith('scan-count-ux.ts');
if (isMain) {
  const pos = scanPositives();
  const neg = scanNegatives();
  console.log(toMarkdown(pos, neg));
  if (process.argv.includes('--json'))
    console.log('\n```json\n' + JSON.stringify(totals(pos, neg)) + '\n```');
}
