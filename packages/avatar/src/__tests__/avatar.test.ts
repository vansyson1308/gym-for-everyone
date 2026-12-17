import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  AvatarSmoother,
  buildAvatar,
  FAINT_ALPHA,
  highlightFor,
  partsForRule,
  RADII,
  TORSO_MIN_HALF,
  type LandmarkLike,
  type Shape,
} from '..';
import {
  frontBody,
  sideBody,
  toLandmarks,
  seededNormal,
} from '../../../core/src/synth';

const ASPECT = 720 / 1280;
const OPTS = { aspect: ASPECT, width: 360, height: 640 };

const squatSide = (depth: number, far: number | null = 0.3) =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.28, y: 0.85 },
      facing: 1,
      shin: 10 + depth * 30,
      thigh: -10 - depth * 75,
      torso: 10 + depth * 35,
      upperArm: 90,
      forearm: 90,
    }),
    { mirrorFarSide: far }
  );

const pushupSide = () =>
  toLandmarks(
    sideBody({
      ankle: { x: 0.08, y: 0.8 },
      facing: 1,
      shin: 78,
      thigh: 78,
      torso: 80,
      wristTarget: { x: 0.45, y: 0.8 },
    }),
    { mirrorFarSide: 0.3 }
  );

const front = () =>
  toLandmarks(frontBody({ hip: { x: 0.28, y: 0.5 }, armRaise: 20 }));

function allNumbers(shapes: Shape[]): number[] {
  const out: number[] = [];
  for (const s of shapes) {
    out.push(s.depth, s.alpha);
    for (const p of s.path) out.push(p.x, p.y);
    if (s.kind === 'capsule') out.push(s.a.x, s.a.y, s.b.x, s.b.y, s.ra, s.rb);
    if (s.kind === 'head') out.push(s.c.x, s.c.y, s.rx, s.ry, s.angle);
    if (s.kind === 'torso') for (const p of s.corners) out.push(p.x, p.y);
  }
  return out;
}

const idx = (shapes: Shape[], key: string) =>
  shapes.findIndex((s) => s.key === key);

