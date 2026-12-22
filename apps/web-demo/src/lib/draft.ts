/** Keeps what is done of a workout in progress (R21, scenario 14). */
import type { ExerciseDef } from '@gfe/core';
import {
  isGraded,
  summarizeWorkout,
  toSaved,
  type Effort,
  type SetResult,
  type WorkoutPlan,
  type WorkoutSummary,
} from '@gfe/session';
import { localData } from './localData';

export function writeDraft(
  id: string,
  exercise: string,
  plan: WorkoutPlan,
  s: WorkoutSummary
): void {
  localData.drafts.write(toSaved(id, id.split('#')[0]!, exercise, plan, s));
}

export function saveDraft(
  id: string,
  def: ExerciseDef,
  plan: WorkoutPlan,
  results: readonly SetResult[],
  efforts: ReadonlyArray<Effort | null>
): void {
  writeDraft(
    id,
    def.id,
    plan,
    summarizeWorkout(results, def.mode === 'hold' ? 'hold' : 'rep', {
      end: 'early',
      graded: isGraded(def),
      efforts,
    })
  );
}
