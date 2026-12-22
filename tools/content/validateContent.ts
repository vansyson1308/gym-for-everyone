/**
 * Content checks behind `yarn validate:content`:
 * - every content/exercises/<id>.json matches the JSON Schema and passes
 *   checkExerciseDef (cross references), and its file name equals its id;
 * - every cueConcept has a Vietnamese and English cue in _cues.json, and
 *   cues stay short (≤ 10 words, docs/COACH_BRAIN.md);
 * - progressions point to existing exercises;
 * - the v1 catalog flags match the expected list;
 * - every beta exercise has a pre-start safety line (R17,
 *   content/coach/session/start-safety.json), and only known ids have one;
 * - the muscle table (content/muscles, R20) is complete, cites a source for
 *   every number, and its levels follow from those numbers;
 * - every reference movement (content/motion, R21) obeys the rules of a
 *   demonstration and is honest about its review, and the evidence register
 *   (content/evidence) cites as support only sources that were read.
 */
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import Ajv from 'ajv';
import {
  checkEvidence,
  checkLesson,
  checkExerciseDef,
  checkMuscleContent,
  checkReference,
  POSE_SOURCES,
  sourceSupport,
  type EvidenceRegister,
  type Lesson,
  type ExerciseDef,
  type MuscleContent,
  type ReferenceMovement,
  type SourceSupport,
} from '@gfe/core';

export const CONTENT_DIR = path.resolve(__dirname, '../../content');
export const EXERCISES_DIR = path.join(CONTENT_DIR, 'exercises');
export const SCHEMA_PATH = path.join(
  CONTENT_DIR,
  'schema/exercise.schema.json'
);

export type Cue = { vi: string; en: string };
export type CueMap = Record<string, Cue>;

export const MAX_CUE_WORDS = 10;

export const START_SAFETY_PATH = path.join(
  CONTENT_DIR,
  'coach/session/start-safety.json'
);
/** A pre-start safety line stays short (two plain sentences). */
export const MAX_START_SAFETY_WORDS = 20;

/** Pre-start safety lines by exercise id (`$` keys are comments). */
export function loadStartSafety(file = START_SAFETY_PATH): CueMap {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(raw).filter(([k]) => !k.startsWith('$'))
  ) as CueMap;
}

/**
 * R17 (golden rule 6): every beta exercise carries a pre-start safety line
 * in both languages, short; a line for an unknown exercise is a typo.
 */
export function checkStartSafety(
  lines: CueMap,
  exercises: ReadonlyArray<Pick<ExerciseDef, 'id' | 'catalog'>>
): string[] {
  const errors: string[] = [];
  const ids = new Set(exercises.map((e) => e.id));
  for (const e of exercises) {
    if (e.catalog === 'beta' && !lines[e.id]) {
      errors.push(`start-safety.json: beta exercise "${e.id}" needs a line`);
    }
  }
  for (const [id, line] of Object.entries(lines)) {
    if (!ids.has(id)) {
      errors.push(`start-safety.json: unknown exercise "${id}"`);
      continue;
    }
    if (!line?.vi || !line?.en) {
      errors.push(`start-safety.json: "${id}" needs vi and en`);
      continue;
    }
    if (words(line.vi) > MAX_START_SAFETY_WORDS) {
      errors.push(
        `start-safety.json: "${id}" vi line is longer than ${MAX_START_SAFETY_WORDS} words`
      );
    }
  }
  return errors;
}

export const MUSCLES_DIR = path.join(CONTENT_DIR, 'muscles');
/** Core exercises: every drawn muscle has a published measurement (MV-1b). */
export const MUSCLE_CORE = [
  'squat',
  'lunge',
  'glute-bridge',
  'situp',
  'plank',
  'pushup',
] as const;

/** content/muscles/*.json (`$` keys are comments). */
export function loadMuscles(dir = MUSCLES_DIR): MuscleContent {
  const read = (name: string) =>
    Object.fromEntries(
      Object.entries(
        JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as object
      ).filter(([k]) => !k.startsWith('$'))
    );
  return {
    groups: read('groups.json'),
    sources: read('sources.json'),
    exercises: read('exercises.json'),
  } as MuscleContent;
}

/** MV-1 (R20): the muscle table against the exercise files. */
export function checkMuscles(
  table: MuscleContent,
  exercises: ReadonlyArray<Pick<ExerciseDef, 'id' | 'muscles'>>
): string[] {
  return checkMuscleContent(table, {
    exercises: Object.fromEntries(exercises.map((e) => [e.id, e.muscles])),
    core: MUSCLE_CORE,
  }).map((e) => `content/muscles: ${e}`);
}

