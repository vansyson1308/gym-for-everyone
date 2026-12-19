import { describe, expect, it } from '@jest/globals';
import {
  BODY_UNIT_MIN_SPAN_MS,
  BODY_UNIT_WINDOW_MS,
  BodyUnits,
  bodyUnitJoints,
  quantile,
} from '../bodyUnits';
import { SOURCE_JOINTS, refAvailable } from '../sources';
import { POSE_SOURCES } from '../sources';
import {
  SEGMENTS,
  seededNormal,
  sideBody,
  toLandmarks,
  type BodyPoints,
} from '../synth';

const ASPECT = 720 / 1280;

/** Push-up top seen from the side: arm straight down, body horizontal. */
function plank(armFromUp = 180, scale = 1): BodyPoints {
  return sideBody({
    ankle: { x: 0.1, y: 0.8 },
    facing: 1,
    shin: 80,
    thigh: 80,
    torso: 80,
    upperArm: armFromUp,
    forearm: armFromUp,
    scale,
  });
}

function feed(
  units: BodyUnits,
  pose: (t: number) => BodyPoints,
  fromMs: number,
  toMs: number,
  noise = 0,
  seed = 3
): void {
  const rand = seededNormal(seed);
  for (let t = fromMs; t <= toMs; t += 33) {
    const lm = toLandmarks(pose(t), {
      aspect: ASPECT,
      mirrorFarSide: 0.5,
      noise,
      rand,
    });
    units.add(t, lm, ASPECT);
  }
}

const ARM = SEGMENTS.upperArm + SEGMENTS.forearm;
const LEG = SEGMENTS.thigh + SEGMENTS.shin;

