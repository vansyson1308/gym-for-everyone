import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  checkReference,
  kneeFlexion,
  LM,
  measureReference,
  phaseAt,
  poseAt,
  project,
  solveAt,
  solvePose,
  trunkLean,
  type ReferenceMovement,
  type Stance,
} from '..';

const load = () =>
  JSON.parse(
    fs.readFileSync(
      path.resolve(__dirname, '../../../../content/motion/squat.json'),
      'utf8'
    )
  ) as ReferenceMovement;
const M = load();
const KNOWN = { exercises: ['squat'], evidence: M.provenance.evidence };
const STANCES: Stance[] = (['narrow', 'middle', 'wide'] as const).flatMap((w) =>
  [0, 12, 30].map((toeOutDeg) => ({ width: w, toeOutDeg }))
);

describe('reference squat (SQ-2)', () => {
  it('passes its own checks and never claims a review it does not have', () => {
    expect(checkReference(M, KNOWN)).toEqual([]);
    expect(M.review).toEqual({
      status: 'expert-review-pending',
      reviewer: null,
      date: null,
    });
    expect(M.kind).toBe('procedural');
  });

  it.each(STANCES)(
    'bones keep their length and feet stay planted ($width, toes $toeOutDeg°)',
    (stance) => {
      const q = measureReference(M, stance);
      expect(q.boneChange).toBeLessThan(1e-9);
      expect(q.footTravel).toBe(0);
      // The weight stays over the point of the foot the file asks for.
      expect(q.balance.min).toBeCloseTo(M.balance, 5);
      expect(q.balance.max).toBeCloseTo(M.balance, 5);
      expect(q.kneeFlexion.max).toBeCloseTo(M.bottom.kneeFlexionDeg, 5);
      // No teleporting: under 1.5 % of the height between two frames.
      expect(q.maxStep).toBeLessThan(0.015);
    }
  );

  it('knees go the way the toes point, for every stance', () => {
    for (const s of STANCES)
      for (const depth of [0.3, 0.7, 1]) {
        const p = solvePose(M, depth, 0.9, s);
        const out = (s.toeOutDeg * Math.PI) / 180;
        // Seen from above, the knee lies in the plane of the leg and foot.
        const leg = p.hip[0];
        const n = {
          x: p.ankle[0].x - leg.x,
          y: p.ankle[0].y - leg.y,
          z: p.ankle[0].z - leg.z,
        };
        const dir = { x: Math.sin(out), y: 0, z: Math.cos(out) };
        const k = {
          x: p.knee[0].x - leg.x,
          y: p.knee[0].y - leg.y,
          z: p.knee[0].z - leg.z,
        };
        const cross = {
          x: n.y * dir.z - n.z * dir.y,
          y: n.z * dir.x - n.x * dir.z,
          z: n.x * dir.y - n.y * dir.x,
        };
        const off = k.x * cross.x + k.y * cross.y + k.z * cross.z;
        expect(Math.abs(off)).toBeLessThan(1e-9);
        // Forward of the line from hip to ankle, never bent backwards.
        expect(k.z * -n.y - k.y * -n.z).toBeGreaterThan(0);
      }
  });

  it('is symmetric, ends as it starts, and stands almost upright', () => {
    const a = solveAt(M, 0);
    const z = solveAt(M, M.durationMs);
    expect(z).toEqual(a);
    expect(kneeFlexion(a, 0)).toBeCloseTo(kneeFlexion(a, 1), 9);
    expect(kneeFlexion(a)).toBeLessThan(10);
    expect(Math.abs(trunkLean(a))).toBeLessThan(5);
    const low = solveAt(M, 2800);
    expect(low.knee[0].x).toBeCloseTo(-low.knee[1].x, 9);
    expect(low.knee[0].z).toBeCloseTo(low.knee[1].z, 9);
  });

  it('phases cover the repetition: down, still at the bottom, up', () => {
    expect(M.phases.map((p) => phaseAt(M, (p.from + p.to) / 2).id)).toEqual(
      M.phases.map((p) => p.id)
    );
    expect(phaseAt(M, M.durationMs).id).toBe('finish');
    const depth = (t: number) => poseAt(M, t).depth;
    for (let t = 500; t < 2500; t += 100)
      expect(depth(t + 100)).toBeGreaterThan(depth(t));
    expect(depth(2500)).toBe(1);
    expect(depth(3000)).toBe(1);
    for (let t = 3100; t < 4700; t += 100)
      expect(depth(t + 100)).toBeLessThan(depth(t));
  });

  it('gives the detector’s 33 points, seen from any side', () => {
    const p = solveAt(M, 2800);
    const front = project(p, 0);
    const left = project(p, 90);
    const back = project(p, 180);
    expect(front).toHaveLength(33);
    // From the front the person's left is on the right of the image.
    expect(front[LM.LEFT_SHOULDER]!.x).toBeGreaterThan(
      front[LM.RIGHT_SHOULDER]!.x
    );
    expect(back[LM.LEFT_SHOULDER]!.x).toBeLessThan(back[LM.RIGHT_SHOULDER]!.x);
    // From the person's left, the left side is the near one.
    expect(left[LM.LEFT_HIP]!.z!).toBeLessThan(left[LM.RIGHT_HIP]!.z!);
    for (const lm of [front, left, back])
      for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
        expect(lm[i]!.x).toBeGreaterThan(0);
        expect(lm[i]!.x).toBeLessThan(1);
        expect(lm[i]!.y).toBeGreaterThan(0);
        expect(lm[i]!.y).toBeLessThan(1);
      }
  });

  it('the checks catch a broken or a dishonest file', () => {
    const broken = (f: (m: ReferenceMovement) => void) => {
      const m = load();
      f(m);
      return checkReference(m, KNOWN).join('\n');
    };
    expect(broken((m) => (m.review.status = 'expert-reviewed'))).toMatch(
      /reviewer and the date/
    );
    expect(broken((m) => (m.review.reviewer = 'Someone'))).toMatch(/pending/);
    expect(broken((m) => (m.keys[2]!.t = 100))).toMatch(/not after/);
    expect(broken((m) => (m.keys[5]!.depth = 0.2))).toMatch(/end as it starts/);
    expect(broken((m) => (m.phases[1]!.to = 2000))).toMatch(/must start at/);
    expect(broken((m) => m.provenance.evidence.push('nope'))).toMatch(
      /unknown evidence/
    );
    expect(broken((m) => (m.balance = 1.4))).toMatch(/weight leaves the feet/);
    expect(broken((m) => (m.exerciseId = 'x'))).toMatch(/unknown exercise/);
  });
});
