import { describe, expect, it } from '@jest/globals';
import { checkExerciseDef } from '../checkExercise';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import { lerp, renderSequence, repProfile } from '../synth';
import { squatBody, squatDef, squatFrames } from './helpers';

/**
 * A squat-shaped movement described as "rest → peak → rest", so that the
 * peak phase (`repSequence[1]`) is the bottom of each synthetic squat.
 */
function peakDef(overrides: Partial<ExerciseDef> = {}): ExerciseDef {
  return squatDef({
    phases: [
      { id: 'rest', when: [{ angle: 'knee', min: 155 }] },
      { id: 'peak', when: [{ angle: 'knee', max: 120 }] },
    ],
    repSequence: ['rest', 'peak', 'rest'],
    countAt: 'peak',
    ...overrides,
  });
}

function run(def: ExerciseDef, frames: PoseFrame[]) {
  const engine = new ExerciseEngine(def);
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  const reps = events.filter(
    (e): e is Extract<EngineEvent, { type: 'REP_DONE' }> =>
      e.type === 'REP_DONE'
  );
  return { engine, reps };
}

/** `reps` full squats, then one more descent that stays at the bottom. */
function stopAtPeakFrames(reps: number): PoseFrame[] {
  const repMs = 2000;
  const restMs = 600;
  const lead = 1000;
  const fullEnd = lead + reps * (repMs + restMs);
  return renderSequence(
    (t) => {
      const k =
        t < fullEnd
          ? repProfile(t, reps, repMs, restMs, lead)
          : Math.min(1, (t - fullEnd) / 1000);
      return squatBody(lerp(178, 85, k), lerp(5, 35, k));
    },
    fullEnd + 3000,
    { mirrorFarSide: 0.5 },
    { fps: 30, seed: 3 }
  );
}

describe('countAt', () => {
  it('defaults to cycleEnd: one REP_DONE when the cycle closes', () => {
    const { reps } = run(squatDef(), squatFrames({ reps: 3 }));
    expect(reps).toHaveLength(3);
    for (const r of reps) expect(r.t).toBe(r.rep.endT);
  });

  it('peak: counts each rep when the peak phase is reached', () => {
    const frames = squatFrames({ reps: 4 });
    const end = run(peakDef({ countAt: 'cycleEnd' }), frames).reps;
    const { engine, reps: peak } = run(peakDef(), frames);
    expect(peak).toHaveLength(4);
    expect(end).toHaveLength(4);
    peak.forEach((r, i) => {
      // Counted at the bottom of the squat, well before the way back up.
      expect(end[i]!.t - r.t).toBeGreaterThan(500);
      expect(r.rep.index).toBe(i + 1);
    });
    // The record is completed with the way back once the cycle closes.
    const rec = engine.repRecords[0]!;
    expect(rec.endT).toBe(end[0]!.t);
    expect(rec.durationMs).toBe(end[0]!.rep.durationMs);
    expect(rec.tempo!.upMs).toBeGreaterThan(300);
    expect(engine.snapshot().reps.total).toBe(4);
  });

  it('peak: keeps the last rep when the person stops at the peak', () => {
    const frames = stopAtPeakFrames(2);
    expect(run(peakDef({ countAt: 'cycleEnd' }), frames).reps).toHaveLength(2);
    const { reps, engine } = run(peakDef(), frames);
    expect(reps).toHaveLength(3);
    expect(engine.summary().reps.total).toBe(3);
  });

  it('peak: the next rep still needs the way back', () => {
    // Bobbing around the bottom never returns to rest: one rep only.
    const frames = renderSequence(
      (t) => {
        const k = t < 1000 ? 0 : t < 2000 ? (t - 1000) / 1000 : 1;
        const bob = t > 2000 ? 15 * Math.sin((t - 2000) / 300) : 0;
        return squatBody(lerp(178, 85, k) + Math.max(0, bob), 30);
      },
      8000,
      { mirrorFarSide: 0.5 },
      { fps: 30, seed: 5 }
    );
    expect(run(peakDef(), frames).reps).toHaveLength(1);
  });

  it('peak: rejects a peak reached faster than a quarter of minRepMs', () => {
    const frames = squatFrames({ reps: 3, repMs: 1200 });
    expect(run(peakDef(), frames).reps).toHaveLength(3);
    const strict = peakDef({ tempo: { minRepMs: 4000 } });
    expect(run(strict, frames).reps).toHaveLength(0);
  });

  it('is checked against the definition', () => {
    expect(checkExerciseDef(peakDef())).toEqual([]);
    const short = peakDef({ repSequence: ['rest', 'peak'] });
    expect(checkExerciseDef(short).join('\n')).toMatch(/at least 3 phases/);
    const hold = squatDef({
      mode: 'hold',
      phases: [{ id: 'hold', when: [{ angle: 'knee', max: 120 }] }],
      repSequence: [],
      countAt: 'peak',
      defaults: { sets: 1, holdSec: 30, restSec: 30 },
    });
    expect(checkExerciseDef(hold).join('\n')).toMatch(/must not have countAt/);
  });
});
