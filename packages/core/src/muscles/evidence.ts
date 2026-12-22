/**
 * Which muscles an exercise uses, and how well that is known (MV-1,
 * ADR-0031). The data lives in `content/muscles/*.json`; this file holds its
 * types, the rules that turn published measurements into a level 1–4, and the
 * checks behind `yarn validate:content`.
 *
 * Unit: %MVIC, surface EMG normalised to a maximal voluntary contraction. It
 * describes how active a muscle was in the people who were measured; two
 * muscles' values are not forces and cannot be compared as such.
 */

export type Bilingual = { vi: string; en: string };

/** main / support: drawn. idle: measured, under MIN_TINT_MVIC, not drawn. */
export type MuscleRole = 'main' | 'support' | 'idle';
/**
 * A: a systematic review's pooled value, or two or more studies.
 * B: one study. C: no measurement found, chosen from anatomy.
 */
export type EvidenceGrade = 'A' | 'B' | 'C';
/** Low, moderate, high, very high (bands of MVIC_BANDS). */
export type MuscleLevel = 1 | 2 | 3 | 4;

/** Upper bounds of levels 1–3, %MVIC (0–20, 21–40, 41–60, above 60). */
export const MVIC_BANDS = [20, 40, 60] as const;
/** Below this (rounded) mean a muscle is recorded but not drawn. */
export const MIN_TINT_MVIC = 10;

export type MuscleGroup = {
  name: Bilingual;
  faces: Array<'front' | 'back'>;
  /** Anatomical muscles a measurement of this group may name. */
  anatomy: string[];
};

export type MuscleSource = {
  authors: string;
  year: number;
  title: string;
  journal: string;
  doi?: string;
  pmid?: string;
  kind: 'study' | 'review';
};

/** One study's numbers for the muscles of one group. */
export type MuscleMeasurement = {
  /** Key of sources.json: the paper the number was read from. */
  source: string;
  /** The original study, when read from a review's table. */
  study?: string;
  /** Table or section, and page. */
  where: string;
  /** The movement that was measured. */
  variant: string;
  /** Participants (absent for a pooled value). */
  n?: number;
  /** %MVIC by anatomical muscle, as printed. */
  values: Record<string, number>;
  /** A meta-analysis' pooled value; it alone sets the level. */
  pooled?: boolean;
  /** 95 % confidence interval of a pooled value. */
  ci?: number[];
  /** The review read the number off a chart. */
  approx?: boolean;
};

export type MuscleEntry = {
  group: string;
  role: MuscleRole;
  grade: EvidenceGrade;
  /** Absent on grade C. */
  level?: MuscleLevel;
  /** Rounded mean, and range of the printed values. Absent on grade C. */
  mvic?: { mean: number; min: number; max: number };
  measurements?: MuscleMeasurement[];
};

export type ExerciseMuscles = { why: Bilingual; muscles: MuscleEntry[] };

export type MuscleContent = {
  groups: Record<string, MuscleGroup>;
  sources: Record<string, MuscleSource>;
  exercises: Record<string, ExerciseMuscles>;
};

const round = (x: number) => Math.floor(x + 0.5);

/** Level of a mean %MVIC (rounded first: the bands are whole numbers). */
export function mvicLevel(mean: number): MuscleLevel {
  const x = round(mean);
  if (x <= MVIC_BANDS[0]) return 1;
  if (x <= MVIC_BANDS[1]) return 2;
  if (x <= MVIC_BANDS[2]) return 3;
  return 4;
}

const measurementMean = (m: MuscleMeasurement): number => {
  const v = Object.values(m.values);
  return v.reduce((s, x) => s + x, 0) / v.length;
};

/**
 * The group's %MVIC: a pooled value if there is one, else the mean of the
 * studies weighted by participants (a study's value is the mean of the
 * muscles of the group it measured).
 */
export function groupMvic(measurements: readonly MuscleMeasurement[]): {
  mean: number;
  min: number;
  max: number;
} {
  const all = measurements.flatMap((m) => Object.values(m.values));
  const pooled = measurements.find((m) => m.pooled);
  let mean: number;
  if (pooled) mean = measurementMean(pooled);
  else {
    const n = measurements.reduce((s, m) => s + (m.n ?? 0), 0);
    mean =
      measurements.reduce((s, m) => s + (m.n ?? 0) * measurementMean(m), 0) / n;
  }
  return { mean, min: Math.min(...all), max: Math.max(...all) };
}

/** Grade the measurements give (never C: that is for no measurement). */
export function evidenceGrade(
  measurements: readonly MuscleMeasurement[]
): 'A' | 'B' {
  const studies = new Set(
    measurements.map((m) => `${m.source}|${m.study ?? ''}`)
  );
  return measurements.some((m) => m.pooled) || studies.size >= 2 ? 'A' : 'B';
}

const ANATOMY_ALIASES: Readonly<Record<string, string>> = {
  'upper rectus abdominis': 'rectus abdominis',
  'lower rectus abdominis': 'rectus abdominis',
  'lumbar paraspinals': 'erector spinae',
};

