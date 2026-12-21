/**
 * ADR-0025: per-rep knee measurements on synthetic landmark frames with
 * known geometry, and the two knee exercises counted by the existing rep
 * counter v2.
 */
import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import { higherAnkle, lowerAnkle } from '../joints';
import {
  analyzeKneeSet,
  FPPA_DEPTH_THIGH_MIN,
  fppaDeg,
  FRONTAL_MAX_YAW_DEG,
  frontalCheck,
  higherAnkleChain,
  KNEE_MDC_DEG,
  kneeFlexionDeg,
  KneeRecorder,
  kneeSeries,
  smoothSeries,
  trunkLeanDeg,
} from '../knee';
import { AngleMeter } from '../measures';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../pose';
import {
  decideStance,
  HighAnkleFilter,
  StanceTracker,
  verticalRange,
} from '../stance';
import { seededNormal } from '../synth';

const ROOT = path.resolve(__dirname, '../../../..');
const loadDef = (id: string) =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  ) as ExerciseDef;

const DEG = 180 / Math.PI;
type V = { x: number; y: number };
type P3 = V & { v?: number; z?: number | null };
type Pts = Partial<Record<keyof typeof LM, P3>>;

/** Frames 720×1280; points are in aspect-correct units (x scaled like y). */
const W = 720;
const H = 1280;
const ASPECT = W / H;

function frame(t: number, pts: Pts, noise = 0, rand = () => 0): PoseFrame {
  const lm: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    v: 0,
  }));
  for (const [name, p] of Object.entries(pts)) {
    if (!p) continue;
    lm[LM[name as keyof typeof LM]] = {
      x: (p.x + noise * rand()) / ASPECT,
      y: p.y + noise * rand(),
      // MediaPipe-like depth in image-width units (0 = square to the camera).
      ...(p.z === null ? {} : { z: p.z ?? 0 }),
      v: p.v ?? 0.95,
    };
  }
  return { t, lm, src: 'mediapipe', width: W, height: H, mirrored: false };
}

/** 0 at rest → 1 at the bottom → 0, `reps` times, after 1.5 s standing. */
function profile(t: number, reps: number, repMs = 2400, restMs = 900) {
  const local = t - 1500;
  if (local < 0) return 0;
  const i = Math.floor(local / (repMs + restMs));
  if (i >= reps) return 0;
  const inRep = local - i * (repMs + restMs);
  return inRep > repMs ? 0 : (1 - Math.cos((2 * Math.PI * inRep) / repMs)) / 2;
}

const THIGH = 0.21;
const SHIN = 0.2;
const TORSO = 0.25;

/**
 * Front view, single-leg squat on the person's left leg (image right). The
 * hip drops `drop` at the bottom; the stance knee moves `valgus` towards the
 * midline (negative = outwards); the free leg hangs from its hip, foot off
 * the floor. Knee y stays at hip + thigh·(1 − 0.6·k): the thigh shortens
 * on the image as it points forward.
 */
function frontPose(
  k: number,
  o: { drop: number; valgus: number; yawDeg?: number; noZ?: boolean }
): Pts {
  const cx = 0.28;
  const floor = 0.86;
  const hipY = floor - SHIN - THIGH + o.drop * k;
  // Hip depth difference of a pelvis turned `yawDeg` (image-width units).
  const dz =
    ((0.11 / ASPECT) * Math.tan(((o.yawDeg ?? 0) * Math.PI) / 180)) / 2;
  const lHip = { x: cx + 0.055, y: hipY, z: o.noZ ? null : dz };
  const rHip = { x: cx - 0.055, y: hipY, z: o.noZ ? null : -dz };
  const lAnkle = { x: cx + 0.055, y: floor };
  const lKnee = { x: cx + 0.055 - o.valgus * k, y: floor - SHIN + 0.02 * k };
  const lift = 0.05;
  const rKnee = { x: rHip.x, y: hipY + THIGH };
  const rAnkle = { x: rHip.x, y: hipY + THIGH + SHIN - lift };
  const shY = hipY - TORSO;
  return {
    NOSE: { x: cx, y: shY - 0.08 },
    LEFT_SHOULDER: { x: cx + 0.075, y: shY },
    RIGHT_SHOULDER: { x: cx - 0.075, y: shY },
    LEFT_ELBOW: { x: cx + 0.09, y: shY + 0.14 },
    RIGHT_ELBOW: { x: cx - 0.09, y: shY + 0.14 },
    LEFT_WRIST: { x: cx + 0.095, y: shY + 0.27 },
    RIGHT_WRIST: { x: cx - 0.095, y: shY + 0.27 },
    LEFT_HIP: lHip,
    RIGHT_HIP: rHip,
    LEFT_KNEE: lKnee,
    RIGHT_KNEE: rKnee,
    LEFT_ANKLE: lAnkle,
    RIGHT_ANKLE: rAnkle,
    LEFT_HEEL: { x: lAnkle.x, y: lAnkle.y + 0.015 },
    RIGHT_HEEL: { x: rAnkle.x, y: rAnkle.y + 0.015 },
    LEFT_FOOT_INDEX: { x: lAnkle.x + 0.01, y: lAnkle.y + 0.03 },
    RIGHT_FOOT_INDEX: { x: rAnkle.x - 0.01, y: rAnkle.y + 0.03 },
  };
}

/** Expected FPPA of the stance knee at the bottom (independent geometry). */
function expectedFrontFppa(o: { drop: number; valgus: number }) {
  const floor = 0.86;
  const hipY = floor - SHIN - THIGH + o.drop;
  const kneeY = floor - SHIN + 0.02;
  const a = Math.atan2(o.valgus, kneeY - hipY);
  const b = Math.atan2(o.valgus, floor - kneeY);
  return (a + b) * DEG;
}

