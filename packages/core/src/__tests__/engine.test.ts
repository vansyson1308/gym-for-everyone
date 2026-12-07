import { describe, expect, it } from '@jest/globals';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import { lerp, renderSequence, repProfile, sideBody } from '../synth';
import { squatDef, squatFrames } from './helpers';

function run(def: ExerciseDef, frames: PoseFrame[]) {
  const engine = new ExerciseEngine(def);
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  return { engine, events };
}

const ofType = <T extends EngineEvent['type']>(
  events: EngineEvent[],
  type: T
) =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

describe('ExerciseEngine — reps', () => {
  it('counts clean synthetic squats exactly', () => {
    const { engine, events } = run(squatDef(), squatFrames({ reps: 5 }));
    const reps = ofType(events, 'REP_DONE');
    expect(reps).toHaveLength(5);
    expect(reps.every((r) => r.rep.outcome === 'valid')).toBe(true);
    expect(engine.snapshot().reps).toEqual({ total: 5, valid: 5, partial: 0 });
    expect(ofType(events, 'POSTURE_OK')).toHaveLength(1);
    const first = reps[0]!.rep;
    // Timed from leaving the 'up' zone to returning to it.
    expect(first.durationMs).toBeGreaterThan(1200);
    expect(first.durationMs).toBeLessThan(2300);
    expect(first.romPct).toBeGreaterThanOrEqual(95);
    expect(first.tempo!.downMs).toBeGreaterThan(400);
    expect(first.tempo!.upMs).toBeGreaterThan(400);
  });

  it('stays exact with landmark noise at 15 fps', () => {
    const { events } = run(
      squatDef(),
      squatFrames({ reps: 8, noise: 0.004, fps: 15, seed: 11 })
    );
    expect(ofType(events, 'REP_DONE')).toHaveLength(8);
  });

  it('marks shallow reps as partial range of motion', () => {
    const { engine } = run(
      squatDef(),
      squatFrames({ reps: 4, bottomKnee: (i) => (i % 2 === 0 ? 85 : 115) })
    );
    const s = engine.summary();
    expect(s.reps.total).toBe(4);
    expect(s.reps.partial).toBe(2);
    expect(s.reps.valid).toBe(2);
    const partial = engine.repRecords.find((r) => r.outcome === 'partial')!;
    expect(partial.romPct).toBeLessThan(80);
    expect(partial.formScore).toBeLessThan(100);
  });

  it('ignores movements that never reach the bottom threshold', () => {
    const { events } = run(
      squatDef(),
      squatFrames({ reps: 3, bottomKnee: 140 })
    );
    expect(ofType(events, 'REP_DONE')).toHaveLength(0);
  });

  it('drops reps faster than tempo.minRepMs', () => {
    const def = squatDef({ tempo: { minRepMs: 1500 } });
    const { events } = run(def, squatFrames({ reps: 3, repMs: 900 }));
    expect(ofType(events, 'REP_DONE')).toHaveLength(0);
  });

  it('records a warn fault inside the rep and lowers its score', () => {
    const { engine, events } = run(
      squatDef(),
      squatFrames({ reps: 2, bottomTorso: 70 })
    );
    const faults = ofType(events, 'FORM_FAULT');
    expect(faults.length).toBeGreaterThanOrEqual(1);
    expect(faults[0]).toMatchObject({
      ruleId: 'squat.torsoLean',
      severity: 'warn',
      cueConcept: 'chest-up',
    });
    const rep = engine.repRecords[0]!;
    expect(rep.faults).toEqual([
      { ruleId: 'squat.torsoLean', severity: 'warn' },
    ]);
    expect(rep.formScore).toBeLessThanOrEqual(85);
    expect(rep.outcome).toBe('valid');
  });

  it('rejects reps with a danger fault', () => {
    const def = squatDef();
    def.formRules = [{ ...def.formRules[0]!, severity: 'danger' }];
    const { engine } = run(def, squatFrames({ reps: 2, bottomTorso: 70 }));
    expect(engine.summary().reps.rejected).toBe(2);
  });

  it('reports pose loss and recovery', () => {
    const frames = squatFrames({ reps: 1 });
    const engine = new ExerciseEngine(squatDef());
    const events: EngineEvent[] = [];
    frames.slice(0, 60).forEach((f) => events.push(...engine.process(f)));
    for (let t = 2000; t <= 3300; t += 33)
      events.push(...engine.process(null, t));
    events.push(...engine.process({ ...frames[0]!, t: 3400 }));
    expect(ofType(events, 'POSE_LOST')).toHaveLength(1);
    expect(ofType(events, 'POSE_FOUND')).toHaveLength(1);
    expect(ofType(events, 'POSTURE_LOST')).toHaveLength(1);
    expect(engine.snapshot().pose).toBe('ok');
  });

  it('does not count while out of the required posture', () => {
    // Lying down: the standing gate never opens, so knee bends are ignored.
    const frames = renderSequence(
      (t) => {
        const k = repProfile(t, 3, 2000, 500);
        return sideBody({
          ankle: { x: 0.1, y: 0.8 },
          facing: 1,
          shin: lerp(85, 40, k),
          thigh: lerp(85, 130, k),
          torso: 90,
        });
      },
      9000,
      { mirrorFarSide: 0.5 }
    );
    const { events } = run(squatDef(), frames);
    expect(ofType(events, 'POSTURE_OK')).toHaveLength(0);
    expect(ofType(events, 'REP_DONE')).toHaveLength(0);
  });

  it('summarizes tempo, TUT, fatigue and balance', () => {
    const { engine } = run(
      squatDef(),
      squatFrames({ reps: 6, repMs: 1800, restMs: 400, noise: 0.002 })
    );
    const s = engine.summary();
    expect(s.mode).toBe('rep');
    expect(s.reps.total).toBe(6);
    expect(s.tempo).not.toBeNull();
    expect(s.tutMs).toBeGreaterThan(6 * 1200);
    expect(s.fatigue).not.toBeNull();
    expect(s.fatigue!.likely).toBe(false);
    // The far side is a copy of the near side, so both sides match.
    expect(s.balanceDiffPct).not.toBeNull();
    expect(s.balanceDiffPct!).toBeLessThan(5);
  });

  it('resets to a clean state', () => {
    const { engine } = run(squatDef(), squatFrames({ reps: 2 }));
    engine.reset();
    expect(engine.snapshot()).toMatchObject({
      pose: 'unknown',
      posture: 'unknown',
      phase: null,
      reps: { total: 0, valid: 0 },
    });
  });
});

