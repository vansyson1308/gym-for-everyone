/**
 * "Slowing down" within a set (docs/adr/0013-slowdown.md).
 *
 * Velocity-based training measures fatigue inside a set as the loss of
 * repetition velocity against the fastest rep of the set (Sánchez-Medina &
 * González-Badillo 2011; Pareja-Blanco et al. 2017 compare stopping at 20 %
 * vs 40 % loss). A phone camera gives no bar velocity, so the lifting
 * (concentric) phase is used as a velocity proxy: range covered divided by
 * the time it took. The rule is descriptive only ("đang chậm lại"): it never
 * diagnoses, never tells the person to stop and gives no medical advice.
 */
import type { RepRecord } from '@gfe/core';

/** Reps whose fastest one is the reference. */
export const SLOWDOWN_BASELINE_REPS = 3;
/** Velocity loss vs the fastest early rep that reads as slowing (VL20). */
export const SLOWDOWN_LOSS = 0.2;
/** The loss must hold on this many consecutive reps (one slow rep is noise). */
export const SLOWDOWN_CONSECUTIVE = 2;

export type RepVelocity = {
  index: number;
  /** Lifting (concentric) time, ms. */
  liftMs: number;
  /** Range covered per second of lifting, % of the ROM span per s. */
  velocity: number;
};

/**
 * Concentric time of a rep: the `up` phase of a 3-phase tempo (the return to
 * the start position, which is the lifting half for squats and push-ups),
 * otherwise half the rep.
 */
export function liftMs(rep: RepRecord): number {
  if (rep.tempo && rep.tempo.upMs > 0) return rep.tempo.upMs;
  return rep.durationMs / 2;
}

export function repVelocity(rep: RepRecord): RepVelocity {
  const lift = Math.max(1, liftMs(rep));
  const range = rep.romPct ?? 100;
  return { index: rep.index, liftMs: lift, velocity: range / (lift / 1000) };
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
 * before there are enough reps to compare (baseline + consecutive reps).
 */
export function slowdown(reps: readonly RepRecord[]): Slowdown | null {
  if (reps.length < SLOWDOWN_BASELINE_REPS + 1) return null;
  const v = reps.map(repVelocity);
  let best = v[0]!;
  for (const x of v.slice(0, SLOWDOWN_BASELINE_REPS)) {
    if (x.velocity > best.velocity) best = x;
  }
  const loss = (x: RepVelocity) => 1 - x.velocity / best.velocity;
  const tail = v.slice(SLOWDOWN_BASELINE_REPS).slice(-SLOWDOWN_CONSECUTIVE);
  const last = v[v.length - 1]!;
  const active =
    tail.length === SLOWDOWN_CONSECUTIVE &&
    tail.every((x) => loss(x) >= SLOWDOWN_LOSS);
  return {
    active,
    baselineLiftMs: best.liftMs,
    baselineIndex: best.index,
    currentLiftMs: last.liftMs,
    loss: Math.max(0, loss(last)),
  };
}
