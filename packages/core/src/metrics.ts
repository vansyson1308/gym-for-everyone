/** Rep scoring and set summary (docs/SPEC.md §6, without energy and DTW). */
import type { Severity } from './exercise';

export type RepOutcome = 'valid' | 'partial' | 'rejected';

export type RepRecord = {
  index: number;
  /** Movement start (left the start phase) and end, ms. */
  startT: number;
  endT: number;
  /**
   * When the rep was (or, for the first rep of a set, would have been)
   * counted live: the cycle end, or the peak with `countAt: peak`.
   */
  countT: number;
  durationMs: number;
  outcome: RepOutcome;
  /** 0..100. */
  formScore: number;
  /** Range of motion reached vs target, % (null when the exercise has no ROM). */
  romPct: number | null;
  /** Extreme of the ROM angle reached in this rep. */
  romAngle: number | null;
  /** Lowering / bottom / lifting time for 3-phase sequences, ms. */
  tempo: { downMs: number; bottomMs: number; upMs: number } | null;
  /** ROM % per side when both sides were measurable. */
  romLeftPct: number | null;
  romRightPct: number | null;
  faults: Array<{ ruleId: string; severity: Severity }>;
  /** Slower than tempo.maxRepMs. */
  slow: boolean;
};

export const SEVERITY_PENALTY: Readonly<Record<Severity, number>> = {
  info: 0,
  warn: 15,
  danger: 40,
};

/** Points lost per % of missing range of motion. */
export const ROM_PENALTY_PER_PCT = 0.5;

export function scoreRep(
  faults: ReadonlyArray<{ severity: Severity }>,
  romPct: number | null
): number {
  let score = 100;
  for (const f of faults) score -= SEVERITY_PENALTY[f.severity];
  if (romPct !== null && romPct < 100) {
    score -= (100 - romPct) * ROM_PENALTY_PER_PCT;
  }
  return Math.round(Math.max(0, Math.min(100, score)));
}

export function repOutcome(
  faults: ReadonlyArray<{ severity: Severity }>,
  romPct: number | null,
  minRomPct: number | null
): RepOutcome {
  if (faults.some((f) => f.severity === 'danger')) return 'rejected';
  if (romPct !== null && minRomPct !== null && romPct < minRomPct) {
    return 'partial';
  }
  return 'valid';
}

/** ROM % reached: 0 at `start`, 100 at `target` (either direction). */
export function romPercent(start: number, target: number, reached: number) {
  const span = start - target;
  if (span === 0) return 100;
  return Math.max(0, Math.min(150, ((start - reached) / span) * 100));
}

function mean(xs: readonly number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((s, x) => s + x, 0) / xs.length;
}

function round1(x: number | null): number | null {
  return x === null ? null : Math.round(x * 10) / 10;
}

export type HoldStats = {
  heldMs: number;
  breaks: number;
  /** 0..100, 100 = perfectly still hips and shoulders. */
  stability: number | null;
};

export type SetSummary = {
  mode: 'rep' | 'hold';
  reps: {
    total: number;
    valid: number;
    partial: number;
    rejected: number;
  };
  avgFormScore: number | null;
  avgRomPct: number | null;
  tempo: { downMs: number; bottomMs: number; upMs: number } | null;
  avgRepMs: number | null;
  /** Time under tension, ms. */
  tutMs: number;
  /** |left - right| / max(left, right) of ROM, %. */
  balanceDiffPct: number | null;
  /** Tempo slowdown and score drop between the first and last third. */
  fatigue: {
    tempoChangePct: number;
    scoreChange: number;
    likely: boolean;
  } | null;
  faults: Array<{ ruleId: string; severity: Severity; count: number }>;
  hold: HoldStats | null;
};

export function summarize(
  mode: 'rep' | 'hold',
  reps: readonly RepRecord[],
  hold: HoldStats | null,
  holdFaults: ReadonlyArray<{ ruleId: string; severity: Severity }> = []
): SetSummary {
  const count = (o: RepOutcome) => reps.filter((r) => r.outcome === o).length;
  const tempos = reps.map((r) => r.tempo).filter((t) => t !== null);
  const roms = reps.map((r) => r.romPct).filter((x) => x !== null);

  const balance: number[] = [];
  for (const r of reps) {
    if (r.romLeftPct !== null && r.romRightPct !== null) {
      const m = Math.max(r.romLeftPct, r.romRightPct);
      if (m > 0)
        balance.push((Math.abs(r.romLeftPct - r.romRightPct) / m) * 100);
    }
  }

  let fatigue: SetSummary['fatigue'] = null;
  if (reps.length >= 4) {
    const third = Math.max(1, Math.floor(reps.length / 3));
    const first = reps.slice(0, third);
    const last = reps.slice(-third);
    const t0 = mean(first.map((r) => r.durationMs))!;
    const t1 = mean(last.map((r) => r.durationMs))!;
    const s0 = mean(first.map((r) => r.formScore))!;
    const s1 = mean(last.map((r) => r.formScore))!;
    const tempoChangePct = t0 > 0 ? ((t1 - t0) / t0) * 100 : 0;
    const scoreChange = s1 - s0;
    fatigue = {
      tempoChangePct: Math.round(tempoChangePct),
      scoreChange: Math.round(scoreChange),
      likely: tempoChangePct > 20 || scoreChange < -15,
    };
  }

  const faultCounts = new Map<string, { severity: Severity; count: number }>();
  const allFaults = [...reps.flatMap((r) => r.faults), ...holdFaults];
  for (const f of allFaults) {
    const c = faultCounts.get(f.ruleId);
    if (c) c.count += 1;
    else faultCounts.set(f.ruleId, { severity: f.severity, count: 1 });
  }

  return {
    mode,
    reps: {
      total: reps.length,
      valid: count('valid'),
      partial: count('partial'),
      rejected: count('rejected'),
    },
    avgFormScore: round1(mean(reps.map((r) => r.formScore))),
    avgRomPct: round1(mean(roms)),
    tempo:
      tempos.length === 0
        ? null
        : {
            downMs: Math.round(mean(tempos.map((t) => t.downMs))!),
            bottomMs: Math.round(mean(tempos.map((t) => t.bottomMs))!),
            upMs: Math.round(mean(tempos.map((t) => t.upMs))!),
          },
    avgRepMs: round1(mean(reps.map((r) => r.durationMs))),
    tutMs:
      mode === 'hold'
        ? (hold?.heldMs ?? 0)
        : reps.reduce((s, r) => s + r.durationMs, 0),
    balanceDiffPct: round1(mean(balance)),
    fatigue,
    faults: [...faultCounts.entries()]
      .map(([ruleId, c]) => ({ ruleId, ...c }))
      .sort((a, b) => b.count - a.count),
    hold,
  };
}

/** Running standard deviation (Welford). */
export class RunningStd {
  private n = 0;
  private m = 0;
  private s = 0;

  push(x: number): void {
    this.n += 1;
    const d = x - this.m;
    this.m += d / this.n;
    this.s += d * (x - this.m);
  }

  get count(): number {
    return this.n;
  }

  get std(): number {
    return this.n < 2 ? 0 : Math.sqrt(this.s / (this.n - 1));
  }

  reset(): void {
    this.n = 0;
    this.m = 0;
    this.s = 0;
  }
}
