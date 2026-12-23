import { describe, expect, it } from '@jest/globals';
import type { EngineSnapshot } from '../../engine';
import { LANDMARK_COUNT, LM, type Landmark } from '../../pose';
import {
  bodyCentre,
  handLoad,
  HEAD_MASS,
  loadBalance,
  LoadMeter,
  SEGMENT_TABLE,
  sidePose,
  squatLoad,
  type SidePose,
} from '../load';

/** A push-up at the top: palms at x 0.8, toes at x 0, straight body. */
const plank: SidePose = {
  nose: { x: 0.95, y: 0.4 },
  shoulder: { x: 0.8, y: 0.45 },
  elbow: { x: 0.8, y: 0.6 },
  wrist: { x: 0.78, y: 0.79 },
  knuckle: { x: 0.82, y: 0.81 },
  hip: { x: 0.48, y: 0.57 },
  knee: { x: 0.24, y: 0.66 },
  ankle: { x: 0.0, y: 0.73 },
  heel: { x: -0.02, y: 0.73 },
  toe: { x: 0, y: 0.8 },
};
const kneeling: SidePose = {
  ...plank,
  knee: { x: 0.24, y: 0.78 },
  ankle: { x: 0, y: 0.72 },
};
/** Facing +x, thighs level, trunk upright. */
const squat: SidePose = {
  nose: { x: 0.3, y: 0.1 },
  shoulder: { x: 0.28, y: 0.2 },
  elbow: { x: 0.4, y: 0.22 },
  wrist: { x: 0.5, y: 0.2 },
  knuckle: { x: 0.53, y: 0.2 },
  hip: { x: 0.2, y: 0.5 },
  knee: { x: 0.45, y: 0.5 },
  ankle: { x: 0.33, y: 0.75 },
  heel: { x: 0.28, y: 0.78 },
  toe: { x: 0.45, y: 0.78 },
};
const map = (p: SidePose, f: (q: { x: number; y: number }) => object) =>
  Object.fromEntries(
    Object.entries(p).map(([k, q]) => [k, f(q)])
  ) as unknown as SidePose;

describe('segments', () => {
  it('add up to one body', () => {
    const T = SEGMENT_TABLE;
    const limbs = [T.upperArm, T.forearm, T.hand, T.thigh, T.shank, T.foot];
    const total =
      HEAD_MASS + T.trunk.mass + 2 * limbs.reduce((s, l) => s + l.mass, 0);
    expect(total).toBeCloseTo(1, 2);
  });
});

describe('handLoad', () => {
  it('is the lever of the centre of mass between toes and palms', () => {
    const share = handLoad(plank)!;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.75);
    // On a level floor: the centre's x over the distance toe–palm.
    expect(share).toBeCloseTo(bodyCentre(plank).x / 0.8, 6);
  });

  it('does not depend on size, place, direction or a tilted phone', () => {
    const share = handLoad(plank)!;
    const a = 0.2;
    for (const p of [
      map(plank, (q) => ({ x: 3 - 2 * q.x, y: 2 * q.y + 1 })),
      map(plank, (q) => ({
        x: q.x * Math.cos(a) - q.y * Math.sin(a),
        y: q.x * Math.sin(a) + q.y * Math.cos(a),
      })),
    ])
      expect(handLoad(p)).toBeCloseTo(share, 6);
  });

  it('gives nothing on the knees or when palms and toes are one point', () => {
    expect(handLoad(kneeling)).toBeNull();
    expect(
      handLoad({ ...plank, wrist: plank.toe, knuckle: plank.toe })
    ).toBeNull();
    // Weight outside the supports: not a push-up.
    expect(
      handLoad(map(plank, (q) => (q === plank.toe ? { x: 0.7, y: 0.8 } : q)))
    ).toBeNull();
  });
});

describe('squatLoad', () => {
  it('knees carry the weight behind them, hips the weight before them', () => {
    const l = squatLoad(squat)!;
    expect(l.knee).toBeGreaterThan(0);
    expect(l.hip).toBeGreaterThan(0);
    const mirrored = squatLoad(map(squat, (q) => ({ x: -q.x, y: q.y })))!;
    expect(mirrored.knee).toBeCloseTo(l.knee, 9);
    expect(mirrored.hip).toBeCloseTo(l.hip, 9);
  });

  it('gives nothing when the feet do not show a direction', () => {
    expect(squatLoad({ ...squat, toe: squat.heel })).toBeNull();
  });

  it('balances between knees (0) and hips (1)', () => {
    expect(loadBalance({ knee: 0.2, hip: 0 })).toBe(0);
    expect(loadBalance({ knee: 0.2, hip: 0.2 })).toBe(0.5);
    expect(loadBalance({ knee: -0.1, hip: 0.3 })).toBe(1);
    // Standing: almost no load, so no strong statement.
    expect(loadBalance({ knee: 0, hip: 0.01 })).toBeCloseTo(0.55, 9);
  });
});

