/**
 * "Slowing down" within a set (docs/adr/0013-slowdown.md).
 *
 * Velocity-based training measures fatigue inside a set as the loss of
 * repetition velocity against the fastest rep of the set (Sánchez-Medina &
 * González-Badillo 2011; Pareja-Blanco et al. 2017 compare stopping at 20 %
 * vs 40 % loss). A phone camera gives no bar velocity; over the same range a
 * velocity loss is a longer lifting (concentric) time, so the rule compares
 * lifting times: 20 % velocity loss = 1.25 × the time. Range is left out on
 * purpose: a shallower rep already has its own correction (ROM), and the 2-D
 * range of a body-weight rep is noisier than its timing. The rule is
 * descriptive only ("đang chậm lại"): it never diagnoses, never tells the
 * person to stop and gives no medical advice.
 */
import type { RepRecord } from '@gfe/core';

/** Reps whose fastest one is the reference. */
export const SLOWDOWN_BASELINE_REPS = 3;
/** Velocity loss vs the fastest early rep that reads as slowing (VL20). */
export const SLOWDOWN_LOSS = 0.2;
/** The loss must hold on this many consecutive reps (one slow rep is noise). */
export const SLOWDOWN_CONSECUTIVE = 2;
/**
 * Timing resolution: phase boundaries move by a frame or two (33–67 ms at
 * 30 fps), which on a 0.3 s lift is already 10–20 %. A slowdown must also
 * be at least this much longer than the reference, ms (3 frames at 30 fps).
 */
export const SLOWDOWN_MIN_EXTRA_MS = 100;

/**
 * Concentric time of a rep: the `up` phase of a 3-phase tempo (the return to
 * the start position, which is the lifting half for squats and push-ups),
 * otherwise half the rep.
 */
export function liftMs(rep: RepRecord): number {
  if (rep.tempo && rep.tempo.upMs > 0) return rep.tempo.upMs;
  return rep.durationMs / 2;
}

/** Velocity loss of a lift time vs the reference (same range): 1 − ref/t. */
export function velocityLoss(lift: number, refLift: number): number {
  return lift > 0 ? 1 - refLift / lift : 0;
}

export type Slowdown = {
  /** True when the last SLOWDOWN_CONSECUTIVE reps all lost ≥ the limit. */
  active: boolean;
  /** Fastest early rep: lifting time, ms, and which rep it was. */
  baselineLiftMs: number;
  baselineIndex: number;
  /** The last rep's lifting time, ms, and velocity loss (0..1). */
  currentLiftMs: number;
  loss: number;
};

/**
 * Slowdown after the last rep of `reps` (confirmed reps, in order), or null
 * before there are enough reps to compare (baseline + one rep).
 */
export function slowdown(reps: readonly RepRecord[]): Slowdown | null {
  if (reps.length < SLOWDOWN_BASELINE_REPS + 1) return null;
  const lifts = reps.map((r) => Math.max(1, liftMs(r)));
  let bestI = 0;
  for (let i = 1; i < SLOWDOWN_BASELINE_REPS; i++) {
    if (lifts[i]! < lifts[bestI]!) bestI = i;
  }
  const ref = lifts[bestI]!;
  const slow = (t: number) =>
    velocityLoss(t, ref) >= SLOWDOWN_LOSS && t - ref >= SLOWDOWN_MIN_EXTRA_MS;
  const tail = lifts.slice(SLOWDOWN_BASELINE_REPS).slice(-SLOWDOWN_CONSECUTIVE);
  const last = lifts[lifts.length - 1]!;
  return {
    active: tail.length === SLOWDOWN_CONSECUTIVE && tail.every(slow),
    baselineLiftMs: ref,
    baselineIndex: reps[bestI]!.index,
    currentLiftMs: last,
    loss: Math.max(0, velocityLoss(last, ref)),
  };
}
