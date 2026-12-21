/**
 * Exercise content bundled into the app: the 22 v1 ExerciseDef JSON files
 * (catalog order, docs/EXERCISE_CATALOG.md), the `beta` exercises offered as
 * "Thử nghiệm" (ADR-0025) and the cue texts. Hidden exercises stay in
 * content/exercises but are not bundled.
 */
import type { ExerciseDef } from '@gfe/core';
import cuesJson from '../../../content/exercises/_cues.json';
import startSafetyJson from '../../../content/coach/session/start-safety.json';
import kneeRaise from '../../../content/exercises/knee-raise.json';
import hipAbduction from '../../../content/exercises/hip-abduction.json';
import overarmReach from '../../../content/exercises/overarm-reach.json';
import squat from '../../../content/exercises/squat.json';
import sumoSquat from '../../../content/exercises/sumo-squat.json';
import lunge from '../../../content/exercises/lunge.json';
import sideLunge from '../../../content/exercises/side-lunge.json';
import gluteBridge from '../../../content/exercises/glute-bridge.json';
import calfRaise from '../../../content/exercises/calf-raise.json';
import wallSit from '../../../content/exercises/wall-sit.json';
import pushup from '../../../content/exercises/pushup.json';
import tricepDip from '../../../content/exercises/tricep-dip.json';
import lateralRaise from '../../../content/exercises/lateral-raise.json';
import shoulderPress from '../../../content/exercises/shoulder-press.json';
import plank from '../../../content/exercises/plank.json';
import sidePlank from '../../../content/exercises/side-plank.json';
import situp from '../../../content/exercises/situp.json';
import legRaise from '../../../content/exercises/leg-raise.json';
import vUp from '../../../content/exercises/v-up.json';
import cobraPose from '../../../content/exercises/cobra-pose.json';
import childsPose from '../../../content/exercises/childs-pose.json';
import downwardDog from '../../../content/exercises/downward-dog.json';
import singleLegSquat from '../../../content/exercises/single-leg-squat.json';
import stepDown from '../../../content/exercises/step-down.json';

export type CueText = { vi: string; en: string };

/** JSON imports widen literal types; the files are checked by validate:content. */
const asDef = (json: unknown) => json as ExerciseDef;

export const V1_EXERCISES: readonly ExerciseDef[] = [
  asDef(kneeRaise),
  asDef(hipAbduction),
  asDef(overarmReach),
  asDef(squat),
  asDef(sumoSquat),
  asDef(lunge),
  asDef(sideLunge),
  asDef(gluteBridge),
  asDef(calfRaise),
  asDef(wallSit),
  asDef(pushup),
  asDef(tricepDip),
  asDef(lateralRaise),
  asDef(shoulderPress),
  asDef(plank),
  asDef(sidePlank),
  asDef(situp),
  asDef(legRaise),
  asDef(vUp),
  asDef(cobraPose),
  asDef(childsPose),
  asDef(downwardDog),
];

/** Experimental exercises (catalog `beta`), shown with a "Thử nghiệm" tag. */
export const BETA_EXERCISES: readonly ExerciseDef[] = [
  asDef(singleLegSquat),
  asDef(stepDown),
];

/** Everything the app offers: v1 first, then the beta exercises. */
export const APP_EXERCISES: readonly ExerciseDef[] = [
  ...V1_EXERCISES,
  ...BETA_EXERCISES,
];

export const isBeta = (def: ExerciseDef) => def.catalog === 'beta';

export const CUES: Readonly<Record<string, CueText>> = Object.fromEntries(
  Object.entries(cuesJson as Record<string, unknown>).filter(
    ([key]) => !key.startsWith('$')
  )
) as Record<string, CueText>;

/**
 * Pre-start safety lines by exercise id (R17, golden rule 6): shown on the
 * start screen of the exercises that have one (every beta exercise,
 * validate:content), always, before the set.
 */
export const START_SAFETY: Readonly<Record<string, CueText>> =
  Object.fromEntries(
    Object.entries(startSafetyJson as Record<string, unknown>).filter(
      ([key]) => !key.startsWith('$')
    )
  ) as Record<string, CueText>;

export function startSafety(def: ExerciseDef): CueText | null {
  return START_SAFETY[def.id] ?? null;
}

export function findExercise(id: string): ExerciseDef | undefined {
  return APP_EXERCISES.find((e) => e.id === id);
}