/** Reads every JSON file of a content folder. */
function readAll<T>(dir: string): T[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}
export const loadReferences = (dir = path.join(CONTENT_DIR, 'motion')) =>
  readAll<ReferenceMovement>(dir);
export const loadEvidence = (dir = path.join(CONTENT_DIR, 'evidence')) =>
  readAll<EvidenceRegister>(dir);

export const loadLessons = (dir = path.join(CONTENT_DIR, 'lessons')) =>
  readAll<Lesson>(dir);

/** R21: the lessons, their movements and what they are based on. */
export function checkLessons(
  movements: readonly ReferenceMovement[],
  registers: readonly EvidenceRegister[],
  exercises: ReadonlyArray<Pick<ExerciseDef, 'id'>>,
  lessons: readonly Lesson[] = []
): string[] {
  const ids = exercises.map((e) => e.id);
  return [
    ...registers.flatMap((r) =>
      checkEvidence(r, { exercises: ids }).map((e) => `content/evidence: ${e}`)
    ),
    ...movements.flatMap((m) =>
      checkReference(m, {
        exercises: ids,
        evidence:
          registers
            .find((r) => r.exerciseId === m.exerciseId)
            ?.claims.map((c) => c.id) ?? [],
      }).map((e) => `content/motion: ${e}`)
    ),
    ...lessons.flatMap((l) => [
      ...checkLesson(l, {
        exercises: ids,
        register: registers.find((r) => r.exerciseId === l.exerciseId),
      }).map((e) => `content/lessons: ${e}`),
      ...(movements.some((m) => m.exerciseId === l.exerciseId)
        ? []
        : [`content/lessons: ${l.exerciseId}: no reference movement`]),
    ]),
  ];
}

export type LoadedContent = {
  exercises: Array<{ file: string; data: unknown }>;
  cues: CueMap;
};

export function loadContent(dir = EXERCISES_DIR): LoadedContent {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .sort();
  const exercises = files.map((file) => ({
    file,
    data: JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as unknown,
  }));
  const raw = JSON.parse(
    readFileSync(path.join(dir, '_cues.json'), 'utf8')
  ) as Record<string, unknown>;
  const cues = Object.fromEntries(
    Object.entries(raw).filter(([k]) => !k.startsWith('$'))
  ) as CueMap;
  return { exercises, cues };
}

export function makeSchemaValidator(schemaPath = SCHEMA_PATH) {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as object;
  return ajv.compile(schema);
}

/**
 * Range of motion must agree with the phases: rom.start lies in the first
 * phase of the rep sequence and rom.target in the next one.
 */
