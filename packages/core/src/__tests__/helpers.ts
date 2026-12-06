import type { ExerciseDef } from '../exercise';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  sideBody,
  type BodyPoints,
} from '../synth';
import type { PoseFrame } from '../pose';

/** Minimal side-view squat used by unit tests (not the content definition). */
export function squatDef(overrides: Partial<ExerciseDef> = {}): ExerciseDef {
  return {
    id: 'squat',
    name: { vi: 'Squat', en: 'Squat' },
    catalog: 'v1',
    category: 'lower',
    level: 'beginner',
    equipment: ['none'],
    muscles: { primary: ['quadriceps'], secondary: [] },
    mode: 'rep',
    camera: {
      view: 'side',
      distanceM: 2.5,
      phoneHeight: 'waist',
      orientation: 'portrait',
    },
    postureGate: {
      family: 'standingUpright',
      minVisibility: 0.3,
      required: ['shoulder', 'hip', 'knee', 'ankle'],
    },
    angles: [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
      { id: 'hip', points: ['shoulder', 'hip', 'knee'] },
      {
        id: 'torsoLean',
        kind: 'tilt',
        points: ['hip', 'shoulder'],
        reference: 'vertical',
      },
    ],
    phases: [
      { id: 'up', when: [{ angle: 'knee', min: 155 }] },
      { id: 'down', when: [{ angle: 'knee', max: 120 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      {
        id: 'squat.torsoLean',
        type: 'angleRange',
        angle: 'torsoLean',
        max: 50,
        severity: 'warn',
        cueConcept: 'chest-up',
      },
    ],
    rom: { angle: 'knee', start: 175, target: 90, minPct: 80 },
    tempo: { minRepMs: 600 },
    defaults: { sets: 3, reps: 10, restSec: 60 },
    progressions: { easier: [], harder: [] },
    avoidIf: [],
    references: [],
    demoClip: null,
    requiresLandmarks: ['hip', 'knee', 'ankle'],
    ...overrides,
  };
}

export type SquatOptions = {
  reps: number;
  repMs?: number;
  restMs?: number;
  /** Knee angle at the bottom of each rep (default 85). */
  bottomKnee?: number | ((rep: number) => number);
  /** Torso lean at the bottom (default 35). */
  bottomTorso?: number;
  noise?: number;
  fps?: number;
  seed?: number;
  tailMs?: number;
  /** Standing still before the first rep (default 1000 ms). */
  leadMs?: number;
};

/** Squat body for a knee angle: shin forward, thigh back, torso leaning. */
export function squatBody(knee: number, torsoLean: number): BodyPoints {
  // knee angle = 180 - (shin - thigh); split the bend 1:2 between shin/thigh.
  const bend = 180 - knee;
  const shin = bend / 3;
  const thigh = shin - bend;
  return sideBody({
    ankle: { x: 0.28, y: 0.85 },
    facing: 1,
    shin,
    thigh,
    torso: torsoLean,
    upperArm: 150,
    forearm: 120,
  });
}

export function squatFrames(o: SquatOptions): PoseFrame[] {
  const repMs = o.repMs ?? 2000;
  const restMs = o.restMs ?? 600;
  const lead = o.leadMs ?? 1000;
  const total = lead + o.reps * (repMs + restMs) + (o.tailMs ?? 1500);
  return renderSequence(
    (t) => {
      const k = repProfile(t, o.reps, repMs, restMs, lead);
      const rep = Math.floor((t - lead) / (repMs + restMs));
      const bottom =
        typeof o.bottomKnee === 'function'
          ? o.bottomKnee(rep)
          : (o.bottomKnee ?? 85);
      return squatBody(lerp(178, bottom, k), lerp(5, o.bottomTorso ?? 35, k));
    },
    total,
    { mirrorFarSide: 0.5 },
    { fps: o.fps ?? 30, noise: o.noise ?? 0, seed: o.seed ?? 7 }
  );
}

/** Static front-view standing pose (for posture and rule tests). */
export function standingFront(
  spec: Parameters<typeof frontBody>[0] = {
    hip: { x: 0.28, y: 0.5 },
  }
) {
  return frontBody(spec);
}
