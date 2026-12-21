/**
 * MVP checklist A6 (owner's decision after QC-R15): the shown count
 * includes reps the engine has not confirmed yet (ADR-0020); such a number
 * is drawn in another style than a confirmed one. Not after a take-back:
 * the number then is the confirmed count.
 */
import type { SessionState } from '@gfe/session';

export function isProvisional(r: SessionState['reps']): boolean {
  return r.held > 0 && r.withdrawn === null;
}