/**
 * Side view step-down on the near (left) leg, facing +x: the stance shin
 * leans forward `shin` degrees and the thigh back `thigh` degrees at the
 * bottom (knee flexion = shin + thigh); the free (far) leg hangs straight
 * from its hip and reaches down. Far side visibility 0.6. `freeLift`: how
 * far the free ankle is held above the stance ankle at rest (default 0.01);
 * `reach`: how much further it reaches down at the bottom (default 0).
 */
function sidePose(
  k: number,
  o: { shin: number; thigh: number; freeLift?: number; reach?: number }
): Pts {
  const r = Math.PI / 180;
  const ankle = { x: 0.25, y: 0.86 };
  const sa = o.shin * k * r;
  const ta = o.thigh * k * r;
  const knee = {
    x: ankle.x + SHIN * Math.sin(sa),
    y: ankle.y - SHIN * Math.cos(sa),
  };
  const hip = {
    x: knee.x - THIGH * Math.sin(ta),
    y: knee.y - THIGH * Math.cos(ta),
  };
  const lean = 25 * k * r;
  const sh = {
    x: hip.x + TORSO * Math.sin(lean),
    y: hip.y - TORSO * Math.cos(lean),
  };
  const far = 0.6;
  const fHip = { x: hip.x + 0.008, y: hip.y, v: far };
  const fKnee = { x: fHip.x + 0.01, y: fHip.y + THIGH, v: far };
  const fAnkle = {
    x: fHip.x + 0.02,
    y: fHip.y + THIGH + SHIN - (o.freeLift ?? 0.01) + (o.reach ?? 0) * k,
    v: far,
  };
  return {
    NOSE: { x: sh.x + 0.03, y: sh.y - 0.08 },
    LEFT_SHOULDER: sh,
    RIGHT_SHOULDER: { x: sh.x + 0.008, y: sh.y, v: far },
    LEFT_ELBOW: { x: sh.x, y: sh.y + 0.14 },
    LEFT_WRIST: { x: sh.x, y: sh.y + 0.27 },
    LEFT_HIP: hip,
    RIGHT_HIP: fHip,
    LEFT_KNEE: knee,
    RIGHT_KNEE: fKnee,
    LEFT_ANKLE: ankle,
    RIGHT_ANKLE: fAnkle,
    LEFT_HEEL: { x: ankle.x - 0.02, y: ankle.y },
    RIGHT_HEEL: { x: fAnkle.x - 0.02, y: fAnkle.y, v: far },
    LEFT_FOOT_INDEX: { x: ankle.x + 0.06, y: ankle.y },
    RIGHT_FOOT_INDEX: { x: fAnkle.x + 0.06, y: fAnkle.y, v: far },
  };
}

function sequence(
  reps: number,
  pose: (k: number) => Pts,
  opts: { noise?: number; fps?: number; tailMs?: number } = {}
): PoseFrame[] {
  const fps = opts.fps ?? 30;
  const end = 1500 + reps * 3300 + (opts.tailMs ?? 2500);
  const rand = seededNormal(7);
  const out: PoseFrame[] = [];
  for (let t = 0; t <= end; t += 1000 / fps) {
    out.push(
      frame(Math.round(t), pose(profile(t, reps)), opts.noise ?? 0, rand)
    );
  }
  return out;
}

/** The engine's REP_DONE reps and settled view, as the app records them. */
function runEngine(def: ExerciseDef, frames: PoseFrame[]) {
  const engine = new ExerciseEngine(def, { armed: true });
  const rec = new KneeRecorder(def.kneeReport!);
  for (const f of frames) {
    rec.frame(f);
    for (const e of engine.process(f)) {
      if (e.type === 'REP_DONE') rec.rep(e.rep, engine.snapshot().view);
    }
  }
  return { rec, view: engine.snapshot().view };
}

describe('knee geometry (ADR-0025)', () => {
  const hip = { x: 0.3, y: 0.4 };
  const ankle = { x: 0.3, y: 0.8 };
  const otherHip = { x: 0.19, y: 0.4 };

  it('gives 0 for a straight leg and 90 for a right angle', () => {
    expect(kneeFlexionDeg(hip, { x: 0.3, y: 0.6 }, ankle)).toBeCloseTo(0, 6);
    expect(
      kneeFlexionDeg({ x: 0.1, y: 0.6 }, { x: 0.3, y: 0.6 }, ankle)
    ).toBeCloseTo(90, 6);
  });

  it('signs FPPA + towards the other hip, − away, and keeps it when mirrored', () => {
    const inward = { x: 0.26, y: 0.6 };
    const outward = { x: 0.34, y: 0.6 };
    const expected = 2 * Math.atan2(0.04, 0.2) * DEG;
    expect(fppaDeg(hip, inward, ankle, otherHip)).toBeCloseTo(expected, 6);
    expect(fppaDeg(hip, outward, ankle, otherHip)).toBeCloseTo(-expected, 6);
    expect(fppaDeg(hip, { x: 0.3, y: 0.6 }, ankle, otherHip)).toBe(0);
    const m = (p: V) => ({ x: 1 - p.x, y: p.y });
    expect(fppaDeg(m(hip), m(inward), m(ankle), m(otherHip))).toBeCloseTo(
      expected,
      6
    );
  });

  it('returns NaN when the other hip lies on the hip–ankle line', () => {
    expect(
      fppaDeg(hip, { x: 0.26, y: 0.6 }, ankle, { x: 0.3, y: 0.2 })
    ).toBeNaN();
  });

  it('measures trunk lean from vertical, whichever way the person leans', () => {
    expect(trunkLeanDeg({ x: 0.3, y: 0.5 }, { x: 0.3, y: 0.25 })).toBeCloseTo(
      0,
      6
    );
    expect(trunkLeanDeg({ x: 0.3, y: 0.5 }, { x: 0.55, y: 0.25 })).toBeCloseTo(
      45,
      6
    );
    expect(trunkLeanDeg({ x: 0.3, y: 0.5 }, { x: 0.05, y: 0.25 })).toBeCloseTo(
      45,
      6
    );
  });

  it('smooths with a centered window and keeps missing samples missing', () => {
    const t = [0, 40, 80, 120, 160, 200];
    const s = smoothSeries(t, [1, 1, Number.NaN, 4, 4, 4], 80);
    expect(s[2]).toBeNaN();
    expect(s[0]).toBeCloseTo(1, 6); // 0, 40 (80 is NaN)
    expect(s[3]).toBeCloseTo((1 + 4 + 4 + 4) / 4, 6); // 40..200
    expect(s[5]).toBeCloseTo(4, 6);
  });
});

