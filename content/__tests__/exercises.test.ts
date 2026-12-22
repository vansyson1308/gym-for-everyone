/**
 * The committed ExerciseDef JSON driven through the TS core with synthetic
 * landmark sequences. Synthetic data checks that the definitions are
 * coherent (phases reachable, rules fire on the fault they describe); it is
 * not an accuracy measurement — that is `yarn eval:fixtures` on real video.
 */
import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine, type EngineEvent, type ExerciseDef } from '@gfe/core';
import {
  lerp,
  renderSequence,
  repProfile,
  sideBody,
  type BodyPoints,
} from '../../packages/core/src/synth';
import { squatFrames } from '../../packages/core/src/__tests__/helpers';

const DIR = path.resolve(__dirname, '../exercises');
const defs = new Map<string, ExerciseDef>(
  readdirSync(DIR)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .map((f) => {
      const def = JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));
      return [def.id, def as ExerciseDef];
    })
);
const def = (id: string) => structuredClone(defs.get(id)!);

function run(
  d: ExerciseDef,
  frames: ReturnType<typeof renderSequence>,
  opts: ConstructorParameters<typeof ExerciseEngine>[1] = {}
) {
  const engine = new ExerciseEngine(d, opts);
  const events: EngineEvent[] = [];
  for (const f of frames) events.push(...engine.process(f));
  return { engine, events };
}

const ofType = <T extends EngineEvent['type']>(es: EngineEvent[], type: T) =>
  es.filter((e): e is Extract<EngineEvent, { type: T }> => e.type === type);

/** Side-view push-up: straight body pivoting on the feet, hands fixed. */
const PUSHUP_SCALE = 0.7;
function pushupBody(k: number, sag = 0): BodyPoints {
  const ankle = { x: 0.06, y: 0.75 };
  const theta = lerp(65.9, 78.8, k);
  const len = 0.66 * PUSHUP_SCALE;
  const shoulderUpX = ankle.x + Math.sin((65.9 * Math.PI) / 180) * len;
  return sideBody({
    ankle,
    facing: 1,
    shin: theta,
    thigh: theta + sag,
    torso: theta - sag,
    wristTarget: { x: shoulderUpX, y: ankle.y },
    scale: PUSHUP_SCALE,
  });
}

function plankBody(sag: number): BodyPoints {
  return sideBody({
    ankle: { x: 0.08, y: 0.7 },
    facing: 1,
    shin: 80,
    thigh: 80 + sag,
    torso: 80 - sag,
    upperArm: 180,
    forearm: 90,
  });
}

