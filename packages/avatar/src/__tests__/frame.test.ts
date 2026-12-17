import { describe, expect, it } from '@jest/globals';
import {
  bodyExtent,
  Framer,
  FRAMING,
  keepOutOverlap,
  placementBox,
  placeOnFloor,
  planFraming,
  postureOf,
  sizeShare,
  unionExtent,
  frameTransform,
  type Extent,
  type Stage,
} from '..';
import { sideBody, toLandmarks } from '../../../core/src/synth';

const ASPECT = 720 / 1280;

/** Side squat; arms hang at the top and reach forward at the bottom. */
const squat = (depth: number, arms = 175 - depth * 65) =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.28, y: 0.85 },
      facing: 1,
      shin: 10 + depth * 30,
      thigh: -10 - depth * 75,
      torso: 10 + depth * 35,
      upperArm: arms,
      forearm: arms,
    }),
    { mirrorFarSide: 0.3, aspect: ASPECT }
  );

const pushup = (down: number) =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.08, y: 0.62 - down * 0.04 },
      facing: 1,
      shin: 76,
      thigh: 78,
      torso: 79 + down * 8,
      wristTarget: { x: 0.43, y: 0.66 },
    }),
    { mirrorFarSide: 0.3, aspect: ASPECT }
  );

/** Phone 412×915 with the R13 layout's cards (top band, count, strip). */
const PHONE: Stage = {
  width: 412,
  height: 915,
  top: 160,
  bottom: 860,
  keepOut: [{ x0: 8, y0: 650, x1: 240, y1: 850 }],
};

function ext(lm: ReturnType<typeof squat>): Extent {
  return bodyExtent(lm, ASPECT)!;
}

describe('bodyExtent', () => {
  it('covers the drawn shapes, sliced, in frame units', () => {
    const e = ext(squat(0));
    expect(e.x1).toBeGreaterThan(e.x0);
    expect(e.y1).toBeGreaterThan(e.y0);
    // Standing: taller than wide.
    expect(postureOf(e)).toBe('standing');
    expect(e.rows.filter(Boolean).length).toBeGreaterThan(10);
    for (const r of e.rows) {
      if (!r) continue;
      expect(r[0]).toBeGreaterThanOrEqual(e.x0 - 1e-9);
      expect(r[1]).toBeLessThanOrEqual(e.x1 + 1e-9);
    }
  });

  it('a push-up is lying', () => {
    expect(postureOf(ext(pushup(0)))).toBe('lying');
  });

  it('null when no body is drawn', () => {
    expect(bodyExtent(null, ASPECT)).toBeNull();
  });

  it('mirrored extent is the reflection', () => {
    const a = ext(squat(0));
    const b = bodyExtent(squat(0), ASPECT, { mirrored: true })!;
    expect(b.x0).toBeCloseTo(ASPECT - a.x1, 6);
    expect(b.x1).toBeCloseTo(ASPECT - a.x0, 6);
  });
});

describe('planFraming', () => {
  it('standing: 60–75 % of the height, clear of the count', () => {
    // A shallow squat, as wide as the preview clips (union
    // width / height 0.31 side-on, 0.53 front-on in a wider frame).
    const e = unionExtent([ext(squat(0)), ext(squat(0.2))])!;
    const p = planFraming(e, PHONE, 'standing');
    const share = sizeShare(e, p, PHONE, 'standing');
    expect(share).toBeGreaterThanOrEqual(FRAMING.stand.min);
    expect(share).toBeLessThanOrEqual(FRAMING.stand.max);
    expect(keepOutOverlap(e, p, PHONE.keepOut)).toBe(0);
    // Inside the band.
    expect(e.y0 * p.s + p.oy).toBeGreaterThanOrEqual(PHONE.top);
    expect(e.y1 * p.s + p.oy).toBeLessThanOrEqual(PHONE.bottom);
  });

  it('lying: at least 80 % of the width, clear of the count', () => {
    const e = unionExtent([ext(pushup(0)), ext(pushup(1))])!;
    const p = planFraming(e, PHONE);
    expect(sizeShare(e, p, PHONE, 'lying')).toBeGreaterThanOrEqual(0.8);
    expect(keepOutOverlap(e, p, PHONE.keepOut)).toBe(0);
  });

  it('too wide for the stage: the width cap wins (documented limit)', () => {
    // Arms straight forward at the bottom of a deep squat, on a narrow
    // phone: the body cannot be 60 % tall and still fit the width.
    const e = unionExtent([ext(squat(0, 90)), ext(squat(1, 90))])!;
    const p = planFraming(e, PHONE, 'standing');
    expect(((e.x1 - e.x0) * p.s) / PHONE.width).toBeLessThanOrEqual(
      FRAMING.maxWidth + 1e-9
    );
  });

  it('desktop landscape stage: standing still 60–75 %', () => {
    const st: Stage = {
      width: 1000,
      height: 900,
      top: 80,
      bottom: 840,
      keepOut: [{ x0: 20, y0: 620, x1: 300, y1: 820 }],
    };
    const e = ext(squat(0));
    const p = planFraming(e, st, 'standing');
    const share = sizeShare(e, p, st, 'standing');
    expect(share).toBeGreaterThanOrEqual(0.6);
    expect(share).toBeLessThanOrEqual(0.75);
  });

  it('placementBox draws exactly with the placement (frameTransform)', () => {
    const e = ext(squat(0));
    const p = planFraming(e, PHONE, 'standing');
    for (const mirrored of [false, true]) {
      const box = placementBox(p, ASPECT, PHONE, mirrored);
      const tr = frameTransform({
        aspect: ASPECT,
        width: PHONE.width,
        height: PHONE.height,
        fit: 'contain',
        box,
        mirrored,
      });
      // A frame point (x, y) is at display unit x' = (mirrored ? 1 - x : x)·aspect.
      const x = 0.3;
      const y = 0.5;
      const xd = (mirrored ? 1 - x : x) * ASPECT;
      const got = tr(x, y);
      expect(got.x).toBeCloseTo(p.ox + xd * p.s, 6);
      expect(got.y).toBeCloseTo(p.oy + y * p.s, 6);
    }
  });
});

