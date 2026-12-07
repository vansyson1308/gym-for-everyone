import { describe, expect, it } from '@jest/globals';
import { checkExerciseDef } from '../checkExercise';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  sideBody,
  SEGMENTS,
} from '../synth';
import { squatBody, squatDef } from './helpers';

/** Squat with counter v2: knee from the side, hip height from the front. */
function squatV2(): ExerciseDef {
  const base = squatDef();
  return {
    ...base,
    camera: { ...base.camera, altViews: ['front'] },
    angles: [
      ...base.angles,
      { id: 'hipHeight', kind: 'height', points: ['mid_ankle', 'mid_hip'] },
      {
        id: 'torsoShin',
        kind: 'tiltDiff',
        points: ['hip', 'shoulder', 'ankle', 'knee'],
        reference: 'vertical',
      },
    ],
    counter: {
      signals: {
        side: [
          {
            measure: 'knee',
            direction: 'decrease',
            minAmplitude: 45,
            rom: { start: 175, target: 90, minPct: 80 },
          },
          {
            measure: 'hipHeight',
            direction: 'decrease',
            scale: 'rest',
            minAmplitude: 0.08,
          },
        ],
        front: [
          {
            measure: 'hipHeight',
            direction: 'decrease',
            scale: 'rest',
            minAmplitude: 0.08,
            rom: { start: 1, target: 0.5, minPct: 80 },
          },
        ],
      },
    },
    formRules: [
      {
        id: 'squat.torsoLean',
        type: 'angleRange',
        angle: 'torsoShin',
        max: 25,
        severity: 'warn',
        cueConcept: 'chest-up',
        phases: ['down'],
        inZone: true,
      },
      {
        id: 'squat.heelsLifting',
        type: 'relativeOffset',
        from: 'foot_index',
        to: 'heel',
        axis: 'y',
        normalizeBy: 'torso',
        min: -0.08,
        baseline: 'rest',
        view: 'side',
        severity: 'info',
        cueConcept: 'heels-down',
      },
    ],
    tempo: { minRepMs: 400 },
  };
}

/** Front-view squat body: `k` = 0 standing, 1 at the bottom. */
function frontSquat(k: number, depth = 1) {
  const ankleY = 0.85;
  // Thigh tilts towards horizontal (depth 1 = parallel), shin forward:
  // projected drops shrink. Depth 1 → hip at ~44% of the standing height.
  const thighDrop = SEGMENTS.thigh * lerp(1, 1 - depth, k);
  const shinDrop = SEGMENTS.shin * lerp(1, 0.9, k);
  return frontBody({
    hip: { x: 0.28, y: ankleY - thighDrop - shinDrop },
    thighDrop,
    shinDrop,
    kneeSpread: lerp(0.06, 0.09, k),
  });
}

function frames(
  pose: (t: number) => ReturnType<typeof frontBody>,
  ms: number,
  mirror = false
): PoseFrame[] {
  return renderSequence(
    pose,
    ms,
    { mirrorFarSide: mirror ? 0.5 : null },
    { fps: 30, noise: 0.002, seed: 5 }
  );
}

function run(def: ExerciseDef, fs: PoseFrame[]) {
  const engine = new ExerciseEngine(def);
  const events: EngineEvent[] = [];
  for (const f of fs) events.push(...engine.process(f));
  return { engine, events };
}

const ofType = <T extends EngineEvent['type']>(
  events: EngineEvent[],
  type: T
): Array<Extract<EngineEvent, { type: T }>> =>
  events.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