/**
 * Front view step-down on the person's left leg (image right): the stance
 * foot stands on a step 0.1 above the floor; the free (right) leg hangs
 * straight from its hip, level with the stance foot at rest, and its foot
 * reaches 0.03 below the hip drop at the bottom, towards the floor.
 */
function stepFrontPose(
  k: number,
  o: { drop: number; valgus?: number; mirror?: boolean }
): Pts {
  const cx = 0.28;
  const step = 0.76;
  const hipY = step - SHIN - THIGH + o.drop * k;
  const valgus = o.valgus ?? 0;
  const stanceHip = { x: cx + 0.055, y: hipY };
  const freeHip = { x: cx - 0.055, y: hipY };
  const stanceAnkle = { x: cx + 0.055, y: step };
  const stanceKnee = {
    x: cx + 0.055 - valgus * k,
    y: step - SHIN + 0.02 * k,
  };
  const freeKnee = { x: freeHip.x, y: hipY + THIGH };
  const freeAnkle = { x: freeHip.x, y: hipY + THIGH + SHIN + 0.03 * k };
  const shY = hipY - TORSO;
  const p: Pts = {
    NOSE: { x: cx, y: shY - 0.08 },
    LEFT_SHOULDER: { x: cx + 0.075, y: shY },
    RIGHT_SHOULDER: { x: cx - 0.075, y: shY },
    LEFT_ELBOW: { x: cx + 0.09, y: shY + 0.14 },
    RIGHT_ELBOW: { x: cx - 0.09, y: shY + 0.14 },
    LEFT_WRIST: { x: cx + 0.095, y: shY + 0.27 },
    RIGHT_WRIST: { x: cx - 0.095, y: shY + 0.27 },
    LEFT_HIP: stanceHip,
    RIGHT_HIP: freeHip,
    LEFT_KNEE: stanceKnee,
    RIGHT_KNEE: freeKnee,
    LEFT_ANKLE: stanceAnkle,
    RIGHT_ANKLE: freeAnkle,
    LEFT_HEEL: { x: stanceAnkle.x, y: stanceAnkle.y + 0.015 },
    RIGHT_HEEL: { x: freeAnkle.x, y: freeAnkle.y + 0.015 },
    LEFT_FOOT_INDEX: { x: stanceAnkle.x + 0.01, y: stanceAnkle.y + 0.03 },
    RIGHT_FOOT_INDEX: { x: freeAnkle.x - 0.01, y: freeAnkle.y + 0.03 },
  };
  return o.mirror ? swapSides(p) : p;
}

/** Swaps the left and right labels and mirrors x (stance becomes right). */
function swapSides(p: Pts): Pts {
  const out: Pts = {};
  for (const [name, v] of Object.entries(p) as Array<[keyof typeof LM, V]>) {
    const other = (
      name.startsWith('LEFT_')
        ? name.replace('LEFT_', 'RIGHT_')
        : name.startsWith('RIGHT_')
          ? name.replace('RIGHT_', 'LEFT_')
          : name
    ) as keyof typeof LM;
    out[other] = { ...v, x: 2 * 0.28 - v.x };
  }
  return out;
}

/** `def` with hipHeight measured above the given ankle point. */
function withHipHeight(def: ExerciseDef, ankle: string): ExerciseDef {
  return {
    ...def,
    angles: def.angles.map((a) =>
      a.id === 'hipHeight' ? { ...a, points: [ankle, 'mid_hip'] } : a
    ),
  } as ExerciseDef;
}

/**
 * Detector-like left/right label swaps of the leg joints without moving
 * anything: ankles, knees and hips swap on their own schedules (runs of 1–6
 * frames), as a side-view detector does.
 */
function swapLabels(frames: readonly PoseFrame[], seed = 3): PoseFrame[] {
  const rand = seededNormal(seed);
  const pairs = [
    [LM.LEFT_ANKLE, LM.RIGHT_ANKLE],
    [LM.LEFT_KNEE, LM.RIGHT_KNEE],
    [LM.LEFT_HIP, LM.RIGHT_HIP],
    [LM.LEFT_HEEL, LM.RIGHT_HEEL],
    [LM.LEFT_FOOT_INDEX, LM.RIGHT_FOOT_INDEX],
  ] as const;
  const swapped = pairs.map(() => false);
  const left = pairs.map(() => 0);
  return frames.map((f) => {
    const lm = f.lm.map((p) => ({ ...p }));
    pairs.forEach(([a, b], j) => {
      if (left[j]! <= 0) {
        swapped[j] = !swapped[j];
        left[j] = 1 + Math.floor(Math.abs(rand()) * 4);
      }
      left[j]!--;
      if (swapped[j]) {
        const t = lm[a]!;
        lm[a] = lm[b]!;
        lm[b] = t;
      }
    });
    return { ...f, lm };
  });
}