describe('buildAvatar: finite output', () => {
  const cases: [string, LandmarkLike[]][] = [
    ['squat top', squatSide(0)],
    ['squat bottom', squatSide(1)],
    ['push-up', pushupSide()],
    ['front', front()],
  ];
  it.each(cases)('%s has no NaN and a closed outline per shape', (_n, lm) => {
    const { shapes, unit } = buildAvatar(lm, OPTS);
    expect(unit).toBeGreaterThan(0);
    expect(shapes.length).toBeGreaterThan(8);
    for (const v of allNumbers(shapes)) expect(Number.isFinite(v)).toBe(true);
    for (const s of shapes) expect(s.path.length).toBeGreaterThanOrEqual(8);
  });

  it('noisy frames never yield NaN', () => {
    const rand = seededNormal(7);
    for (let k = 0; k < 200; k++) {
      const lm = squatSide((k % 20) / 20).map((l) => ({
        x: l.x + rand() * 0.02,
        y: l.y + rand() * 0.02,
        v: Math.max(0, Math.min(1, l.v + rand() * 0.3)),
      }));
      const { shapes } = buildAvatar(lm, { ...OPTS, mirrored: k % 2 === 0 });
      for (const v of allNumbers(shapes)) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('draws nothing it cannot place', () => {
    expect(buildAvatar(null, OPTS).shapes).toEqual([]);
    expect(buildAvatar([], OPTS).shapes).toEqual([]);
    const zero = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
    expect(buildAvatar(zero, OPTS).shapes).toEqual([]);
    // Shoulders on the hips: zero torso length.
    const flat = squatSide(0).map((l) => ({ ...l }));
    for (const i of [11, 12]) flat[i] = { ...flat[23 + (i - 11)]! };
    expect(buildAvatar(flat, OPTS).shapes).toEqual([]);
  });

  it('skips limbs with non-finite or unseen ends', () => {
    const lm = squatSide(0.5).map((l) => ({ ...l }));
    lm[25] = { x: Number.NaN, y: 0.5, v: 0.9 }; // left knee
    lm[13] = { x: 0.3, y: 0.4, v: 0.05 }; // left elbow, below hide
    const { shapes } = buildAvatar(lm, OPTS);
    const keys = shapes.map((s) => s.key);
    expect(keys).not.toContain('left:thigh');
    expect(keys).not.toContain('left:shin');
    expect(keys).not.toContain('left:upperArm');
    expect(keys).not.toContain('left:forearm');
    for (const v of allNumbers(shapes)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('buildAvatar: depth order', () => {
  it('side view without z: far side, trunk, head, near side', () => {
    const { shapes } = buildAvatar(squatSide(0.6), OPTS);
    const torso = idx(shapes, 'center:torso');
    const far = shapes
      .filter((s) => s.side === 'right')
      .map((s) => shapes.indexOf(s));
    const near = shapes
      .filter((s) => s.side === 'left')
      .map((s) => shapes.indexOf(s));
    expect(far.length).toBeGreaterThan(3);
    expect(near.length).toBeGreaterThan(3);
    expect(Math.max(...far)).toBeLessThan(torso);
    expect(Math.min(...near)).toBeGreaterThan(idx(shapes, 'center:head'));
    expect(idx(shapes, 'center:head')).toBeGreaterThan(torso);
    // Depth is non-increasing: farther first.
    for (let i = 1; i < shapes.length; i++) {
      expect(shapes[i]!.depth).toBeLessThanOrEqual(shapes[i - 1]!.depth);
    }
  });

  it('uses the landmarks own z when present', () => {
    // Same side view but z says the RIGHT side is nearer the camera.
    const lm = squatSide(0.4, 0.9).map((l, i) => {
      const right = i >= 11 && i % 2 === 0;
      const left = i >= 11 && i % 2 === 1;
      return { ...l, z: right ? -0.2 : left ? 0.2 : 0 };
    });
    const { shapes } = buildAvatar(lm, OPTS);
    const torso = idx(shapes, 'center:torso');
    expect(idx(shapes, 'left:thigh')).toBeLessThan(torso);
    expect(idx(shapes, 'right:thigh')).toBeGreaterThan(torso);
  });

  it('front view: trunk behind the limbs', () => {
    const { shapes } = buildAvatar(front(), OPTS);
    expect(shapes[0]!.key).toBe('center:torso');
    expect(idx(shapes, 'left:upperArm')).toBeGreaterThan(
      idx(shapes, 'left:thigh')
    );
    // Both sides drawn at full opacity in the near colour.
    const arms = shapes.filter((s) => s.part === 'upperArm');
    expect(arms.map((s) => s.alpha)).toEqual([1, 1]);
    expect(new Set(arms.map((s) => s.fill)).size).toBe(1);
  });
});

describe('buildAvatar: proportions and visibility', () => {
  it('limb thickness follows torso length, not shoulder width', () => {
    for (const lm of [squatSide(0), front()]) {
      const { shapes, unit } = buildAvatar(lm, OPTS);
      const thigh = shapes.find((s) => s.key === 'left:thigh');
      expect(thigh?.kind).toBe('capsule');
      if (thigh?.kind === 'capsule') {
        expect(thigh.ra).toBeCloseTo(RADII.thigh[0] * unit, 6);
      }
    }
  });

  it('a side-on trunk keeps a minimum width', () => {
    const { shapes, unit } = buildAvatar(squatSide(0), OPTS);
    const torso = shapes.find((s) => s.kind === 'torso');
    if (torso?.kind !== 'torso') throw new Error('no torso');
    const [a, b] = torso.corners;
    const width = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    expect(width).toBeGreaterThanOrEqual(
      2 * TORSO_MIN_HALF.shoulder * unit - 1e-6
    );
  });

  it('faint below minVis, hidden below hideVis, never guessed', () => {
    const faint = buildAvatar(squatSide(0, 0.3), OPTS).shapes;
    const farThigh = faint.find((s) => s.key === 'right:thigh');
    expect(farThigh?.alpha).toBe(FAINT_ALPHA);
    expect(faint.find((s) => s.key === 'left:thigh')?.alpha).toBe(1);
    const hidden = buildAvatar(squatSide(0, 0.1), OPTS).shapes;
    expect(hidden.some((s) => s.side === 'right')).toBe(false);
  });

  it('mirroring flips x around the frame centre', () => {
    const lm = front();
    const plain = buildAvatar(lm, OPTS).shapes;
    const mir = buildAvatar(lm, { ...OPTS, mirrored: true }).shapes;
    const t1 = plain.find((s) => s.kind === 'torso');
    const t2 = mir.find((s) => s.kind === 'torso');
    if (t1?.kind !== 'torso' || t2?.kind !== 'torso')
      throw new Error('no torso');
    const cx = (c: { x: number }[]) =>
      c.reduce((a, p) => a + p.x, 0) / c.length;
    expect(cx(t1.corners) + cx(t2.corners)).toBeCloseTo(OPTS.width, 6);
  });

  it('cover fills the box, contain fits it', () => {
    const lm = squatSide(0);
    const box = { x0: 0.1, y0: 0.3, x1: 0.5, y1: 0.9 };
    const c = buildAvatar(lm, { ...OPTS, box, fit: 'contain' }).unit;
    const v = buildAvatar(lm, { ...OPTS, box, fit: 'cover' }).unit;
    expect(v).toBeGreaterThanOrEqual(c);
  });
});

describe('fault highlight', () => {
  const load = (id: string) =>
    JSON.parse(
      fs.readFileSync(
        path.join(__dirname, '../../../../content/exercises', `${id}.json`),
        'utf8'
      )
    );
  const pushup = load('pushup');
  const squat = load('squat');
  const plank = load('plank');

  it('maps a body-line rule to trunk and legs', () => {
    expect(partsForRule(pushup, 'pushup.hipSag', 'left').sort()).toEqual(
      ['center:torso', 'left:shin', 'left:thigh'].sort()
    );
  });

  it('maps a joint-angle rule through the angle definition', () => {
    // torsoShin: tiltDiff hip→shoulder, ankle→knee.
    expect(partsForRule(squat, 'squat.torsoLean', 'right').sort()).toEqual(
      ['center:torso', 'right:shin'].sort()
    );
  });

  it('maps a left-vs-right rule to the parts at each joint', () => {
    expect(partsForRule(squat, 'squat.kneesCaving').sort()).toEqual(
      ['left:shin', 'left:thigh', 'right:shin', 'right:thigh'].sort()
    );
  });

  it('unknown rule → nothing', () => {
    expect(partsForRule(squat, 'nope')).toEqual([]);
  });

  it('danger wins, info is ignored', () => {
    const h = highlightFor(
      plank,
      [
        { ruleId: 'plank.hipSag', severity: 'warn' },
        { ruleId: 'plank.hipSagSevere', severity: 'danger' },
        { ruleId: 'plank.hipPike', severity: 'info' },
      ],
      'left'
    );
    expect(h['center:torso']).toBe('danger');
    expect(h['left:thigh']).toBe('danger');
    expect(Object.keys(h)).toHaveLength(3);
  });

  it('a tinted part takes the fault colour', () => {
    const { shapes } = buildAvatar(pushupSide(), {
      ...OPTS,
      highlight: { 'center:torso': 'attention', 'left:thigh': 'danger' },
    });
    const torso = shapes.find((s) => s.key === 'center:torso')!;
    const thigh = shapes.find((s) => s.key === 'left:thigh')!;
    expect(torso.tone).toBe('attention');
    expect(torso.fill).toBe('#F59E0B');
    expect(thigh.tone).toBe('danger');
    expect(shapes.find((s) => s.key === 'left:shin')!.tone).toBe('body');
  });
});

describe('AvatarSmoother', () => {
  it('does not mutate its input and settles on a still pose', () => {
    const s = new AvatarSmoother();
    const lm = squatSide(0);
    const copy = JSON.parse(JSON.stringify(lm));
    let out = s.smooth(lm, 0);
    const moved = lm.map((l) => ({ ...l, x: l.x + 0.05 }));
    out = s.smooth(moved, 33);
    expect(out[11]!.x).toBeLessThan(moved[11]!.x);
    expect(out[11]!.x).toBeGreaterThan(lm[11]!.x);
    for (let t = 66; t < 3000; t += 33) out = s.smooth(moved, t);
    expect(out[11]!.x).toBeCloseTo(moved[11]!.x, 4);
    expect(lm).toEqual(copy);
  });

  it('restarts after a gap', () => {
    const s = new AvatarSmoother({ resetAfterMs: 500 });
    s.smooth(squatSide(0), 0);
    const jump = squatSide(0).map((l) => ({ ...l, x: l.x + 0.2 }));
    const out = s.smooth(jump, 900);
    expect(out[11]!.x).toBeCloseTo(jump[11]!.x, 10);
  });

  it('passes non-finite values through without poisoning the state', () => {
    const s = new AvatarSmoother();
    const lm = squatSide(0);
    s.smooth(lm, 0);
    const bad = lm.map((l, i) => (i === 25 ? { ...l, x: Number.NaN } : l));
    s.smooth(bad, 33);
    const out = s.smooth(lm, 66);
    expect(Number.isFinite(out[25]!.x)).toBe(true);
  });
});