describe('counter v2 in the engine', () => {
  it('the test definition is valid', () => {
    expect(checkExerciseDef(squatV2())).toEqual([]);
  });

  it('counts front-view squats by hip height, without VIEW_MISMATCH', () => {
    const fs = frames(
      (t) => frontSquat(repProfile(t, 6, 1600, 300, 1500)),
      1500 + 6 * 1900 + 1500
    );
    const { engine, events } = run(squatV2(), fs);
    expect(ofType(events, 'VIEW_MISMATCH')).toHaveLength(0);
    expect(ofType(events, 'REP_DONE')).toHaveLength(6);
    expect(engine.snapshot().view).toBe('front');
    const reps = engine.repRecords;
    // Bottom at ~44% of the standing hip height: valid depth.
    expect(reps.every((r) => r.outcome === 'valid')).toBe(true);
  });

  it('grades shallow front squats partial and reports them in the snapshot', () => {
    const fs = frames(
      (t) => frontSquat(repProfile(t, 4, 1600, 300, 1500), 0.25),
      1500 + 4 * 1900 + 1500
    );
    const { engine } = run(squatV2(), fs);
    expect(engine.snapshot().reps).toEqual({ total: 4, valid: 0, partial: 4 });
  });

  it('keeps counting when the person turns from side to front (one rep lost)', () => {
    const side = (t: number) =>
      squatBody(lerp(178, 85, repProfile(t, 4, 1600, 300, 1000)), 10);
    const frontStart = 1000 + 4 * 1900 + 800;
    const fs = frames(
      (t) =>
        t < frontStart
          ? side(t)
          : frontSquat(repProfile(t - frontStart, 4, 1600, 300, 2500)),
      frontStart + 2500 + 4 * 1900 + 1500,
      true
    );
    const { engine, events } = run(squatV2(), fs);
    const reps = ofType(events, 'REP_DONE');
    // Side: 4. Front: the set stays active, the first front rep is counted
    // once the hip-height signal has its rest value (no rep lost here
    // because the switch happens while standing).
    expect(reps.length).toBeGreaterThanOrEqual(7);
    expect(reps.length).toBeLessThanOrEqual(8);
    expect(engine.snapshot().view).toBe('front');
    expect(ofType(events, 'VIEW_MISMATCH')).toHaveLength(0);
  });

  it('falls back to hip height when the knee is not visible', () => {
    const fs = frames(
      (t) => {
        const body = squatBody(
          lerp(178, 85, repProfile(t, 5, 1600, 300, 1000)),
          10
        );
        return body;
      },
      1000 + 5 * 1900 + 1500,
      true
    ).map((f) => {
      // Knees hidden (e.g. behind a table): the knee angle is NaN.
      const lm = f.lm.map((p, i) =>
        i === 25 || i === 26 ? { ...p, v: 0 } : p
      );
      return { ...f, lm };
    });
    const def = squatV2();
    def.postureGate = { ...def.postureGate, required: ['shoulder', 'hip'] };
    const { engine } = run(def, fs);
    expect(Number.isNaN(engine.snapshot().angles.knee!)).toBe(true);
    expect(engine.snapshot().reps.total).toBe(5);
  });

  it('flags heels lifting only against the person’s own standing baseline', () => {
    // Heels already "high" in the image while standing (camera tilt): with
    // the baseline, no fault; a real lift during the reps fires.
    const pose = (t: number, lift: number) => {
      const k = repProfile(t, 4, 1600, 300, 1500);
      const body = squatBody(lerp(178, 85, k), 10);
      const toe = body.LEFT_FOOT_INDEX!;
      const heelY = toe.y - 0.02 - lift * k;
      return { ...body, LEFT_HEEL: { x: toe.x - 0.06, y: heelY } };
    };
    const total = 1500 + 4 * 1900 + 1000;
    const still = run(
      squatV2(),
      frames((t) => pose(t, 0), total, true)
    );
    expect(
      ofType(still.events, 'FORM_FAULT').filter(
        (e) => e.ruleId === 'squat.heelsLifting'
      )
    ).toHaveLength(0);
    const lifted = run(
      squatV2(),
      frames((t) => pose(t, 0.05), total, true)
    );
    expect(
      ofType(lifted.events, 'FORM_FAULT').filter(
        (e) => e.ruleId === 'squat.heelsLifting'
      ).length
    ).toBeGreaterThan(0);
    // Without a still standing moment there is no baseline: rule off.
    const noRest = run(
      squatV2(),
      frames((t) => pose(t + 1500, 0.05), total - 1500, true)
    );
    expect(
      ofType(noRest.events, 'FORM_FAULT').filter(
        (e) => e.ruleId === 'squat.heelsLifting'
      )
    ).toHaveLength(0);
  });

  it('checks torso vs shin only at the bottom (inZone from the counter)', () => {
    const lean = (torso: number) =>
      frames(
        (t) => {
          const k = repProfile(t, 4, 1600, 300, 1000);
          return squatBody(lerp(178, 85, k), lerp(5, torso, k));
        },
        1000 + 4 * 1900 + 1000,
        true
      );
    const parallel = run(squatV2(), lean(35));
    expect(ofType(parallel.events, 'FORM_FAULT')).toHaveLength(0);
    const folded = run(squatV2(), lean(75));
    const faults = ofType(folded.events, 'FORM_FAULT');
    expect(faults.length).toBeGreaterThan(0);
    expect(faults.every((f) => f.ruleId === 'squat.torsoLean')).toBe(true);
    expect(folded.engine.repRecords[2]!.faults[0]?.ruleId).toBe(
      'squat.torsoLean'
    );
    const phases = ofType(folded.events, 'PHASE').map((e) => e.phase);
    expect(phases.slice(0, 3)).toEqual(['up', 'down', 'up']);
  });

  it('abandons the set after a long posture loss', () => {
    const squats = (t: number) =>
      squatBody(lerp(178, 85, repProfile(t, 3, 1600, 300, 1000)), 10);
    const gapStart = 1000 + 3 * 1900 + 500;
    const fs = frames(
      (t) => (t >= gapStart && t < gapStart + 4000 ? null! : squats(t)),
      gapStart + 6000,
      true
    );
    const { engine, events } = run(squatV2(), fs);
    expect(ofType(events, 'REP_DONE')).toHaveLength(3);
    expect(
      (engine as unknown as { counter: { active: boolean } }).counter.active
    ).toBe(false);
    engine.reset();
    expect(engine.snapshot().reps.total).toBe(0);
  });
});

