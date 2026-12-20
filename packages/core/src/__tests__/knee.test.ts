/**
 * ADR-0025: per-rep knee measurements on synthetic landmark frames with
 * known geometry, and the two knee exercises counted by the existing rep
 * counter v2.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { ExerciseEngine } from '../engine';
import type { ExerciseDef } from '../exercise';
import {
  analyzeKneeSet,
  fppaDeg,
  KNEE_MDC_DEG,
  kneeFlexionDeg,
  KneeRecorder,
  kneeSeries,
  smoothSeries,
  trunkLeanDeg,
} from '../knee';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../pose';
import { seededNormal } from '../synth';

const ROOT = path.resolve(__dirname, '../../../..');
const loadDef = (id: string) =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  ) as ExerciseDef;

const DEG = 180 / Math.PI;
type V = { x: number; y: number };
type Pts = Partial<Record<keyof typeof LM, V & { v?: number }>>;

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
function frontPose(k: number, o: { drop: number; valgus: number }): Pts {
  const cx = 0.28;
  const floor = 0.86;
  const hipY = floor - SHIN - THIGH + o.drop * k;
  const lHip = { x: cx + 0.055, y: hipY };
  const rHip = { x: cx - 0.055, y: hipY };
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
 * from its hip and reaches down. Far side visibility 0.6.
 */
