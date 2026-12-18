/**
 * Noise floor of each rep-counter signal on the dev set (R06, QC-R04: the
 * counter's `minAmplitude` is a noise threshold, ADR-0004 §2).
 *
 * For every dev clip scored for an exercise in a view the exercise supports
 * (rep clips and rest clips), the engine runs as in the app and the
 * smoothed signal is read from `snapshot().angles` on frames where the
 * posture gate is ok and the camera view has that signal, at rest: whole
 * rest clips, and before the first and after the last rep of rep clips
 * (the R06 windows make every dev clip start and end at rest). R10: the hard
 * negatives (`isHardNegative`: getting up, walking, chairs, the floor) are
 * activity, not rest, and are left out; with them the 1 s jitter of their
 * fast movements would be read as detector noise. The signal is split
 * into a slow part (centred 0.5 s running median: the person's movement) and
 * the rest (detector jitter after smoothing). Only 1 s windows where the
 * person is still count: the slow part moves by less than `STILL_FRAC` of the
 * signal's ROM span (`|rom.target - rom.start|`), so neither reps nor
 * fidgeting are taken for noise. The noise floor is the 99th percentile, over
 * those windows, of the jitter's peak-to-peak range: the largest excursion
 * that jitter alone produces in about the time of half a rep. `scale: rest`
 * signals are divided by the clip's median value first (their unit is a
 * fraction  of the rest value).
 *
 * Usage: yarn noise:fixtures [--detector <mediapipe|mlkit|mp-lite|mp-full>]
 * (prints a Markdown table; R07: the noise of one detector's replay export)
 */
import * as path from 'node:path';
import {
  ExerciseEngine,
  type CounterSignal,
  type ExerciseDef,
} from '@gfe/core';
import { parseDetector } from './eval';
import {
  isHardNegative,
  isOnSetup,
  loadClips,
  loadDefs,
  readManifestViews,
} from './evalLib';

const ROOT = path.resolve(__dirname, '../..');
const MEDIAN_HALF_MS = 250;
const WINDOW_MS = 1000;
/** Still: the slow part moves by less than this fraction of the ROM span. */
export const STILL_FRAC = 0.1;
/** Rest finder: a rep must cover this fraction of the ROM span. */
export const PROBE_FRAC = 0.5;

export type NoiseRow = {
  exercise: string;
  view: string;
  measure: string;
  scale: 'absolute' | 'rest';
  clips: number;
  frames: number;
  /** p99 of the 1 s peak-to-peak range of the jitter. */
  floor: number;
  minAmplitude: number;
};

type Series = { t: number[]; v: number[] };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1));
  return s[i]!;
}

/** Signal minus its centred running median (detector jitter). */
export function jitter(s: Series, halfMs = MEDIAN_HALF_MS): Series {
  const out: Series = { t: [], v: [] };
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < s.t.length; i += 1) {
    const t = s.t[i]!;
    while (s.t[lo]! < t - halfMs) lo += 1;
    while (hi < s.t.length && s.t[hi]! <= t + halfMs) hi += 1;
    out.t.push(t);
    out.v.push(s.v[i]! - median(s.v.slice(lo, hi)));
  }
  return out;
}

/** Peak-to-peak range of every `windowMs` window (step: one frame). */
export function windowRanges(s: Series, windowMs = WINDOW_MS): number[] {
  const out: number[] = [];
  let hi = 0;
  for (let lo = 0; lo < s.t.length; lo += 1) {
    while (hi < s.t.length && s.t[hi]! - s.t[lo]! < windowMs) hi += 1;
    if (s.t[hi - 1]! - s.t[lo]! < windowMs * 0.9) break;
    const w = s.v.slice(lo, hi);
    out.push(Math.max(...w) - Math.min(...w));
  }
  return out;
}

/**
 * Jitter ranges of the windows where the slow part (running median) moves by
 * at most `maxSlow` (the person is still). `maxSlow` 0 keeps every window.
 */
