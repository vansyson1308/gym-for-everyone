/** Content the page uses, bundled from content/ at build time. */
import type {
  EvidenceRegister,
  Lesson,
  ExerciseDef,
  ReferenceMovement,
} from '@gfe/core';
import type {
  CueMap,
  GuidanceContent,
  Locale,
  SessionContent,
} from '@gfe/session';
import squat from '../../../../content/exercises/squat.json';
import pushup from '../../../../content/exercises/pushup.json';
import plank from '../../../../content/exercises/plank.json';
import singleLegSquat from '../../../../content/exercises/single-leg-squat.json';
import stepDown from '../../../../content/exercises/step-down.json';
import cues from '../../../../content/exercises/_cues.json';
import lines from '../../../../content/coach/session/lines.json';
import flow from '../../../../content/coach/session/flow.json';
import guidance from '../../../../content/coach/session/guidance.json';
import squatMotion from '../../../../content/motion/squat.json';
import squatEvidence from '../../../../content/evidence/squat.json';
import squatLesson from '../../../../content/lessons/squat.json';
import startSafety from '../../../../content/coach/session/start-safety.json';
import type { FlowLines, StartSafetyLines } from './voiceCore';

export const EXERCISES: Readonly<Record<string, ExerciseDef>> = {
  'squat': squat as unknown as ExerciseDef,
  'pushup': pushup as unknown as ExerciseDef,
  'plank': plank as unknown as ExerciseDef,
  // R16 (ADR-0025): knee exercises with a per-rep knee report.
  'single-leg-squat': singleLegSquat as unknown as ExerciseDef,
  'step-down': stepDown as unknown as ExerciseDef,
};
export const EXERCISE_IDS = [
  'squat',
  'pushup',
  'plank',
  'single-leg-squat',
  'step-down',
] as const;
export type ExerciseId = (typeof EXERCISE_IDS)[number];

/** Experimental exercise (catalog `beta`, ADR-0025): shown as "Thử nghiệm". */
export const isBetaExercise = (id: string) => EXERCISES[id]?.catalog === 'beta';

export const CUES = cues as unknown as CueMap;
export const SESSION_CONTENT = lines as unknown as SessionContent;
/** Effort, discomfort and next-time texts (R21, ADR-0034). */
export const GUIDANCE = guidance as unknown as GuidanceContent;
/** Reference movements and their evidence, by exercise (R21, ADR-0032). */
export const REFERENCES: Readonly<Record<string, ReferenceMovement>> = {
  squat: squatMotion as unknown as ReferenceMovement,
};
export const EVIDENCE: Readonly<Record<string, EvidenceRegister>> = {
  squat: squatEvidence as unknown as EvidenceRegister,
};
/** Words of a lesson; its claims point into the evidence register. */
export const LESSONS: Readonly<Record<string, Lesson>> = {
  squat: squatLesson as unknown as Lesson,
};
export const FLOW_LINES: FlowLines = {
  go: flow.go,
  restStart: flow.restStart,
  restOver: flow.restOver,
  workoutDone: flow.workoutDone,
};

/**
 * Pre-start safety lines (R17, golden rule 6), by exercise id: shown before
 * the set and spoken by the coach at the start, never skipped.
 */
export const START_SAFETY: StartSafetyLines = Object.fromEntries(
  Object.entries(startSafety as Record<string, unknown>).filter(
    ([k]) => !k.startsWith('$')
  )
) as StartSafetyLines;

/** An exercise's name; a name from storage that is not one stays as it is. */
export const exerciseName = (id: string, locale: Locale): string =>
  Object.hasOwn(EXERCISES, id) ? EXERCISES[id]!.name[locale] : id;

/** The exercise's pre-start safety line, or null (no line for it). */
export function startSafetyLine(
  id: string,
  locale: 'vi' | 'en'
): string | null {
  return START_SAFETY[id]?.[locale] ?? null;
}

/** Cue concepts a safety line can name: the danger rules' cues. */
export const SAFETY_CUES: readonly string[] = [
  ...new Set(
    Object.values(EXERCISES).flatMap((d) =>
      d.formRules
        .filter((r) => r.severity === 'danger')
        .map((r) => r.cueConcept)
    )
  ),
];
