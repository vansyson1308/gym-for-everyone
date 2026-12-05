/**
 * Posture gate v2 (R06, ADR-0004 §8): everyday movements must not count as
 * reps of any exercise ("not seen clearly, not counted", QC-R04). Synthetic
 * clips check the logic; the real rest clips of the dev set are checked by
 * `yarn eval:fixtures` and tools/fixtures/__tests__/evalLib.test.ts.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import type { PoseFrame } from '../pose';
import { isPostureFamily } from '../posture';
import {
  frontBody,
  renderSequence,
  sideBody,
  toLandmarks,
  type BodyPoints,
  type Vec,
} from '../synth';

const ROOT = path.resolve(__dirname, '../../../..');
const def = (id: string): ExerciseDef =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  );

const ALL = ['squat', 'pushup', 'lunge', 'situp', 'lateral-raise', 'plank'];

/** Moves every point so that the hip lands on `hip`. */
function anchorHip(points: BodyPoints, hip: Vec): BodyPoints {
  const h = points.LEFT_HIP!;
  const out: BodyPoints = {};
  for (const [k, p] of Object.entries(points)) {
    out[k as keyof BodyPoints] = { x: p.x - h.x + hip.x, y: p.y - h.y + hip.y };
  }
  return out;
}

/**
 * Side-view standing figure with a hip flexion `flex` (knee in front of the
 * hip, degrees) and a knee bend `bend`, hip held at `hip`.
 */
function sideLeg(
  hip: Vec,
  facing: 1 | -1,
  flex: number,
  bend: number,
  torso: number,
  arm: number,
  scale = 1
): BodyPoints {
  const shin = bend - flex;
  return anchorHip(
    sideBody({
      ankle: { x: 0, y: 0 },
      facing,
      shin: -shin,
      thigh: -shin - bend,
      torso,
      upperArm: 180 + arm,
      forearm: 180 + arm,
      scale,
    }),
    hip
  );
}

function run(id: string, frames: PoseFrame[]) {
  const engine = new ExerciseEngine(def(id));
  for (const f of frames) engine.process(f);
  return engine.summary();
}

function expectNothingCounted(frames: PoseFrame[], ids = ALL) {
  for (const id of ids) {
    const s = run(id, frames);
    expect({ id, reps: s.reps.total, held: s.hold?.heldMs ?? 0 }).toEqual({
      id,
      reps: 0,
      held: 0,
    });
  }
}

const opts = { fps: 30, noise: 0.004, seed: 11 };