export function checkRom(def: ExerciseDef): string[] {
  if (!def.rom || def.mode !== 'rep') return [];
  const rom = def.rom;
  const inPhase = (phaseId: string | undefined, value: number) => {
    const phase = def.phases.find((p) => p.id === phaseId);
    const cond = phase?.when.find((c) => c.angle === rom.angle);
    if (!cond) return false;
    return (
      (cond.min === undefined || value >= cond.min) &&
      (cond.max === undefined || value <= cond.max)
    );
  };
  const errors: string[] = [];
  const [first, second] = def.repSequence;
  if (!inPhase(first, rom.start)) {
    errors.push(
      `${def.id}: rom.start ${rom.start} is outside phase "${first}"`
    );
  }
  if (!inPhase(second, rom.target)) {
    errors.push(
      `${def.id}: rom.target ${rom.target} is outside phase "${second}"`
    );
  }
  return errors;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export type ValidationReport = {
  errors: string[];
  /** Every exercise on every pose source (R09). */
  sources: SourceSupport[];
  counts: {
    total: number;
    v1: number;
    beta: number;
    hidden: number;
    rules: number;
  };
};

export function validateContent(
  content: LoadedContent,
  options: { expectedV1?: readonly string[] } = {}
): ValidationReport {
  const errors: string[] = [];
  const validate = makeSchemaValidator();
  const defs: ExerciseDef[] = [];

  for (const { file, data } of content.exercises) {
    if (!validate(data)) {
      for (const e of validate.errors ?? []) {
        errors.push(`${file}: schema ${e.instancePath || '/'} ${e.message}`);
      }
      continue;
    }
    const def = data as ExerciseDef;
    if (file !== `${def.id}.json`) {
      errors.push(`${file}: file name must be ${def.id}.json`);
    }
    errors.push(...checkExerciseDef(def).map((e) => `${file}: ${e}`));
    defs.push(def);
  }

  const ids = new Set(defs.map((d) => d.id));
  const used = new Set<string>();
  for (const def of defs) {
    for (const r of def.formRules) {
      used.add(r.cueConcept);
      if (!content.cues[r.cueConcept]) {
        errors.push(`${def.id}: no cue for concept "${r.cueConcept}"`);
      }
    }
    errors.push(...checkRom(def));
    if (def.mode === 'rep' && def.countAt === undefined) {
      errors.push(`${def.id}: rep exercise must declare countAt`);
    }
    for (const p of [...def.progressions.easier, ...def.progressions.harder]) {
      if (!ids.has(p)) errors.push(`${def.id}: unknown progression "${p}"`);
    }
  }
  for (const [concept, cue] of Object.entries(content.cues)) {
    if (!cue?.vi || !cue?.en) {
      errors.push(`_cues.json: "${concept}" needs vi and en`);
      continue;
    }
    if (words(cue.vi) > MAX_CUE_WORDS) {
      errors.push(`_cues.json: "${concept}" vi cue is longer than 10 words`);
    }
    if (!used.has(concept)) {
      errors.push(`_cues.json: "${concept}" is not used by any rule`);
    }
  }

  const v1 = defs.filter((d) => d.catalog === 'v1').map((d) => d.id);
  if (options.expectedV1) {
    const want = [...options.expectedV1].sort();
    const got = [...v1].sort();
    const missing = want.filter((id) => !got.includes(id));
    const extra = got.filter((id) => !want.includes(id));
    if (missing.length)
      errors.push(`v1 catalog missing: ${missing.join(', ')}`);
    if (extra.length) errors.push(`not in the v1 catalog: ${extra.join(', ')}`);
  }

  return {
    errors,
    sources: defs.flatMap((d) =>
      POSE_SOURCES.map((src) => sourceSupport(d, src))
    ),
    counts: {
      total: defs.length,
      v1: v1.length,
      beta: defs.filter((d) => d.catalog === 'beta').length,
      hidden: defs.filter((d) => d.catalog === 'hidden').length,
      rules: defs.reduce((s, d) => s + d.formRules.length, 0),
    },
  };
}

/**
 * Exercise ids marked "Có sẵn" in docs/EXERCISE_CATALOG.md: the upstream
 * exercises that belong to the v1 catalog. "Mới" exercises arrive in M2.
 */
/**
 * Lines (Vietnamese) for every exercise that does not run as written on a
 * pose source: blocked, or measured with fallbacks / rules off (R09).
 */
export function sourceReport(
  sources: readonly SourceSupport[],
  v1Only?: ReadonlySet<string>
): string[] {
  const out: string[] = [];
  for (const s of sources) {
    if (s.status === 'ok') continue;
    if (v1Only && !v1Only.has(s.exercise)) continue;
    const parts: string[] = [];
    if (s.status === 'blocked') {
      parts.push(
        `CHẶN: thiếu ${s.missing.join(', ')} (${s.blockedBy.join('; ')})`
      );
    }
    for (const sub of s.substitutions) {
      parts.push(
        `dự phòng ${sub.angle}: ${Object.entries(sub.replace)
          .map(([a, b]) => `${a}→${b}`)
          .join(', ')} (+${sub.offset})`
      );
    }
    if (s.disabledRules.length) {
      parts.push(
        `tắt luật: ${s.disabledRules.map((r) => `${r.id} (thiếu ${r.missing.join(', ')})`).join(', ')}`
      );
    }
    if (s.droppedSignals.length) {
      parts.push(`bỏ tín hiệu đếm: ${s.droppedSignals.join(', ')}`);
    }
    out.push(`${s.source} · ${s.exercise}: ${parts.join(' · ')}`);
  }
  return out;
}

export function catalogUpstreamIds(
  catalogPath = path.resolve(CONTENT_DIR, '../docs/EXERCISE_CATALOG.md')
): string[] {
  const md = readFileSync(catalogPath, 'utf8').normalize('NFC');
  const ids: string[] = [];
  for (const line of md.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    // | # | id | name | group | mode | view | equipment | source | faults |
    if (
      cells.length >= 10 &&
      /^\d+$/.test(cells[1]!) &&
      cells[8] === 'Có sẵn'.normalize('NFC')
    ) {
      ids.push(cells[2]!);
    }
  }
  return ids;
}
