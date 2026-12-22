/**
 * Which muscles a set worked, and in what proportion (MV-5, ADR-0031): a
 * group's score is the sum of its drawn value × time. The shares compare the
 * groups of this set with each other; they are not a measurement.
 */
import type { MuscleWeight } from './activation';
import type { EvidenceGrade, MuscleLevel } from './evidence';

export type MuscleShare = {
  group: string;
  /** Share of the set, %, summing to 100 over the set. */
  pct: number;
  grade: EvidenceGrade;
  level: MuscleLevel | null;
};

/** Groups shown by name after a set. */
export const TOP_GROUPS = 3;

/**
 * Shares of a set, highest first; null when nothing counted: no valid rep
 * (or no time held), so there is nothing to say about muscles.
 */
export function setMuscleShares(
  weights: readonly MuscleWeight[],
  /** MuscleTracker.workSec of the set. */
  workSec: number,
  /** Valid reps, or milliseconds held. */
  counted: number
): MuscleShare[] | null {
  const total = weights.reduce((s, w) => s + w.share, 0);
  if (!(counted > 0) || !(workSec > 0) || total === 0) return null;
  const score = weights.map((w) => workSec * w.share);
  const sum = score.reduce((s, x) => s + x, 0);
  return weights
    .map((w, i) => ({
      group: w.group,
      pct: (100 * score[i]!) / sum,
      grade: w.grade,
      level: w.level,
    }))
    .sort((a, b) => b.pct - a.pct);
}
