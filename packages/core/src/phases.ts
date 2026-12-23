import type { AngleCondition, PhaseDef } from './exercise';
import type { AngleValues } from './measures';

/** Whether a measured value breaks a condition; null: not measured. */
export function breaks(c: AngleCondition, angles: AngleValues): boolean | null {
  const v = angles[c.angle];
  if (v === undefined || Number.isNaN(v)) return null;
  return (
    (c.min !== undefined && v < c.min) || (c.max !== undefined && v > c.max)
  );
}

/**
 * Nothing measured in this frame speaks against the phase, and something it
 * needs was not measured: nobody can tell.
 */
export function phaseUnknown(phase: PhaseDef, angles: AngleValues): boolean {
  const all = phase.when.map((c) => breaks(c, angles));
  return all.includes(null) && !all.includes(true);
}

/** First phase whose conditions all hold, or null (between phases). */
export function classifyPhase(
  phases: readonly PhaseDef[],
  angles: AngleValues
): string | null {
  for (const phase of phases) {
    let ok = phase.when.length > 0;
    for (const c of phase.when) {
      const v = angles[c.angle];
      if (
        v === undefined ||
        Number.isNaN(v) ||
        (c.min !== undefined && v < c.min) ||
        (c.max !== undefined && v > c.max)
      ) {
        ok = false;
        break;
      }
    }
    if (ok) return phase.id;
  }
  return null;
}

/**
 * Accepts a new phase only after it has been observed continuously for
 * `minPhaseMs`. "Between phases" (null) never replaces an accepted phase:
 * the gap between thresholds acts as hysteresis.
 */
export class PhaseDebouncer {
  current: string | null = null;
  private candidate: string | null = null;
  private candidateSince = 0;

  constructor(private readonly minPhaseMs: number) {}

  /** Returns the new phase when it changes, otherwise null. */
  update(observed: string | null, t: number): string | null {
    if (observed === null || observed === this.current) {
      this.candidate = null;
      return null;
    }
    if (observed !== this.candidate) {
      this.candidate = observed;
      this.candidateSince = t;
    }
    if (t - this.candidateSince >= this.minPhaseMs) {
      this.current = observed;
      this.candidate = null;
      return observed;
    }
    return null;
  }

  reset(): void {
    this.current = null;
    this.candidate = null;
  }
}