function plankDef(): ExerciseDef {
  return {
    ...squatDef(),
    id: 'plank',
    mode: 'hold',
    postureGate: {
      family: 'horizontalProne',
      minVisibility: 0.3,
      required: ['shoulder', 'hip', 'ankle'],
    },
    angles: [{ id: 'body', points: ['shoulder', 'hip', 'ankle'] }],
    phases: [{ id: 'hold', when: [{ angle: 'body', min: 160 }] }],
    repSequence: [],
    formRules: [
      {
        id: 'plank.hipSag',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 12,
        direction: 'below',
        severity: 'warn',
        cueConcept: 'hips-up',
      },
    ],
    rom: undefined,
    defaults: { sets: 2, holdSec: 8, restSec: 30 },
    hold: { graceMs: 700 },
  };
}

/** Side-view plank; `sag` bends the hips down (degrees). */
function plankBody(sag: number) {
  return sideBody({
    ankle: { x: 0.08, y: 0.7 },
    facing: 1,
    shin: 80,
    thigh: 80 + sag,
    torso: 80 - sag,
    wristTarget: undefined,
    upperArm: 180,
    forearm: 90,
    // Toes down on the floor, below the ankle (the forearms rest lower
    // than the ankles): needed by the plank hip-clearance check.
    foot: 180,
  });
}

describe('ExerciseEngine — holds', () => {
  it('times a steady hold and fires HOLD_TARGET', () => {
    const frames = renderSequence(() => plankBody(0), 10000, {
      mirrorFarSide: 0.5,
    });
    const { engine, events } = run(plankDef(), frames);
    const stats = engine.summary().hold!;
    expect(stats.heldMs).toBeGreaterThan(9000);
    expect(stats.heldMs).toBeLessThanOrEqual(10000);
    expect(stats.breaks).toBe(0);
    expect(stats.stability).toBeGreaterThan(95);
    expect(ofType(events, 'HOLD_START')).toHaveLength(1);
    expect(ofType(events, 'HOLD_TARGET')).toHaveLength(1);
  });

  it('times the hold only once armed (ADR-0009)', () => {
    const frames = renderSequence(() => plankBody(0), 10000, {
      mirrorFarSide: 0.5,
    });
    const engine = new ExerciseEngine(plankDef(), { armed: false });
    for (const f of frames) {
      if (!engine.armed && f.t >= 4000) engine.arm();
      engine.process(f);
    }
    const held = engine.summary().hold!.heldMs;
    expect(held).toBeGreaterThan(5000);
    expect(held).toBeLessThanOrEqual(6000);
  });

  it('breaks the hold when the position is lost longer than the grace', () => {
    const frames = renderSequence(
      (t) => (t > 3000 && t < 5000 ? plankBody(40) : plankBody(0)),
      8000,
      { mirrorFarSide: 0.5 }
    );
    const { engine, events } = run(plankDef(), frames);
    expect(ofType(events, 'HOLD_BREAK')).toHaveLength(1);
    expect(ofType(events, 'HOLD_START')).toHaveLength(2);
    expect(ofType(events, 'FORM_FAULT')[0]?.ruleId).toBe('plank.hipSag');
    const held = engine.summary().hold!.heldMs;
    expect(held).toBeGreaterThan(4500);
    expect(held).toBeLessThan(6500);
    expect(engine.summary().faults[0]?.ruleId).toBe('plank.hipSag');
  });

  it('keeps the hold through a short glitch', () => {
    const frames = renderSequence(
      (t) => (t > 3000 && t < 3300 ? plankBody(40) : plankBody(0)),
      6000,
      { mirrorFarSide: 0.5 }
    );
    const { events } = run(plankDef(), frames);
    expect(ofType(events, 'HOLD_BREAK')).toHaveLength(0);
  });
});