describe('plank hold needs the knees off the floor', () => {
  const plank = (lying: boolean) =>
    sideBody({
      ankle: { x: 0.08, y: 0.7 },
      facing: 1,
      // Lying prone on the forearms: knees on the floor (knee joint about
      // a knee-thickness above the toe line), chest propped up.
      shin: lying ? 104 : 80,
      thigh: lying ? 90 : 80,
      torso: lying ? 72 : 80,
      upperArm: 180,
      forearm: 90,
      foot: 180,
    });

  const def = (): ExerciseDef => ({
    ...squatDef(),
    id: 'plank',
    mode: 'hold',
    postureGate: {
      family: 'horizontalProne',
      minVisibility: 0.3,
      required: ['shoulder', 'hip', 'ankle'],
    },
    angles: [
      { id: 'body', points: ['shoulder', 'hip', 'ankle'] },
      {
        id: 'kneeClearance',
        kind: 'clearance',
        points: ['knee', 'elbow', 'wrist', 'foot_index'],
      },
    ],
    phases: [
      {
        id: 'hold',
        when: [
          { angle: 'body', min: 145 },
          { angle: 'kneeClearance', min: 0.055 },
        ],
      },
    ],
    repSequence: [],
    formRules: [],
    rom: undefined,
    defaults: { sets: 2, holdSec: 30, restSec: 30 },
    hold: { graceMs: 700 },
  });

  it('does not time lying prone on the forearms, times the plank', () => {
    const fs = renderSequence(
      (t) => plank(t < 4000),
      9000,
      { mirrorFarSide: 0.5 },
      { fps: 30, seed: 2 }
    );
    const { engine, events } = run(def(), fs);
    const held = engine.summary().hold!.heldMs;
    expect(held).toBeGreaterThan(4500);
    expect(held).toBeLessThan(5100);
    expect(ofType(events, 'HOLD_START')[0]!.t).toBeGreaterThanOrEqual(4000);
    expect(engine.snapshot().angles.kneeClearance).toBeGreaterThan(0.055);
  });
});

describe('armed state in the engine (ADR-0009)', () => {
  const squats = () =>
    frames(
      (t) => frontSquat(repProfile(t, 6, 1600, 300, 1500)),
      1500 + 6 * 1900 + 1500
    );

  it('built disarmed, counts nothing until arm()', () => {
    const engine = new ExerciseEngine(squatV2(), { armed: false });
    const events: EngineEvent[] = [];
    for (const f of squats()) events.push(...engine.process(f));
    expect(ofType(events, 'REP_DONE')).toHaveLength(0);
    expect(engine.snapshot().armed).toBe(false);
    // Posture and view are still followed while disarmed.
    expect(ofType(events, 'POSTURE_OK').length).toBeGreaterThan(0);
  });

  it('counts the reps that start after the "go", numbered from 1', () => {
    const engine = new ExerciseEngine(squatV2(), { armed: false });
    const events: EngineEvent[] = [];
    // Reps start at 1500 + 1900 i ms; "go" at 4500 ms (during rep 2).
    for (const f of squats()) {
      if (!engine.armed && f.t >= 4500) engine.arm(f.t);
      events.push(...engine.process(f));
    }
    const reps = ofType(events, 'REP_DONE').map((e) => e.rep);
    expect(reps.map((r) => r.index)).toEqual([1, 2, 3, 4]);
    expect(reps.every((r) => r.startT >= 4500)).toBe(true);
    expect(engine.snapshot().reps.total).toBe(4);
  });

  it('disarm() keeps counted reps and stops counting', () => {
    const engine = new ExerciseEngine(squatV2());
    const events: EngineEvent[] = [];
    for (const f of squats()) {
      if (engine.armed && f.t >= 1500 + 3 * 1900) engine.disarm();
      events.push(...engine.process(f));
    }
    expect(ofType(events, 'REP_DONE')).toHaveLength(3);
    expect(engine.snapshot().reps.total).toBe(3);
    engine.reset();
    expect(engine.armed).toBe(true);
  });
});