/** How many frames have the ankles' labels swapped against `ref`. */
function ankleSwaps(a: readonly PoseFrame[], ref: readonly PoseFrame[]) {
  return a.filter(
    (f, i) => f.lm[LM.LEFT_ANKLE]!.y !== ref[i]!.lm[LM.LEFT_ANKLE]!.y
  ).length;
}

const repsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    index: i + 1,
    startT: 1500 + i * 3300,
    endT: 1500 + i * 3300 + 2400,
  }));

/** Side-view step-down: free foot level with the stance foot at rest. */
const STEP_SIDE = { shin: 35, thigh: 40, freeLift: 0, reach: 0.03 };

/** Moderate depth: projected stance thigh stays ≥ 0.8 of its length. */
const SHALLOW = { drop: 0.05, valgus: 0.035 };

describe('stance leg (ADR-0025, R16 second pass)', () => {
  it('decides on the stiller ankle only past the margin, then keeps it', () => {
    expect(decideStance(0.001, 0.05, 0.02, null)).toBe('left');
    expect(decideStance(0.05, 0.001, 0.02, null)).toBe('right');
    expect(decideStance(0.01, 0.02, 0.02, null)).toBeNull();
    expect(decideStance(0.01, 0.02, 0.02, 'right')).toBe('right');
    expect(decideStance(0.04, 0.001, 0.02, 'left')).toBe('right');
    expect(decideStance(Number.NaN, 0.001, 0.02, 'left')).toBe('left');
    expect(verticalRange([1, Number.NaN, 3, 2], 0, 3)).toBe(2);
    expect(verticalRange([Number.NaN], 0, 0)).toBeNaN();
  });

  it('picks the planted leg per rep whether the free foot is lifted or hangs below', () => {
    // Lifted: free foot above the stance foot (higher ankle = free leg).
    const lifted = analyzeKneeSet({
      frames: sequence(2, (k) => frontPose(k, SHALLOW)),
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    // Hanging: free foot below the step (higher ankle = stance leg).
    const hanging = analyzeKneeSet({
      frames: sequence(2, (k) => stepFrontPose(k, { drop: 0.05 })),
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    const mirrored = analyzeKneeSet({
      frames: sequence(2, (k) =>
        stepFrontPose(k, { drop: 0.05, mirror: true })
      ),
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    for (const rep of lifted.reps) expect(rep.stance).toBe('left');
    for (const rep of hanging.reps) expect(rep.stance).toBe('left');
    for (const rep of mirrored.reps) expect(rep.stance).toBe('right');
  });

  it('reports no stance (and no knee value) when both ankles move alike', () => {
    // Both feet follow the hip: not a single-leg stance.
    const frames = sequence(1, (k) => {
      const p = frontPose(k, SHALLOW);
      p.LEFT_ANKLE = { ...p.LEFT_ANKLE!, y: p.LEFT_ANKLE!.y + 0.05 * k };
      p.RIGHT_ANKLE = { ...p.RIGHT_ANKLE!, y: p.RIGHT_ANKLE!.y };
      return p;
    });
    const r = analyzeKneeSet({
      frames,
      reps: repsOf(1),
      view: 'front',
      def: { fppa: true },
    });
    expect(r.reps[0]!.stance).toBeNull();
    expect(r.reps[0]!.fppa).toBeNull();
    expect(r.reps[0]!.fppaWithheld).toBe('noStance');
  });

  it('tracks the stance ankle frame by frame, starting from the lower ankle', () => {
    const tr = new StanceTracker(0.3);
    const frames = sequence(2, (k) => stepFrontPose(k, { drop: 0.05 }));
    const sides: Array<'left' | 'right' | null> = [];
    for (const f of frames) sides.push(tr.update(f.lm, ASPECT, f.t));
    // Standing still at first: undecided.
    expect(sides[10]).toBeNull();
    // Decided during the first descent, and kept to the end.
    const first = sides.findIndex((s) => s !== null);
    expect(frames[first]!.t).toBeGreaterThan(1500);
    expect(frames[first]!.t).toBeLessThan(1500 + 1200);
    expect(sides.slice(first).every((s) => s === 'left')).toBe(true);
    // Stateless stand-in: the lower ankle.
    const bottom = frames[Math.round((1500 + 1200) / (1000 / 30))]!;
    expect(lowerAnkle(bottom.lm)!.y).toBeCloseTo(
      bottom.lm[LM.RIGHT_ANKLE]!.y,
      6
    );
  });
});

describe('analyzeKneeSet on synthetic sets', () => {
  it('front view: FPPA of the stance leg only, free leg not reported', () => {
    const frames = sequence(4, (k) => frontPose(k, SHALLOW));
    const r = analyzeKneeSet({
      frames,
      reps: repsOf(4),
      view: 'front',
      def: { fppa: true },
    });
    const want = expectedFrontFppa(SHALLOW);
    expect(want).toBeGreaterThan(15);
    expect(r.fppa).toBe(true);
    expect(r.flexion).toBe(false);
    expect(r.frontal).toEqual({
      yawDeg: 0,
      refFrames: expect.any(Number),
      ok: true,
    });
    expect(r.reps).toHaveLength(4);
    for (const rep of r.reps) {
      expect(rep.stance).toBe('left');
      expect(rep.fppa!).toBeCloseTo(want, 0);
      expect(rep.fppaWithheld).toBeNull();
      expect(rep.thighMinRatio!).toBeGreaterThan(0.8);
      expect(rep.flex).toBeNull();
      expect(rep.flexWithheld).toBe('frontView');
      expect(rep.bottomT! - rep.startT).toBeGreaterThan(1000);
      expect(rep.bottomT! - rep.startT).toBeLessThan(1400);
      expect(rep.trunkLeanBottom!).toBeLessThan(1);
      expect(Object.keys(rep)).not.toContain('fppaRight');
    }
    expect(r.summary.fppa!.n).toBe(4);
    expect(r.summary.flex).toBeNull();
    expect(r.nullReasons.flex).toBe('frontView');
    expect(r.mdcDeg).toBe(KNEE_MDC_DEG);
  });

  it('reports the right leg when the right leg stands (mirrored set)', () => {
    const g = { drop: 0.05, valgus: 0.03 };
    const r = analyzeKneeSet({
      frames: sequence(2, (k) => stepFrontPose(k, { ...g, mirror: true })),
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    for (const rep of r.reps) {
      expect(rep.stance).toBe('right');
      expect(rep.fppa!).toBeGreaterThan(10);
    }
  });

  it('signs a stance knee that moves outwards negative', () => {
    const g = { drop: 0.05, valgus: -0.03 };
    const r = analyzeKneeSet({
      frames: sequence(2, (k) => frontPose(k, g)),
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    for (const rep of r.reps) {
      expect(rep.fppa!).toBeCloseTo(
        -expectedFrontFppa({ drop: 0.05, valgus: 0.03 }),
        0
      );
    }
  });

  it('passes the frontal check square-on and fails it past 8° of yaw', () => {
    const run = (o: { yawDeg?: number; noZ?: boolean }) =>
      analyzeKneeSet({
        frames: sequence(2, (k) => frontPose(k, { ...SHALLOW, ...o })),
        reps: repsOf(2),
        view: 'front',
        def: { fppa: true },
      });
    const ok = run({ yawDeg: 5 });
    expect(ok.frontal!.ok).toBe(true);
    expect(ok.frontal!.yawDeg!).toBeCloseTo(5, 0);
    expect(ok.reps.every((x) => x.fppa !== null)).toBe(true);

    const turned = run({ yawDeg: 12 });
    expect(turned.frontal!.ok).toBe(false);
    expect(turned.frontal!.yawDeg!).toBeCloseTo(12, 0);
    expect(turned.nullReasons.fppa).toBe('frontalFail');
    expect(turned.summary.fppa).toBeNull();
    for (const rep of turned.reps) {
      expect(rep.fppa).toBeNull();
      expect(rep.fppaWithheld).toBe('frontalFail');
      expect(rep.stance).toBe('left'); // still known, only FPPA is withheld
    }

    const noDepth = run({ noZ: true });
    expect(noDepth.frontal).toEqual({ yawDeg: null, refFrames: 0, ok: null });
    expect(noDepth.nullReasons.fppa).toBe('frontalUnknown');
    expect(noDepth.reps[0]!.fppaWithheld).toBe('frontalUnknown');
  });

  it('needs standing frames outside the reps for the frontal check', () => {
    const frames = sequence(1, (k) => frontPose(k, SHALLOW));
    const c = frontalCheck(frames, [
      { index: 1, startT: 0, endT: frames[frames.length - 1]!.t },
    ]);
    expect(c).toEqual({ yawDeg: null, refFrames: 0, ok: null });
    expect(FRONTAL_MAX_YAW_DEG).toBe(8);
  });

  it('withholds FPPA of a rep deeper than the depth limit, keeps the shallow ones', () => {
    // Rep 1 shallow (thigh ≥ 0.8), rep 2 deep (thigh ~0.67): same valgus.
    const deepAt = (t: number) => t > 1500 + 3300 - 400;
    const frames: PoseFrame[] = [];
    const rand = seededNormal(3);
    for (let t = 0; t <= 1500 + 2 * 3300 + 2500; t += 1000 / 30) {
      const g = deepAt(t) ? { drop: 0.09, valgus: 0.035 } : SHALLOW;
      frames.push(frame(Math.round(t), frontPose(profile(t, 2), g), 0, rand));
    }
    const r = analyzeKneeSet({
      frames,
      reps: repsOf(2),
      view: 'front',
      def: { fppa: true },
    });
    expect(r.reps[0]!.fppa!).toBeCloseTo(expectedFrontFppa(SHALLOW), 0);
    expect(r.reps[1]!.fppa).toBeNull();
    expect(r.reps[1]!.fppaWithheld).toBe('depth');
    expect(r.reps[1]!.thighMinRatio!).toBeLessThan(FPPA_DEPTH_THIGH_MIN);
    expect(r.summary.fppa!.n).toBe(1);
  });

  it('still drops single frames whose thigh is shorter than half its length', () => {
    const deep = (k: number) => frontPose(k, { drop: 0.17, valgus: 0.03 });
    const frames = sequence(1, deep);
    const s = kneeSeries(frames, { fppa: true });
    const r = analyzeKneeSet({
      frames,
      reps: repsOf(1),
      view: 'front',
      def: { fppa: true },
    });
    const bottom = s.t.indexOf(r.reps[0]!.bottomT!);
    expect(s.fppaLeft[bottom]).toBeNaN();
    expect(r.reps[0]!.fppaWithheld).toBe('depth');
  });

  it('reports no FPPA for a bilateral task (kneeReport.fppa false)', () => {
    const r = analyzeKneeSet({
      frames: sequence(2, (k) => frontPose(k, SHALLOW)),
      reps: repsOf(1),
      view: 'front',
      def: { fppa: false },
    });
    expect(r.fppa).toBe(false);
    expect(r.frontal).toBeNull();
    expect(r.reps[0]!.fppa).toBeNull();
    expect(r.reps[0]!.fppaWithheld).toBe('bilateral');
    expect(r.summary.fppa).toBeNull();
    expect(r.nullReasons.fppa).toBe('bilateral');
  });

  it('side view: knee flexion of the stance leg, no FPPA', () => {
    const g = { shin: 35, thigh: 40 };
    const r = analyzeKneeSet({
      frames: sequence(3, (k) => sidePose(k, g), { noise: 0.0015 }),
      reps: repsOf(3),
      view: 'side',
      def: { fppa: true },
    });
    expect(r.fppa).toBe(false);
    expect(r.frontal).toBeNull();
    expect(r.nullReasons.fppa).toBe('sideView');
    for (const rep of r.reps) {
      expect(rep.stance).toBe('left');
      expect(Math.abs(rep.flex! - 75)).toBeLessThan(3);
      expect(rep.fppa).toBeNull();
      expect(rep.fppaWithheld).toBe('sideView');
      expect(Math.abs(rep.trunkLeanBottom! - 25)).toBeLessThan(3);
    }
    expect(r.summary.flex!.n).toBe(3);
  });

  it('gives null, not 0, when the joints are not visible', () => {
    const frames = sequence(1, (k) => {
      const p = frontPose(k, SHALLOW);
      for (const key of Object.keys(p) as Array<keyof Pts>)
        p[key] = { ...p[key]!, v: 0.1 };
      return p;
    });
    const r = analyzeKneeSet({
      frames,
      reps: repsOf(1),
      view: 'front',
      def: { fppa: true },
    });
    expect(r.reps[0]!.fppa).toBeNull();
    expect(r.reps[0]!.trunkLeanBottom).toBeNull();
    expect(r.summary.fppa).toBeNull();
  });
});

describe('knee exercises reuse the rep counter v2', () => {
  it('counts a front-view single-leg squat and reports the stance FPPA per rep', () => {
    const def = loadDef('single-leg-squat');
    const frames = sequence(5, (k) => frontPose(k, SHALLOW), { noise: 0.001 });
    const { rec, view } = runEngine(def, frames);
    expect(view).toBe('front');
    const r = rec.report(view)!;
    expect(r.reps).toHaveLength(5);
    expect(r.view).toBe('front');
    for (const rep of r.reps) {
      expect(rep.stance).toBe('left');
      expect(Math.abs(rep.fppa! - expectedFrontFppa(SHALLOW))).toBeLessThan(2);
    }
  });

  it('counts a side-view step-down and reports stance knee flexion per rep', () => {
    // Step-down: the free foot rests level with the stance foot and reaches
    // down (R16 third pass: the count is on the higher ankle).
    const def = loadDef('step-down');
    const frames = sequence(4, (k) => sidePose(k, STEP_SIDE), {
      noise: 0.001,
    });
    const { rec, view } = runEngine(def, frames);
    expect(view).toBe('side');
    const r = rec.report(view)!;
    expect(r.reps).toHaveLength(4);
    for (const rep of r.reps) expect(Math.abs(rep.flex! - 75)).toBeLessThan(3);
  });

  it('counts on the hip height above the stance ankle, not the mid-ankle', () => {
    // A front step-down whose free foot drops towards the floor: above the
    // mid-ankle the hip only drops (0.055 − 0.085 / 2) / 0.41 ≈ 3 % of its
    // rest height (under minAmplitude 0.06); above the stance ankle, 13 %.
    // The R16 second-pass tracker (stance_ankle, kept by the single-leg
    // squat) on the step-down task.
    const def = withHipHeight(loadDef('step-down'), 'stance_ankle');
    const frames = sequence(4, (k) => stepFrontPose(k, { drop: 0.055 }), {
      noise: 0.001,
    });
    const now = runEngine(def, frames);
    expect(now.rec.report(now.view)!.reps).toHaveLength(4);
    const midAnkle = {
      ...def,
      angles: def.angles.map((a) =>
        a.id === 'hipHeight' ? { ...a, points: ['mid_ankle', 'mid_hip'] } : a
      ),
    } as ExerciseDef;
    const before = runEngine(midAnkle, frames);
    expect(before.rec.report(before.view ?? 'front')!.reps).toHaveLength(0);

    // The meter's hipHeight is the hip above the stance (left) ankle.
    const meter = new AngleMeter(def.angles, 0.3);
    let last = Number.NaN;
    for (const f of frames) last = meter.measure(f.lm, ASPECT, f.t).hipHeight!;
    const f = frames[frames.length - 1]!;
    expect(meter.stanceSideNow).toBe('left');
    expect(last).toBeCloseTo(
      f.lm[LM.LEFT_ANKLE]!.y -
        (f.lm[LM.LEFT_HIP]!.y + f.lm[LM.RIGHT_HIP]!.y) / 2,
      6
    );
  });

  it('does not count standing still', () => {
    const def = loadDef('single-leg-squat');
    const frames = sequence(0, (k) => frontPose(k, { drop: 0.05, valgus: 0 }), {
      noise: 0.001,
      tailMs: 8000,
    });
    const { rec, view } = runEngine(def, frames);
    expect(rec.report(view ?? 'front')!.reps).toHaveLength(0);
  });
});

describe('step-down stance by position (ADR-0025, R16 third pass)', () => {
  const side = STEP_SIDE;

  it('defines the step-down on the higher ankle, the single-leg squat unchanged', () => {
    const step = loadDef('step-down');
    const sls = loadDef('single-leg-squat');
    const hh = (d: ExerciseDef) =>
      d.angles.find((a) => a.id === 'hipHeight')!.points;
    expect(hh(step)).toEqual(['high_ankle', 'mid_hip']);
    expect(step.kneeReport).toEqual({ fppa: true, stance: 'higherAnkle' });
    expect(hh(sls)).toEqual(['stance_ankle', 'mid_hip']);
    expect(sls.kneeReport).toEqual({ fppa: true });
  });

  it('picks the higher ankle whatever its label, seen only when both are', () => {
    const p = stepFrontPose(1, { drop: 0.055 });
    const a = frame(0, p);
    const b = frame(0, swapSides(p));
    const ha = higherAnkle(a.lm, ASPECT)!;
    const hb = higherAnkle(b.lm, ASPECT)!;
    expect(ha.y).toBeCloseTo(0.76, 9);
    expect(hb.y).toBeCloseTo(0.76, 9);
    const low = frame(0, { ...p, RIGHT_ANKLE: { ...p.RIGHT_ANKLE!, v: 0.2 } });
    expect(higherAnkle(low.lm, ASPECT)!.v).toBeCloseTo(0.2, 9);
    // A missing ankle (visibility 0): the point is not seen.
    expect(higherAnkle(frame(0, { LEFT_ANKLE: p.LEFT_ANKLE }).lm)!.v).toBe(0);
  });

  it('pairs the higher ankle, the higher knee and its hip, not by label', () => {
    const p = sidePose(1, side);
    const P = (k: keyof typeof LM) => ({ x: p[k]!.x, y: p[k]!.y });
    const j = {
      lHip: P('LEFT_HIP'),
      rHip: P('RIGHT_HIP'),
      lKnee: P('LEFT_KNEE'),
      rKnee: P('RIGHT_KNEE'),
      lAnkle: P('LEFT_ANKLE'),
      rAnkle: P('RIGHT_ANKLE'),
    };
    const c = higherAnkleChain(j)!;
    expect(c.ankle).toEqual(j.lAnkle);
    expect(c.knee).toEqual(j.lKnee);
    // Side view: the hips nearly coincide, either gives the same flexion.
    expect(Math.abs(kneeFlexionDeg(c.hip, c.knee, c.ankle) - 75)).toBeLessThan(
      2
    );
    // Each pair's labels swapped on its own: the same chain comes out.
    const s = higherAnkleChain({
      lHip: j.lHip,
      rHip: j.rHip,
      lKnee: j.rKnee,
      rKnee: j.lKnee,
      lAnkle: j.rAnkle,
      rAnkle: j.lAnkle,
    })!;
    expect(s).toEqual(c);
    expect(higherAnkleChain({ ...j, rKnee: { x: NaN, y: NaN } })).toBeNull();

    // Front view: the hip is the one above the stance knee, labels or not.
    const f = stepFrontPose(1, { drop: 0.055, valgus: 0.03 });
    const F = (k: keyof typeof LM) => ({ x: f[k]!.x, y: f[k]!.y });
    const front = {
      lHip: F('LEFT_HIP'),
      rHip: F('RIGHT_HIP'),
      lKnee: F('LEFT_KNEE'),
      rKnee: F('RIGHT_KNEE'),
      lAnkle: F('LEFT_ANKLE'),
      rAnkle: F('RIGHT_ANKLE'),
    };
    const want = {
      hip: front.lHip,
      knee: front.lKnee,
      ankle: front.lAnkle,
      otherHip: front.rHip,
    };
    expect(higherAnkleChain(front)).toEqual(want);
    expect(
      higherAnkleChain({
        lHip: front.rHip,
        rHip: front.lHip,
        lKnee: front.rKnee,
        rKnee: front.lKnee,
        lAnkle: front.lAnkle,
        rAnkle: front.rAnkle,
      })
    ).toEqual(want);
  });

  it('gives the same count signal with swapped labels', () => {
    const def = loadDef('step-down');
    for (const frames of [
      sequence(3, (k) => sidePose(k, side), { noise: 0.0015 }),
      sequence(3, (k) => stepFrontPose(k, { drop: 0.055 }), { noise: 0.0015 }),
    ]) {
      const swapped = swapLabels(frames);
      expect(ankleSwaps(swapped, frames)).toBeGreaterThan(frames.length / 4);
      const a = new AngleMeter(def.angles, 0.3);
      const b = new AngleMeter(def.angles, 0.3);
      const fa = new HighAnkleFilter(0.3);
      const fb = new HighAnkleFilter(0.3);
      frames.forEach((f, i) => {
        const g = swapped[i]!;
        // Engine order: smoothed frame first, raw frame for high_ankle.
        expect(b.measure(g.lm, ASPECT, g.t, g.lm).hipHeight).toBe(
          a.measure(f.lm, ASPECT, f.t, f.lm).hipHeight
        );
        expect(fb.update(g.lm, ASPECT, g.t)).toEqual(
          fa.update(f.lm, ASPECT, f.t)
        );
      });
    }
  });

  it('counts the same reps with and without label swaps (engine)', () => {
    const def = loadDef('step-down');
    for (const frames of [
      sequence(4, (k) => sidePose(k, side), { noise: 0.001 }),
      sequence(4, (k) => stepFrontPose(k, { drop: 0.055 }), { noise: 0.001 }),
    ]) {
      const plain = runEngine(def, frames);
      const swapped = runEngine(def, swapLabels(frames));
      expect(plain.rec.report(plain.view)!.reps).toHaveLength(4);
      expect(swapped.rec.report(swapped.view ?? plain.view)!.reps).toHaveLength(
        4
      );
    }
  });

  it('measures the high ankle on the raw frame, then smooths it', () => {
    // Labels swapped every other frame: smoothing per label first would
    // blend the two ankles; picking on the raw frame does not.
    const frames = sequence(1, (k) => stepFrontPose(k, { drop: 0.055 }));
    const f = new HighAnkleFilter(0.3, false);
    for (const g of swapLabels(frames)) {
      expect(f.update(g.lm, ASPECT, g.t)!.y).toBeCloseTo(0.76, 9);
    }
    const missing = frame(0, { LEFT_ANKLE: { x: 0.3, y: 0.7 } });
    expect(new HighAnkleFilter(0.3).update(missing.lm, ASPECT, 0)).toBeNull();
  });

  it('reports the stance knee flexion of the higher-ankle chain, swaps or not', () => {
    const def = { fppa: true, stance: 'higherAnkle' as const };
    const frames = sequence(3, (k) => sidePose(k, side), { noise: 0.0015 });
    const run = (fr: PoseFrame[]) =>
      analyzeKneeSet({ frames: fr, reps: repsOf(3), view: 'side', def });
    const r = run(frames);
    const q = run(swapLabels(frames));
    expect(r.stanceRule).toBe('higherAnkle');
    for (const rep of r.reps) {
      expect(rep.stance).toBeNull();
      expect(rep.flexWithheld).toBeNull();
      expect(Math.abs(rep.flex! - 75)).toBeLessThan(3);
    }
    expect(q.reps.map((x) => x.flex)).toEqual(r.reps.map((x) => x.flex));
    expect(q.reps.map((x) => x.trunkLeanBottom)).toEqual(
      r.reps.map((x) => x.trunkLeanBottom)
    );
    // The label rule of the second pass is thrown off by the same swaps.
    const old = analyzeKneeSet({
      frames: swapLabels(frames),
      reps: repsOf(3),
      view: 'side',
      def: { fppa: true },
    });
    expect(
      old.reps.every((x) => x.flex !== null && Math.abs(x.flex - 75) < 3)
    ).toBe(false);
  });

  it('reports the stance FPPA of the higher-ankle chain in a front view', () => {
    const def = { fppa: true, stance: 'higherAnkle' as const };
    const o = { drop: 0.04, valgus: 0.03 };
    const frames = sequence(2, (k) => stepFrontPose(k, o), { noise: 0.0005 });
    const step = 0.76;
    const hipY = step - SHIN - THIGH + o.drop;
    const kneeY = step - SHIN + 0.02;
    const want =
      (Math.atan2(o.valgus, kneeY - hipY) +
        Math.atan2(o.valgus, step - kneeY)) *
      DEG;
    for (const fr of [frames, swapLabels(frames)]) {
      const r = analyzeKneeSet({
        frames: fr,
        reps: repsOf(2),
        view: 'front',
        def,
      });
      expect(r.frontal!.ok).toBe(true);
      for (const rep of r.reps) {
        expect(rep.fppaWithheld).toBeNull();
        expect(Math.abs(rep.fppa! - want)).toBeLessThan(2);
      }
    }
  });

  it('withholds a rep with no usable frame as not visible', () => {
    const def = { fppa: true, stance: 'higherAnkle' as const };
    const frames = sequence(1, (k) => {
      const p = sidePose(k, side);
      return { ...p, RIGHT_KNEE: { ...p.RIGHT_KNEE!, v: 0.1 } };
    });
    const r = analyzeKneeSet({ frames, reps: repsOf(1), view: 'side', def });
    expect(r.reps[0]!.flex).toBeNull();
    expect(r.reps[0]!.flexWithheld).toBe('notVisible');
  });
});

describe('existing exercises are unchanged', () => {
  const dir = path.join(ROOT, 'content/exercises');
  const all = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .map((f) => loadDef(f.replace(/\.json$/, '')));

  it('keeps knee reports, stance_ankle and high_ankle off every other exercise', () => {
    const knee = new Set(['single-leg-squat', 'step-down']);
    for (const def of all) {
      if (knee.has(def.id)) continue;
      expect(def.kneeReport).toBeUndefined();
      const refs = [
        ...def.angles.flatMap((a) => a.points),
        ...(JSON.stringify(def.formRules).match(/stance_ankle/g) ?? []),
      ];
      expect(refs).not.toContain('stance_ankle');
      expect(refs).not.toContain('high_ankle');
      expect(JSON.stringify(def)).not.toContain('high_ankle');
      expect(def.catalog).not.toBe('beta');
    }
  });

  it('measures the same angles with and without frame times', () => {
    const frames = sequence(2, (k) => frontPose(k, SHALLOW), { noise: 0.002 });
    for (const def of all) {
      if (
        def.angles.some(
          (a) =>
            a.points.includes('stance_ankle') || a.points.includes('high_ankle')
        )
      ) {
        continue;
      }
      const a = new AngleMeter(def.angles, def.postureGate.minVisibility);
      const b = new AngleMeter(def.angles, def.postureGate.minVisibility);
      for (const f of frames) {
        expect(b.measure(f.lm, ASPECT, f.t)).toEqual(a.measure(f.lm, ASPECT));
      }
    }
  });

  it('measures the same angles with and without the raw frame', () => {
    const frames = sequence(2, (k) => frontPose(k, SHALLOW), { noise: 0.002 });
    const shifted = (lm: readonly Landmark[]) =>
      lm.map((p) => ({ ...p, y: p.y + 0.05 }));
    for (const def of all) {
      if (def.angles.some((a) => a.points.includes('high_ankle'))) continue;
      const a = new AngleMeter(def.angles, def.postureGate.minVisibility);
      const b = new AngleMeter(def.angles, def.postureGate.minVisibility, {
        minCutoff: 1,
        beta: 0,
        dCutoff: 1,
      });
      for (const f of frames) {
        expect(b.measure(f.lm, ASPECT, f.t, shifted(f.lm))).toEqual(
          a.measure(f.lm, ASPECT, f.t)
        );
      }
    }
  });
});