export type MuscleCheckOptions = {
  /** Exercise id → its `muscles` field, which must agree with the table. */
  exercises: Record<string, { primary: string[]; secondary: string[] }>;
  /** Exercises whose drawn muscles must all be measured (MV-1b). */
  core?: readonly string[];
};

/** Every broken rule of MV-1 as a message; empty when the table is sound. */
export function checkMuscleContent(
  c: MuscleContent,
  opts: MuscleCheckOptions
): string[] {
  const errors: string[] = [];
  for (const [id, s] of Object.entries(c.sources)) {
    if (!s.doi && !s.pmid) errors.push(`source ${id}: needs a DOI or a PMID`);
    if (!s.title || !s.authors) errors.push(`source ${id}: incomplete`);
  }
  const used = new Set<string>();
  for (const [id, g] of Object.entries(c.groups)) {
    if (!g.name.vi || !g.name.en) errors.push(`group ${id}: needs vi and en`);
    if (g.faces.length === 0) errors.push(`group ${id}: on no face`);
  }
  for (const id of Object.keys(c.exercises)) {
    if (!opts.exercises[id]) errors.push(`${id}: unknown exercise`);
  }
  for (const [id, field] of Object.entries(opts.exercises)) {
    const ex = c.exercises[id];
    if (!ex) {
      errors.push(`${id}: no muscle entry`);
      continue;
    }
    if (!ex.why.vi || !ex.why.en) errors.push(`${id}: why needs vi and en`);
    const drawn = ex.muscles.filter((m) => m.role !== 'idle');
    if (drawn.length === 0) errors.push(`${id}: nothing to draw`);
    const top = Math.max(0, ...drawn.map((m) => m.level ?? 0));
    const seen = new Set<string>();
    for (const m of ex.muscles) {
      const at = `${id}/${m.group}`;
      const group = c.groups[m.group];
      if (!group) {
        errors.push(`${at}: unknown muscle group`);
        continue;
      }
      if (seen.has(m.group)) errors.push(`${at}: listed twice`);
      seen.add(m.group);
      const ms = m.measurements ?? [];
      if (m.grade === 'C') {
        if (m.level !== undefined || m.mvic !== undefined || ms.length > 0)
          errors.push(`${at}: grade C must not carry numbers`);
        if (m.role === 'idle') errors.push(`${at}: idle needs a measurement`);
        if (opts.core?.includes(id))
          errors.push(`${at}: a core exercise needs grade A or B`);
        continue;
      }
      if (ms.length === 0) {
        errors.push(`${at}: grade ${m.grade} without a measurement`);
        continue;
      }
      for (const x of ms) {
        if (!c.sources[x.source])
          errors.push(`${at}: unknown source "${x.source}"`);
        used.add(x.source);
        if (!x.where || !x.variant)
          errors.push(`${at}: ${x.source} needs where and variant`);
        if (!x.pooled && x.n === undefined && !ms.some((y) => y.pooled))
          errors.push(`${at}: ${x.source} needs n`);
        for (const [name, v] of Object.entries(x.values)) {
          if (!(v >= 0)) errors.push(`${at}: bad value for ${name}`);
          const canonical = ANATOMY_ALIASES[name] ?? name;
          if (
            !group.anatomy.includes(canonical) &&
            // "hamstrings" measured as one muscle.
            canonical !== m.group
          )
            errors.push(`${at}: "${name}" is not in this group`);
        }
      }
      const mv = groupMvic(ms);
      const level = mvicLevel(mv.mean);
      if (m.level !== level)
        errors.push(`${at}: level ${m.level}, the numbers give ${level}`);
      if (
        !m.mvic ||
        m.mvic.mean !== round(mv.mean) ||
        m.mvic.min !== mv.min ||
        m.mvic.max !== mv.max
      )
        errors.push(`${at}: mvic does not match the measurements`);
      const grade = evidenceGrade(ms);
      if (m.grade !== grade)
        errors.push(`${at}: grade ${m.grade}, the sources give ${grade}`);
      if (round(mv.mean) < MIN_TINT_MVIC !== (m.role === 'idle'))
        errors.push(`${at}: idle is for a mean under ${MIN_TINT_MVIC} %MVIC`);
      // MV-1d, both halves.
      if (m.role === 'idle' && round(mv.max) > MVIC_BANDS[1])
        errors.push(`${at}: measured high in a source but not drawn`);
      if (m.role === 'main' && (level < 2 || level < top - 1))
        errors.push(`${at}: a level ${level} muscle cannot be main`);
    }
    const ids = (r: MuscleRole) =>
      ex.muscles.filter((m) => m.role === r).map((m) => m.group);
    if (
      ids('main').join() !== field.primary.join() ||
      ids('support').join() !== field.secondary.join()
    )
      errors.push(
        `${id}: "muscles" of the exercise file differs from the table`
      );
  }
  for (const id of Object.keys(c.sources))
    if (!used.has(id)) errors.push(`source ${id}: not used`);
  return errors;
}