export function stillRanges(
  s: Series,
  maxSlow: number,
  windowMs = WINDOW_MS,
  halfMs = MEDIAN_HALF_MS
): number[] {
  const j = jitter(s, halfMs);
  const slow: Series = { t: s.t, v: s.v.map((x, i) => x - j.v[i]!) };
  const jr = windowRanges(j, windowMs);
  if (!(maxSlow > 0)) return jr;
  const sr = windowRanges(slow, windowMs);
  return jr.filter((_, i) => sr[i]! <= maxSlow);
}

/**
 * The definition used to find where the reps are: every signal's
 * `minAmplitude` is half its ROM span, so only real reps count and the rest
 * segments do not depend on the `minAmplitude` being measured.
 */
export function probeDef(def: ExerciseDef): ExerciseDef {
  const c = structuredClone(def);
  for (const list of Object.values(c.counter?.signals ?? {})) {
    for (const sig of list ?? []) {
      if (sig.rom) {
        (sig as { minAmplitude: number }).minAmplitude =
          PROBE_FRAC * Math.abs(sig.rom.target - sig.rom.start);
      }
    }
  }
  return c;
}

/** Splits a series where frames are missing for more than `gapMs`. */
function runs(s: Series, gapMs = 200): Series[] {
  const out: Series[] = [];
  let cur: Series = { t: [], v: [] };
  for (let i = 0; i < s.t.length; i += 1) {
    if (cur.t.length && s.t[i]! - cur.t[cur.t.length - 1]! > gapMs) {
      out.push(cur);
      cur = { t: [], v: [] };
    }
    cur.t.push(s.t[i]!);
    cur.v.push(s.v[i]!);
  }
  if (cur.t.length) out.push(cur);
  return out;
}

export function measureNoise(
  factor: number,
  detector?: string,
  defsIn?: ReadonlyMap<string, ExerciseDef>
): NoiseRow[] {
  const defs = defsIn ?? loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const clips = loadClips(path.join(ROOT, 'fixtures'), detector).filter(
    (c) => c.labels.split === 'dev' && !isHardNegative(c.labels)
  );
  const acc = new Map<
    string,
    {
      sig: CounterSignal;
      view: string;
      ex: string;
      ranges: number[];
      clips: Set<string>;
      frames: number;
    }
  >();
  for (const clip of clips) {
    for (const ev of clip.labels.evaluate) {
      const def = defs.get(ev.exercise);
      if (!def?.counter) continue;
      const view = views.get(clip.id) ?? null;
      if (!isOnSetup(def, view)) continue;
      // Rest: whole rest clips; before the first and after the last rep
      // of rep clips (an alternating lunge set leaves no still frame between
      // reps, and the median cannot separate 1 s reps from jitter).
      const probe = new ExerciseEngine(probeDef(def));
      for (const f of clip.frames) probe.process(f);
      const reps = probe.repRecords;
      const first = reps[0]?.startT ?? Infinity;
      const last = reps[reps.length - 1]?.endT ?? -Infinity;
      const engine = new ExerciseEngine(def);
      const series = new Map<string, Series>();
      for (const f of clip.frames) {
        engine.process(f);
        const snap = engine.snapshot();
        if (snap.posture !== 'ok' || snap.view === null) continue;
        if (f.t >= first && f.t <= last) continue;
        for (const sig of def.counter.signals[snap.view] ?? []) {
          const v = snap.angles[sig.measure];
          if (v === undefined || Number.isNaN(v)) continue;
          const key = `${snap.view}|${sig.measure}`;
          const s = series.get(key) ?? { t: [], v: [] };
          s.t.push(f.t);
          s.v.push(v);
          series.set(key, s);
        }
      }
      for (const [key, s] of series) {
        const [v, measure] = key.split('|') as [string, string];
        const sig = def.counter.signals[v as 'side']!.find(
          (x) => x.measure === measure
        )!;
        const scale = sig.scale === 'rest' ? Math.abs(median(s.v)) : 1;
        const scaled = { t: s.t, v: s.v.map((x) => x / scale) };
        const k = `${def.id}|${key}`;
        const a = acc.get(k) ?? {
          sig,
          view: v,
          ex: def.id,
          ranges: [],
          clips: new Set<string>(),
          frames: 0,
        };
        const span = sig.rom ? Math.abs(sig.rom.target - sig.rom.start) : 0;
        for (const r of runs(scaled)) {
          a.ranges.push(...stillRanges(r, STILL_FRAC * span));
        }
        a.clips.add(clip.id);
        a.frames += s.t.length;
        acc.set(k, a);
      }
    }
  }
  return [...acc.values()]
    .map((a) => {
      const floor = percentile(a.ranges, 0.99);
      return {
        exercise: a.ex,
        view: a.view,
        measure: a.sig.measure,
        scale: a.sig.scale ?? 'absolute',
        clips: a.clips.size,
        frames: a.frames,
        floor,
        minAmplitude: factor * floor,
      };
    })
    .sort((x, y) =>
      `${x.exercise}${x.view}`.localeCompare(`${y.exercise}${y.view}`)
    );
}

