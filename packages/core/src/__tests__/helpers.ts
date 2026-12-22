import type { ExerciseDef } from '../exercise';
import {
  frontBody,
  lerp,
  renderSequence,
  repProfile,
  SEGMENTS,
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

/**
 * Front-view squat at depth `k` (0 standing, 1 thighs pointing at the
 * camera): the hips come down over fixed ankles.
 */
export function frontSquatBody(k: number): BodyPoints {
  const thighDrop = SEGMENTS.thigh * (1 - k);
  const shinDrop = SEGMENTS.shin * lerp(1, 0.9, k);
  return frontBody({
    hip: { x: 0.28, y: 0.85 - thighDrop - shinDrop },
    thighDrop,
    shinDrop,
    kneeSpread: lerp(0.06, 0.09, k),
  });
}

/**
 * The same person with the feet lifted by `left` / `right` (image heights):
 * the ankle, heel and toes rise by the lift and the knee by 0.6 of it, the
 * hips and everything above stay where they are (marching in place).
 */
export function liftFeet(
  body: BodyPoints,
  left: number,
  right: number
): BodyPoints {
  const up = (p: BodyPoints[keyof BodyPoints], dy: number) =>
    p ? { x: p.x, y: p.y - dy } : p;
  return {
    ...body,
    LEFT_KNEE: up(body.LEFT_KNEE, 0.6 * left),
    LEFT_ANKLE: up(body.LEFT_ANKLE, left),
    LEFT_HEEL: up(body.LEFT_HEEL, left),
    LEFT_FOOT_INDEX: up(body.LEFT_FOOT_INDEX, left),
    RIGHT_KNEE: up(body.RIGHT_KNEE, 0.6 * right),
    RIGHT_ANKLE: up(body.RIGHT_ANKLE, right),
    RIGHT_HEEL: up(body.RIGHT_HEEL, right),
    RIGHT_FOOT_INDEX: up(body.RIGHT_FOOT_INDEX, right),
  };
}

export type FootLiftOptions = {
  /** Front-view squats before the lifts (default 0). */
  squats?: number;
  /** Depth of those squats, 0–1 (default 1). */
  depth?: number;
  /** Foot lifts, left and right in turn. */
  lifts: number;
  /** Height of a lift in image heights (default 0.12). */
  liftHeight?: number;
  /**
   * Time a lift takes, up and down (default 500 ms: the hip-height signal
   * is away from rest for 400 ms of it).
   */
  liftMs?: number;
  /** Time from one lift to the next (default 1200 ms). */
  everyMs?: number;
  /** Standing still before the first lift after the squats (default 600). */
  gapMs?: number;
  /** Squats after the lifts, at the same depth (default 0). */
  squatsAfter?: number;
  noise?: number;
  fps?: number;
  seed?: number;
};

/**
 * A person facing the camera who does `squats` squats and then stands and
 * lifts one foot at a time, the hips and shoulders not moving.
 */
export function footLiftFrames(o: FootLiftOptions): PoseFrame[] {
  const lead = 1500;
  const repMs = 2000;
  const restMs = 600;
  const squats = o.squats ?? 0;
  const liftMs = o.liftMs ?? 500;
  const every = o.everyMs ?? 1200;
  const after = o.squatsAfter ?? 0;
  const liftsAt = lead + squats * (repMs + restMs) + (o.gapMs ?? 600);
  const afterAt = liftsAt + o.lifts * every;
  const total = afterAt + after * (repMs + restMs) + 1500;
  return renderSequence(
    (t) => {
      const k =
        (repProfile(t, squats, repMs, restMs, lead) +
          repProfile(t, after, repMs, restMs, afterAt)) *
        (o.depth ?? 1);
      const local = t - liftsAt;
      const i = Math.floor(local / every);
      const inLift = local - i * every;
      const on = local >= 0 && i < o.lifts && inLift <= liftMs;
      const h = on
        ? ((o.liftHeight ?? 0.12) *
            (1 - Math.cos((2 * Math.PI * inLift) / liftMs))) /
          2
        : 0;
      return liftFeet(frontSquatBody(k), i % 2 === 0 ? h : 0, i % 2 ? h : 0);
    },
    total,
    {},
    { fps: o.fps ?? 30, noise: o.noise ?? 0, seed: o.seed ?? 7 }
  );
}

export type PulseOptions = {
  /** Full front-view squats first (default 3). */
  reps?: number;
  /** Pulses at the bottom of one more squat. */
  pulses: number;
  /**
   * How far each pulse comes back up, as a share of the depth (1 = stands
   * up fully; 0.65 and more ends a cycle the usual way, less re-anchors).
   */
  back: number;
  /** Depth of every squat, 0–1 (default 1). */
  depth?: number;
  noise?: number;
  fps?: number;
  seed?: number;
};

/**
 * Front-view squats, then one more that pulses at the bottom: down, part
 * of the way up, down again, `pulses` times, then all the way up. Every
 * descent is a rep, so the sequence holds `reps + pulses + 1` of them.
 */
export function frontPulseFrames(o: PulseOptions): PoseFrame[] {
  const lead = 1500;
  const repMs = 2000;
  const restMs = 600;
  const half = 800;
  const reps = o.reps ?? 3;
  const from = lead + reps * (repMs + restMs);
  const total = from + (o.pulses + 1) * 2 * half + 1500;
  const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
  return renderSequence(
    (t) => {
      let k = repProfile(t, reps, repMs, restMs, lead);
      const local = t - from;
      if (local >= 0) {
        const i = Math.floor(local / half);
        const x = (local - i * half) / half;
        const top = 1 - o.back;
        if (i > 2 * o.pulses + 1) k = 0;
        // Even halves go down to the bottom, odd halves come back up.
        else if (i % 2 === 0) k = lerp(i === 0 ? 0 : top, 1, ease(x));
        else k = lerp(1, i === 2 * o.pulses + 1 ? 0 : top, ease(x));
      }
      return frontSquatBody(k * (o.depth ?? 1));
    },
    total,
    {},
    { fps: o.fps ?? 30, noise: o.noise ?? 0, seed: o.seed ?? 7 }
  );
}