function sidePose(k: number, o: { shin: number; thigh: number }): Pts {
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
  const fAnkle = { x: fHip.x + 0.02, y: fHip.y + THIGH + SHIN - 0.01, v: far };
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

describe('analyzeKneeSet on synthetic sets', () => {
  const geo = { drop: 0.09, valgus: 0.035 };

  it('front view, single-leg: FPPA peak per leg, L/R difference, no flexion', () => {
    const frames = sequence(4, (k) => frontPose(k, geo));
    const reps = [0, 1, 2, 3].map((i) => ({
      index: i + 1,
      startT: 1500 + i * 3300,
      endT: 1500 + i * 3300 + 2400,
    }));
    const r = analyzeKneeSet({
      frames,
      reps,
      view: 'front',
      def: { fppa: true },
    });
    const want = expectedFrontFppa(geo);
    expect(want).toBeGreaterThan(15);
    expect(r.fppa).toBe(true);
    expect(r.flexion).toBe(false);
    expect(r.reps).toHaveLength(4);
    for (const rep of r.reps) {
      expect(rep.fppaLeft!).toBeCloseTo(want, 0);
      expect(Math.abs(rep.fppaRight!)).toBeLessThan(1);
      expect(rep.fppaDiff!).toBeCloseTo(
        Math.abs(rep.fppaLeft! - rep.fppaRight!),
        1
      );
      expect(rep.flexNear).toBeNull();
      expect(rep.bottomT! - rep.startT).toBeGreaterThan(1000);
      expect(rep.bottomT! - rep.startT).toBeLessThan(1400);
      expect(rep.trunkLeanBottom!).toBeLessThan(1);
    }
    expect(r.summary.fppaLeft!.n).toBe(4);
    expect(r.summary.flexNear).toBeNull();
    expect(r.nullReasons.flexNear).toBe('frontView');
    expect(r.mdcDeg).toBe(KNEE_MDC_DEG);
  });

  it('signs a knee that moves outwards negative', () => {
    const g = { drop: 0.09, valgus: -0.03 };
    const frames = sequence(2, (k) => frontPose(k, g));
    const reps = [0, 1].map((i) => ({
      index: i + 1,
      startT: 1500 + i * 3300,
      endT: 1500 + i * 3300 + 2400,
    }));
    const r = analyzeKneeSet({
      frames,
      reps,
      view: 'front',
      def: { fppa: true },
    });
    for (const rep of r.reps) {
      expect(rep.fppaLeft!).toBeCloseTo(
        -expectedFrontFppa({ drop: 0.09, valgus: 0.03 }),
        0
      );
    }
  });

  it('drops FPPA while the projected thigh is shorter than half its length', () => {
    // Bottom: knee y almost at hip y, thigh projects to ~12 % of its length.
    const deep = (k: number) => frontPose(k, { drop: 0.17, valgus: 0.03 });
    const frames = sequence(1, deep);
    const r = analyzeKneeSet({
      frames,
      reps: [{ index: 1, startT: 1500, endT: 3900 }],
      view: 'front',
      def: { fppa: true },
    });
    const ungated = expectedFrontFppa({ drop: 0.17, valgus: 0.03 });
    expect(ungated).toBeGreaterThan(30);
    expect(r.reps[0]!.fppaLeft!).toBeLessThan(ungated * 0.7);
    // At the bottom frame the stance thigh projects to ~29 %: no FPPA there,
    // while the free leg (full thigh length) keeps its value.
    const s = kneeSeries(frames, { fppa: true });
    const bottom = s.t.indexOf(r.reps[0]!.bottomT!);
    expect(s.fppaLeft[bottom]).toBeNaN();
    expect(Number.isFinite(s.fppaRight[bottom]!)).toBe(true);
  });

  it('reports no FPPA for a bilateral task (kneeReport.fppa false)', () => {
    const frames = sequence(2, (k) => frontPose(k, geo));
    const r = analyzeKneeSet({
      frames,
      reps: [{ index: 1, startT: 1500, endT: 3900 }],
      view: 'front',
      def: { fppa: false },
    });
    expect(r.fppa).toBe(false);
    expect(r.reps[0]!.fppaLeft).toBeNull();
    expect(r.summary.fppaLeft).toBeNull();
    expect(r.nullReasons.fppaLeft).toBe('bilateral');
  });

  it('side view: near-leg knee flexion peak, no FPPA', () => {
    const g = { shin: 35, thigh: 40 };
    const frames = sequence(3, (k) => sidePose(k, g), { noise: 0.0015 });
    const reps = [0, 1, 2].map((i) => ({
      index: i + 1,
      startT: 1500 + i * 3300,
      endT: 1500 + i * 3300 + 2400,
    }));
    const r = analyzeKneeSet({
      frames,
      reps,
      view: 'side',
      def: { fppa: true },
    });
    expect(r.nearSide).toBe('left');
    expect(r.fppa).toBe(false);
    expect(r.nullReasons.fppaLeft).toBe('sideView');
    for (const rep of r.reps) {
      expect(Math.abs(rep.flexNear! - 75)).toBeLessThan(3);
      expect(rep.flexNear).toBe(rep.flexLeft);
      expect(rep.fppaLeft).toBeNull();
      expect(Math.abs(rep.trunkLeanBottom! - 25)).toBeLessThan(3);
    }
    expect(r.summary.flexNear!.n).toBe(3);
  });

  it('gives null, not 0, when the joints are not visible', () => {
    const frames = sequence(1, (k) => {
      const p = frontPose(k, geo);
      for (const key of Object.keys(p) as Array<keyof Pts>)
        p[key] = { ...p[key]!, v: 0.1 };
      return p;
    });
    const r = analyzeKneeSet({
      frames,
      reps: [{ index: 1, startT: 1500, endT: 3900 }],
      view: 'front',
      def: { fppa: true },
    });
    expect(r.reps[0]!.fppaLeft).toBeNull();
    expect(r.reps[0]!.trunkLeanBottom).toBeNull();
    expect(r.summary.fppaLeft).toBeNull();
  });
});

describe('knee exercises reuse the rep counter v2', () => {
  it('counts a front-view single-leg squat and reports FPPA per rep', () => {
    const def = loadDef('single-leg-squat');
    const frames = sequence(
      5,
      (k) => frontPose(k, { drop: 0.09, valgus: 0.035 }),
      {
        noise: 0.001,
      }
    );
    const { rec, view } = runEngine(def, frames);
    expect(view).toBe('front');
    const r = rec.report(view)!;
    expect(r.reps).toHaveLength(5);
    expect(r.view).toBe('front');
    for (const rep of r.reps) {
      expect(
        Math.abs(
          rep.fppaLeft! - expectedFrontFppa({ drop: 0.09, valgus: 0.035 })
        )
      ).toBeLessThan(2);
    }
  });

  it('counts a side-view step-down and reports knee flexion per rep', () => {
    const def = loadDef('step-down');
    const frames = sequence(4, (k) => sidePose(k, { shin: 35, thigh: 40 }), {
      noise: 0.001,
    });
    const { rec, view } = runEngine(def, frames);
    expect(view).toBe('side');
    const r = rec.report(view)!;
    expect(r.reps).toHaveLength(4);
    for (const rep of r.reps)
      expect(Math.abs(rep.flexNear! - 75)).toBeLessThan(3);
  });

  it('does not count standing still', () => {
    const def = loadDef('single-leg-squat');
    const frames = sequence(0, (k) => frontPose(k, { drop: 0.09, valgus: 0 }), {
      noise: 0.001,
      tailMs: 8000,
    });
    const { rec, view } = runEngine(def, frames);
    expect(rec.report(view ?? 'front')!.reps).toHaveLength(0);
  });

  it('keeps knee reports off the existing exercises', () => {
    for (const id of ['squat', 'lunge', 'side-lunge', 'sumo-squat']) {
      expect(loadDef(id).kneeReport).toBeUndefined();
    }
  });
});