function landmarks(p: SidePose, v = 0.9): Landmark[] {
  const lm: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    v: 0,
  }));
  const ids: Record<keyof SidePose, keyof typeof LM> = {
    nose: 'NOSE',
    shoulder: 'LEFT_SHOULDER',
    elbow: 'LEFT_ELBOW',
    wrist: 'LEFT_WRIST',
    knuckle: 'LEFT_INDEX',
    hip: 'LEFT_HIP',
    knee: 'LEFT_KNEE',
    ankle: 'LEFT_ANKLE',
    heel: 'LEFT_HEEL',
    toe: 'LEFT_FOOT_INDEX',
  };
  for (const [k, id] of Object.entries(ids))
    lm[LM[id]] = { ...p[k as keyof SidePose], v };
  return lm;
}

const snap = (t: number, over: Partial<EngineSnapshot> = {}) =>
  ({
    t,
    pose: 'ok',
    posture: 'ok',
    view: 'side',
    viewMismatch: null,
    reps: { total: 1, valid: 1, partial: 0 },
    ...over,
  }) as EngineSnapshot;

/** Three seconds from the side, then one frame of the case. */
function last(
  id: string,
  lm: Landmark[] | null,
  over: Partial<EngineSnapshot> = {},
  before: Partial<EngineSnapshot> = {}
): LoadMeter {
  const m = new LoadMeter(id);
  const seen = landmarks(id === 'squat' ? squat : plank);
  for (let t = 0; t < 3000; t += 50) m.update(snap(t, before), seen, 1);
  m.update(snap(3000, over), lm, 1);
  return m;
}

describe('LoadMeter (MV-3f)', () => {
  it('reads the hands in a push-up and the joints in a squat', () => {
    const p = last('pushup', landmarks(plank)).shown;
    expect(p).toEqual({ kind: 'hands', share: handLoad(plank) });
    const s = last('squat', landmarks(squat)).shown;
    expect(s).toMatchObject({ kind: 'legs', ...squatLoad(squat)! });
  });

  it('shows nothing for other exercises', () => {
    expect(last('plank', landmarks(plank)).shown).toBeNull();
  });

  it('shows nothing before the first counted rep', () => {
    const m = last('pushup', landmarks(plank), {
      reps: { total: 0, valid: 0, partial: 0 },
    });
    expect(m.load).not.toBeNull();
    expect(m.shown).toBeNull();
  });

  it('shows nothing when the view is not settled on the side', () => {
    const lm = landmarks(squat);
    expect(last('squat', lm, { view: 'front' }).load).toBeNull();
    expect(last('squat', lm, { viewMismatch: 'front' }).load).toBeNull();
    // One side-looking frame of a set filmed from the front.
    expect(last('squat', lm, {}, { view: 'front' }).load).toBeNull();
    const first = new LoadMeter('squat');
    first.update(snap(0), lm, 1);
    expect(first.load).toBeNull();
  });

  it('settles on the side within a second, and never on another view', () => {
    const lm = landmarks(squat);
    const loadAt = (view: (t: number) => EngineSnapshot['view']) => {
      const m = new LoadMeter('squat');
      return (from: number, to: number) => {
        for (let t = from; t <= to; t += 50)
          m.update(snap(t, { view: view(t) }), lm, 1);
        return m.load;
      };
    };
    const side = loadAt(() => 'side');
    expect(side(0, 700)).toBeNull();
    expect(side(750, 1000)).not.toBeNull();
    // Filmed from the front, with one side-looking frame at the end.
    expect(loadAt((t) => (t < 1000 ? 'front' : 'side'))(0, 1000)).toBeNull();
  });

  it('keeps the number through a second of noise once it has settled', () => {
    const m = last('squat', landmarks(squat));
    for (let t = 3050; t <= 4000; t += 50)
      m.update(snap(t, { view: 'front' }), landmarks(squat), 1);
    expect(m.load).toBeNull();
    m.update(snap(4050), landmarks(squat), 1);
    expect(m.load).not.toBeNull();
  });

  it('shows nothing without a person, a posture or one sure joint', () => {
    expect(last('pushup', null).shown).toBeNull();
    expect(last('pushup', landmarks(plank), { pose: 'lost' }).load).toBeNull();
    expect(
      last('pushup', landmarks(plank), { posture: 'blocked' as never }).load
    ).toBeNull();
    for (const id of ['NOSE', 'LEFT_WRIST', 'LEFT_FOOT_INDEX'] as const) {
      const lm = landmarks(plank);
      lm[LM[id]] = { ...lm[LM[id]]!, v: 0.49 };
      expect(last('pushup', lm).load).toBeNull();
    }
    expect(
      sidePose(landmarks({ ...plank, hip: { x: NaN, y: 0 } }), 'left', 1)
    ).toBeNull();
  });
});
