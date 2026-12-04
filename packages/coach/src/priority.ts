/**
 * Line priorities, highest first (docs/COACH_BRAIN.md §2).
 * Safety lines must never be dropped by cooldowns or randomness.
 */
export const PRIORITIES = [
  'safety',
  'critical',
  'high',
  'normal',
  'ambient',
] as const;

export type Priority = (typeof PRIORITIES)[number];

/** Larger rank = more important. */
export function priorityRank(priority: Priority): number {
  return PRIORITIES.length - PRIORITIES.indexOf(priority);
}

/** True if a line with priority `a` may interrupt a line with priority `b`. */
export function canInterrupt(a: Priority, b: Priority): boolean {
  return priorityRank(a) > priorityRank(b);
}