/**
 * minAmplitude = this many noise floors: a cycle that jitter alone could
 * produce is three times smaller than the smallest one counted.
 */
export const NOISE_FACTOR = 3;

/**
 * Fewest rest frames for the rule to apply (R09). Below it the floor rests
 * on too little data and content keeps its value: lateral-raise front has
 * 116 rest frames on mp-full since the counter reads the posture-gate delay
 * (R09), so the frames once taken for rest at the start of the first rep
 * are no longer rest.
 */
export const MIN_NOISE_FRAMES = 200;

/**
 * The value written to content: `factor × floor` rounded up, to whole
 * degrees for angles and to 0.01 for `scale: rest` fractions.
 */
/**
 * Signals whose content value is below the rule on purpose: key
 * `exercise/view/measure`, each with its reason. R09: none. The R08 ML Kit
 * exceptions (push-up shoulderLift, sit-up headHip and hip) are gone: the
 * rule now uses `mp-full`, whose values keep every labelled dev rep, and a
 * noisier detector raises the threshold in session instead.
 */
export const MIN_AMPLITUDE_EXCEPTIONS: Readonly<
  Record<string, { value: number; reason: string }>
> = {};

export function recommendedMinAmplitude(row: NoiseRow): number {
  const step = row.scale === 'rest' ? 100 : 1;
  return Math.ceil(row.minAmplitude * step - 1e-9) / step;
}

if (require.main === module) {
  const detector = parseDetector(process.argv.slice(2));
  const rows = measureNoise(NOISE_FACTOR, detector);
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  console.log(`Bộ nhận dạng: ${detector ?? 'mediapipe (fixture)'}\n`);
  console.log(
    '| Bài | Góc máy | Tín hiệu | Thang | Clip | Frame | Nhiễu (p99 đỉnh–đỉnh 1 s) | 3 × nhiễu | Đề xuất | minAmplitude hiện tại |'
  );
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const cur = defs
      .get(r.exercise)!
      .counter!.signals[r.view as 'side']!.find(
        (s) => s.measure === r.measure
      )!.minAmplitude;
    const f = (x: number) => (r.scale === 'rest' ? x.toFixed(3) : x.toFixed(1));
    const rec =
      r.frames < MIN_NOISE_FRAMES
        ? `giữ (< ${MIN_NOISE_FRAMES} khung)`
        : String(recommendedMinAmplitude(r));
    console.log(
      `| ${r.exercise} | ${r.view} | ${r.measure} | ${r.scale} | ${r.clips} | ${r.frames} | ${f(r.floor)} | ${f(r.minAmplitude)} | ${rec} | ${cur} |`
    );
  }
}