describe('placeOnFloor', () => {
  it('the lowest point sits on the floor line', () => {
    const e = ext(pushup(0));
    const p = placeOnFloor(e, { floorY: 300, cx: 200, length: 250 });
    expect(e.y1 * p.s + p.oy).toBeCloseTo(300, 6);
    expect((e.x1 - e.x0) * p.s).toBeCloseTo(250, 6);
    expect(((e.x0 + e.x1) / 2) * p.s + p.ox).toBeCloseTo(200, 6);
  });
});

describe('Framer', () => {
  const reps = (t: number) =>
    (0.3 * (1 - Math.cos((t / 2000) * 2 * Math.PI))) / 2;

  it('does not zoom in at the bottom of a squat (window of the extent)', () => {
    const f = new Framer({ posture: 'standing' });
    const scales: number[] = [];
    for (let t = 0; t <= 8000; t += 33) {
      const p = f.update(ext(squat(reps(t))), t, PHONE)!;
      if (t > 3000) scales.push(p.s);
    }
    const lo = Math.min(...scales);
    const hi = Math.max(...scales);
    // Settled: the scale moves less than 5 % over whole reps.
    expect(hi / lo).toBeLessThan(1.05);
  });

  it('moves smoothly: no frame jumps more than a fraction of the gap', () => {
    const f = new Framer({ posture: 'standing' });
    let t = 0;
    for (; t < 1000; t += 33) f.update(ext(squat(0)), t, PHONE);
    // The person steps back: the body gets smaller in the frame.
    const far = squat(0).map((l) => ({
      ...l,
      x: 0.3 + (l.x - 0.3) * 0.6,
      y: 0.5 + (l.y - 0.5) * 0.6,
    }));
    const steps: number[] = [];
    let prev = f.update(ext(far), (t += 33), PHONE)!.s;
    for (let i = 0; i < 120; i++) {
      const s = f.update(ext(far), (t += 33), PHONE)!.s;
      steps.push(Math.abs(s / prev - 1));
      prev = s;
    }
    expect(Math.max(...steps)).toBeLessThan(0.12);
    // And it gets there.
    const e = bodyExtent(far, ASPECT)!;
    const final = f.update(e, (t += 33), PHONE)!;
    const share = sizeShare(e, final, PHONE, 'standing');
    expect(share).toBeGreaterThanOrEqual(0.6);
    expect(share).toBeLessThanOrEqual(0.75);
  });

  it('reduced motion: never glides; cuts only when the rules break', () => {
    const f = new Framer({ posture: 'standing', reduced: true });
    let t = 0;
    const seen = new Set<string>();
    for (; t < 8000; t += 33) {
      const p = f.update(ext(squat(reps(t))), t, PHONE)!;
      // Once the extent's window is full (2.5 s), the place holds.
      if (t > 2600)
        seen.add(`${p.s.toFixed(4)}:${p.ox.toFixed(2)}:${p.oy.toFixed(2)}`);
    }
    expect(seen.size).toBe(1);
  });

  it('a time jump (a seek) snaps to the target', () => {
    const f = new Framer({ posture: 'lying' });
    f.update(ext(pushup(0)), 0, PHONE);
    const p = f.update(ext(pushup(0)), 5000, PHONE)!;
    const e = ext(pushup(0));
    expect(sizeShare(e, p, PHONE, 'lying')).toBeGreaterThanOrEqual(0.8);
  });

  it('a seed frames the first frame as the whole clip would', () => {
    const seed = unionExtent([ext(squat(0)), ext(squat(1))])!;
    const f = new Framer({ posture: 'standing' });
    f.setSeed(seed);
    // The first frame is the bottom of a squat: no zoom-in on it.
    const p = f.update(ext(squat(1)), 0, PHONE)!;
    expect(sizeShare(seed, p, PHONE, 'standing')).toBeLessThanOrEqual(0.75);
  });
});