describe('content exercises on synthetic motion', () => {
  it('every v1 definition builds an engine and survives a squat sequence', () => {
    const frames = squatFrames({ reps: 1 });
    for (const d of defs.values()) {
      if (d.catalog !== 'v1') continue;
      expect(() => run(d, frames)).not.toThrow();
    }
  });

  it('squat: counts clean reps, flags shallow ones and a forward lean', () => {
    const clean = run(def('squat'), squatFrames({ reps: 5, noise: 0.003 }));
    expect(clean.engine.summary().reps).toMatchObject({ total: 5, valid: 5 });

    const shallow = run(
      def('squat'),
      squatFrames({ reps: 3, bottomKnee: 112 })
    );
    expect(shallow.engine.summary().reps).toMatchObject({
      total: 3,
      partial: 3,
    });

    const lean = run(def('squat'), squatFrames({ reps: 2, bottomTorso: 78 }));
    const faults = ofType(lean.events, 'FORM_FAULT');
    expect(faults.map((f) => f.ruleId)).toContain('squat.torsoLean');
    expect(faults[0]!.cueConcept).toBe('chest-up');
  });

  it('lunge: the more bent knee drives the count', () => {
    const { engine } = run(def('lunge'), squatFrames({ reps: 4 }));
    expect(engine.summary().reps.total).toBe(4);
  });

  const pushupFrames = (sag: number) =>
    renderSequence(
      (t) => pushupBody(repProfile(t, 4, 2000, 600, 1000), sag),
      1000 + 4 * 2600 + 1500,
      { mirrorFarSide: 0.5 },
      { fps: 30, noise: 0.002, seed: 3 }
    );

  it('pushup: counts reps in a side view from the floor', () => {
    const { engine, events } = run(def('pushup'), pushupFrames(0));
    expect(ofType(events, 'POSTURE_OK')).toHaveLength(1);
    expect(engine.summary().reps).toMatchObject({ total: 4, valid: 4 });
    expect(ofType(events, 'FORM_FAULT')).toHaveLength(0);
  });

  it('pushup: counts by shoulder height, half-depth reps are partial', () => {
    // Counter v2 (ADR-0004): the side signal is the shoulder height above
    // the wrist relative to the arms-extended start.
    const pushup = def('pushup');
    expect(pushup.counter?.signals.side?.[0]?.measure).toBe('shoulderLift');
    const shallow = renderSequence(
      (t) => pushupBody(0.45 * repProfile(t, 4, 2000, 600, 1000)),
      1000 + 4 * 2600 + 1500,
      { mirrorFarSide: 0.5 },
      { fps: 30, noise: 0.002, seed: 3 }
    );
    expect(run(pushup, shallow).engine.summary().reps).toMatchObject({
      total: 4,
      valid: 0,
      partial: 4,
    });
  });

  it('pushup: sagging hips raise hips-up', () => {
    const { events } = run(def('pushup'), pushupFrames(22));
    const faults = ofType(events, 'FORM_FAULT');
    expect(faults.length).toBeGreaterThan(0);
    expect(new Set(faults.map((f) => f.ruleId))).toEqual(
      new Set(['pushup.hipSag'])
    );
  });

  it('pushup: piked hips are recorded but never announced (PREREG-R19 D1)', () => {
    const pushup = def('pushup');
    const rule = (id: string) => pushup.formRules.find((r) => r.id === id)!;
    expect(rule('pushup.hipPike').speak).toBe(false);
    // The sag rule keeps its voice.
    expect(rule('pushup.hipSag').speak).toBeUndefined();
    const { events, engine } = run(pushup, pushupFrames(-28));
    const faults = ofType(events, 'FORM_FAULT');
    // The rule still runs: the fault is in the events and in the reps.
    expect(faults.length).toBeGreaterThan(0);
    expect(new Set(faults.map((f) => f.ruleId))).toEqual(
      new Set(['pushup.hipPike'])
    );
    expect(faults.every((f) => f.announce === false)).toBe(true);
    const reps = ofType(events, 'REP_DONE').map((e) => e.rep);
    expect(
      reps.some((r) => r.faults.some((f) => f.ruleId === 'pushup.hipPike'))
    ).toBe(true);
    expect(engine.summary().reps.total).toBe(4);
    // With its voice (as before R19) the same frames announce it.
    const loud = def('pushup');
    delete loud.formRules.find((r) => r.id === 'pushup.hipPike')!.speak;
    expect(
      ofType(run(loud, pushupFrames(-28)).events, 'FORM_FAULT').some(
        (f) => f.announce
      )
    ).toBe(true);
  });

  it('plank: times the hold and stops it on a long, deep sag', () => {
    const steady = run(
      def('plank'),
      renderSequence(() => plankBody(0), 12000, { mirrorFarSide: 0.5 }),
      { targetHoldMs: 10000 }
    );
    expect(ofType(steady.events, 'HOLD_TARGET')).toHaveLength(1);
    expect(ofType(steady.events, 'FORM_FAULT')).toHaveLength(0);

    const sag = run(
      def('plank'),
      renderSequence(
        (t) => (t > 3000 && t < 7000 ? plankBody(30) : plankBody(0)),
        9000,
        { mirrorFarSide: 0.5 }
      )
    );
    const ids = ofType(sag.events, 'FORM_FAULT').map((f) => f.ruleId);
    expect(ids).toContain('plank.hipSag');
    expect(ids).toContain('plank.hipSagSevere');
    expect(ofType(sag.events, 'HOLD_BREAK').length).toBeGreaterThanOrEqual(1);
  });

  it('plank: piking is told apart from sagging', () => {
    const { events } = run(
      def('plank'),
      renderSequence((t) => (t > 2000 ? plankBody(-28) : plankBody(0)), 6000, {
        mirrorFarSide: 0.5,
      })
    );
    const ids = ofType(events, 'FORM_FAULT').map((f) => f.ruleId);
    expect(ids).toContain('plank.hipPike');
    expect(ids).not.toContain('plank.hipSag');
  });
});