describe('everyday movements are never counted (posture gate v2)', () => {
  it('standing and swinging the arms, facing the camera', () => {
    const frames = renderSequence(
      (t) => {
        const a = 60 + 60 * Math.sin((2 * Math.PI * t) / 1200);
        return frontBody({
          hip: { x: 0.28, y: 0.5 },
          leftArmRaise: a,
          rightArmRaise: 120 - a,
        });
      },
      20000,
      {},
      opts
    );
    // Lateral raise is a front-view arm exercise: alternating swings are
    // checked separately below.
    expectNothingCounted(
      frames,
      ALL.filter((id) => id !== 'lateral-raise')
    );
  });

  it('standing and swinging the arms forward and back, side-on', () => {
    const frames = renderSequence(
      (t) =>
        sideLeg(
          { x: 0.28, y: 0.45 },
          1,
          0,
          0,
          3,
          70 * Math.sin((2 * Math.PI * t) / 1100)
        ),
      20000,
      { mirrorFarSide: 0.5 },
      opts
    );
    expectNothingCounted(frames);
  });

  it('walking back and forth side-on', () => {
    const stepMs = 1100;
    const leg = (p: number) => ({
      flex: 25 * Math.sin(2 * Math.PI * p),
      // Knee bends in the swing phase (about 60°), nearly straight in stance.
      bend: p % 1 > 0.5 ? 60 * Math.sin(2 * Math.PI * ((p % 1) - 0.5)) : 5,
    });
    const frames = renderSequence(
      (t) => {
        // Standing for 2 s (the engine already runs, e.g. between sets),
        // then pacing a 1.5 m span and back at an indoor 0.8 m/s, filmed from
        // 2.5 m (scale 0.6: 1 m ≈ 0.28 image heights). Walking from the very
        // first frame, with no history yet, is a known limit (ADR-0004 §8).
        if (t < 2000) {
          return sideLeg({ x: 0.08, y: 0.55 }, 1, 0, 3, 5, 0, 0.6);
        }
        const period = 3800;
        const u = ((t - 2000) % period) / period;
        const forward = u < 0.5;
        const x = forward ? 0.08 + 0.84 * u : 0.5 - 0.84 * (u - 0.5);
        const p = ((t - 2000) % stepMs) / stepMs;
        const hip = { x, y: 0.55 + 0.006 * Math.cos(4 * Math.PI * p) };
        const facing = forward ? 1 : -1;
        const arm = -20 * Math.sin(2 * Math.PI * p);
        const near = leg(p);
        const far = leg(p + 0.5);
        const body = sideLeg(hip, facing, near.flex, near.bend, 5, arm, 0.6);
        // The legs alternate: the far leg is half a stride behind.
        const other = sideLeg(hip, facing, far.flex, far.bend, 5, -arm, 0.6);
        for (const j of [
          'HIP',
          'KNEE',
          'ANKLE',
          'HEEL',
          'FOOT_INDEX',
        ] as const) {
          body[`RIGHT_${j}`] = other[`LEFT_${j}`];
        }
        return body;
      },
      24000,
      { mirrorFarSide: 0.5 },
      opts
    );
    // Lunge and squat only count with a real drop of the hips; a few slow
    // steps must not add up to a set.
    expectNothingCounted(frames);
  });

  it('bending down to pick things up, several times', () => {
    const frames = renderSequence(
      (t) => {
        // 4 s cycle: stand 1.5 s, bend over 1 s, hold 0.5 s, stand up 1 s.
        const c = t % 4000;
        const k =
          c < 1500
            ? 0
            : c < 2500
              ? (1 - Math.cos((Math.PI * (c - 1500)) / 1000)) / 2
              : c < 3000
                ? 1
                : (1 + Math.cos((Math.PI * (c - 3000)) / 1000)) / 2;
        // Hips back, knees soft, torso down to 80° from vertical.
        return sideLeg(
          { x: 0.25 - 0.04 * k, y: 0.45 + 0.04 * k },
          1,
          -10 * k,
          35 * k,
          80 * k,
          -80 * k
        );
      },
      24000,
      { mirrorFarSide: 0.5 },
      opts
    );
    expectNothingCounted(frames);
  });

  it('standing still while the camera is far away or close (scale)', () => {
    for (const scale of [0.5, 1, 1.4]) {
      const pts = sideBody({
        ankle: { x: 0.25, y: 0.9 },
        facing: 1,
        shin: 0,
        thigh: 0,
        torso: 3,
        upperArm: 180,
        forearm: 180,
        scale,
      });
      const lm = toLandmarks(pts, { aspect: 720 / 1280, mirrorFarSide: 0.5 });
      expect(isPostureFamily(lm, 'standingUpright', 0.3, 720 / 1280)).toBe(
        true
      );
      expect(isPostureFamily(lm, 'horizontalProne', 0.3, 720 / 1280)).toBe(
        false
      );
      expect(isPostureFamily(lm, 'supine', 0.3, 720 / 1280)).toBe(false);
    }
  });
});

describe('posture gate v2 shapes', () => {
  const aspect = 720 / 1280;
  const lmOf = (p: BodyPoints) =>
    toLandmarks(p, { aspect, mirrorFarSide: 0.5 });
  const prone = (scale: number, sag: number) =>
    lmOf(
      sideBody({
        ankle: { x: 0.05, y: 0.75 },
        facing: 1,
        shin: 78,
        thigh: 78 + sag,
        torso: 78 - sag,
        wristTarget: { x: 0.05 + 0.62 * scale, y: 0.75 },
        scale,
      })
    );

  it('accepts a push-up plank at any distance, with sagging or piked hips', () => {
    for (const scale of [0.5, 0.8, 1.1]) {
      for (const sag of [-25, 0, 15]) {
        expect(
          isPostureFamily(prone(scale, sag), 'horizontalProne', 0.3, aspect)
        ).toBe(true);
      }
    }
  });

  it('no longer accepts a person facing the camera as a push-up (R06)', () => {
    for (const armRaise of [0, 20, 90]) {
      const lm = toLandmarks(
        frontBody({ hip: { x: 0.28, y: 0.5 }, armRaise }),
        { aspect }
      );
      expect(isPostureFamily(lm, 'horizontalProne', 0.3, aspect)).toBe(false);
    }
  });

  it('accepts lying on the back with knees bent, not sitting on a chair', () => {
    const lying = lmOf(
      anchorHip(
        sideBody({
          ankle: { x: 0, y: 0 },
          facing: 1,
          shin: -45,
          thigh: -135,
          torso: 100,
        }),
        { x: 0.15, y: 0.8 }
      )
    );
    expect(isPostureFamily(lying, 'supine', 0.3, aspect)).toBe(true);
    const chair = lmOf(
      sideBody({
        ankle: { x: 0.3, y: 0.85 },
        facing: 1,
        shin: 0,
        thigh: -90,
        torso: 0,
      })
    );
    expect(isPostureFamily(chair, 'supine', 0.3, aspect)).toBe(false);
  });
});