describe('BodyUnits (R11, ADR-0011)', () => {
  it('measures arm, torso, thigh, shin and leg in image units', () => {
    const u = new BodyUnits(0.3);
    feed(u, () => plank(), 0, 2000);
    expect(u.length('arm')).toBeCloseTo(ARM, 3);
    expect(u.length('torso')).toBeCloseTo(SEGMENTS.torso, 3);
    expect(u.length('thigh')).toBeCloseTo(SEGMENTS.thigh, 3);
    expect(u.length('shin')).toBeCloseTo(SEGMENTS.shin, 3);
    expect(u.length('leg')).toBeCloseTo(LEG, 3);
  });

  it('is unknown until enough lengths span enough time', () => {
    const u = new BodyUnits(0.3);
    expect(u.length('arm')).toBeNaN();
    feed(u, () => plank(), 0, BODY_UNIT_MIN_SPAN_MS - 100);
    expect(u.length('arm')).toBeNaN();
    feed(u, () => plank(), BODY_UNIT_MIN_SPAN_MS, BODY_UNIT_MIN_SPAN_MS + 100);
    expect(u.length('arm')).toBeCloseTo(ARM, 3);
  });

  it('is not shortened by perspective: foreshortened frames sit below p90', () => {
    // The arm points towards the camera 80% of the time (projected at
    // 40-90% of its length) and lies in the image plane 20% of the time.
    const u = new BodyUnits(0.3);
    feed(
      u,
      (t) => {
        const inPlane = Math.floor(t / 33) % 5 === 0;
        const k = inPlane ? 1 : 0.4 + 0.5 * ((t % 330) / 330);
        const p = plank();
        const sh = p.LEFT_SHOULDER!;
        const shrink = (q: { x: number; y: number }) => ({
          x: sh.x + (q.x - sh.x) * k,
          y: sh.y + (q.y - sh.y) * k,
        });
        return {
          ...p,
          LEFT_ELBOW: shrink(p.LEFT_ELBOW!),
          LEFT_WRIST: shrink(p.LEFT_WRIST!),
        };
      },
      0,
      3000
    );
    expect(u.length('arm')).toBeGreaterThan(0.85 * ARM);
    expect(u.length('arm')).toBeLessThan(1.05 * ARM);
  });

  it('stays within a few percent under detector noise', () => {
    const u = new BodyUnits(0.3);
    feed(u, () => plank(), 0, 5000, 0.004);
    expect(Math.abs(u.length('arm') / ARM - 1)).toBeLessThan(0.08);
    expect(Math.abs(u.length('leg') / LEG - 1)).toBeLessThan(0.08);
  });

  it('follows a person who moves nearer the phone within the window', () => {
    const u = new BodyUnits(0.3);
    feed(u, () => plank(180, 1), 0, 10_000);
    feed(u, () => plank(180, 1.5), 10_033, 10_033 + BODY_UNIT_WINDOW_MS + 500);
    expect(u.length('arm')).toBeCloseTo(1.5 * ARM, 3);
  });

  it('starts again at once when the whole person shrinks (a step back)', () => {
    // ADR-0011 addendum R15-A8: close to the phone (×1.3) for 4 s, then
    // ×0.65. The 10 s window alone would read the close length until the
    // close lengths leave it.
    const u = new BodyUnits(0.3);
    feed(u, () => plank(180, 1.3), 0, 4000);
    expect(u.length('arm')).toBeCloseTo(1.3 * ARM, 3);
    expect(u.generation).toBe(0);
    feed(u, () => plank(180, 0.65), 4033, 4033 + 2 * BODY_UNIT_MIN_SPAN_MS);
    expect(u.generation).toBe(1);
    expect(u.length('arm')).toBeCloseTo(0.65 * ARM, 3);
    expect(u.length('leg')).toBeCloseTo(0.65 * LEG, 3);
  });

  it('does not start again when some segments only point at the camera', () => {
    // Arm and torso foreshortened to 40% for 3 s; the legs keep their
    // length, so the person has not moved away.
    const u = new BodyUnits(0.3);
    feed(u, () => plank(), 0, 4000);
    feed(
      u,
      () => {
        const p = plank();
        const hip = p.LEFT_HIP!;
        const sh = p.LEFT_SHOULDER!;
        const k = 0.4;
        const toward = (q: { x: number; y: number }) => ({
          x: hip.x + (q.x - hip.x) * k,
          y: hip.y + (q.y - hip.y) * k,
        });
        return {
          ...p,
          LEFT_SHOULDER: toward(sh),
          LEFT_ELBOW: toward(p.LEFT_ELBOW!),
          LEFT_WRIST: toward(p.LEFT_WRIST!),
        };
      },
      4033,
      7000
    );
    expect(u.generation).toBe(0);
    expect(u.length('arm')).toBeCloseTo(ARM, 3);
    expect(u.length('torso')).toBeCloseTo(SEGMENTS.torso, 3);
  });

  it('does not start again under detector noise or a slow walk back', () => {
    const still = new BodyUnits(0.3);
    feed(still, () => plank(), 0, 20_000, 0.004);
    expect(still.generation).toBe(0);
    // 5% smaller every second for 4 s: never a quarter below the window's
    // estimate, so the sliding window follows as before.
    const slow = new BodyUnits(0.3);
    feed(slow, () => plank(), 0, 4000);
    feed(slow, (t) => plank(180, 1 - (0.05 * (t - 4000)) / 1000), 4033, 8000);
    expect(slow.generation).toBe(0);
  });

  it('ignores joints below the visibility threshold, and reset() forgets', () => {
    const u = new BodyUnits(0.99);
    feed(u, () => plank(), 0, 2000);
    expect(u.length('arm')).toBeNaN();
    const v = new BodyUnits(0.3);
    feed(v, () => plank(), 0, 2000);
    v.reset();
    expect(v.length('arm')).toBeNaN();
  });

  it('needs only joints every pose source reports (Apple Vision included)', () => {
    for (const unit of ['arm', 'torso', 'thigh', 'shin', 'leg'] as const) {
      for (const src of POSE_SOURCES) {
        expect(SOURCE_JOINTS[src].size).toBeGreaterThan(0);
        for (const j of bodyUnitJoints(unit)) {
          expect({ unit, src, j, ok: refAvailable(j, src) }).toEqual({
            unit,
            src,
            j,
            ok: true,
          });
        }
      }
    }
  });

  it('quantile interpolates', () => {
    expect(quantile([0, 10], 0.9)).toBeCloseTo(9);
    expect(quantile([5], 0.9)).toBe(5);
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
  });
});
