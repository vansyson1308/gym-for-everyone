/**
 * A plank with the knees near the floor (R23 stability, QC finding S1).
 * Since d0388ef a knee on the floor switched the hip rules off, so that a
 * plank on the knees is not called a sag. Hips sunk to the floor bring the
 * knees down as well, and the safety line was lost in that very posture.
 * Real joints of the dev clips, as the engine of the app reads them.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ExerciseEngine, type EngineEvent } from '../engine';
import type { ExerciseDef } from '../exercise';
import { holdStop } from '../holdStop';
import type { Landmark, PoseFrame } from '../pose';
import { seededNormal } from '../synth';

const ROOT = path.resolve(__dirname, '../../../..');
const PLANK = JSON.parse(
  readFileSync(path.join(ROOT, 'content/exercises/plank.json'), 'utf8')
) as ExerciseDef;
const clip = (exercise: string, id: string): PoseFrame[] =>
  (
    JSON.parse(
      gunzipSync(
        readFileSync(
          path.join(
            ROOT,
            'fixtures',
            exercise,
            `${id}.mp-full.landmarks.json.gz`
          )
        )
      ).toString('utf8')
    ) as { frames: PoseFrame[] }
  ).frames;

const STEP_MS = 1000 / 30;
/** One posture of a clip of fixtures/_prone, as its labels bound it (R24). */
const prone = (id: string, posture: string): PoseFrame[] => {
  const read = (kind: string) =>
    JSON.parse(
      readFileSync(
        path.join(ROOT, 'fixtures/_prone', `prone-dvids-${id}.${kind}.json`),
        'utf8'
      )
    );
  const w = (
    read('labels').postures as Array<{
      posture: string;
      fromMs: number;
      toMs: number;
    }>
  ).find((p) => p.posture === posture)!;
  const all = read('landmarks').frames as PoseFrame[];
  // Some of these videos have 15 pictures a second: at their own speed.
  const out: PoseFrame[] = [];
  for (let at = w.fromMs, i = 0; at < Math.min(w.toMs, all.at(-1)!.t);) {
    while (i + 1 < all.length && all[i + 1]!.t <= at) i++;
    out.push(all[i]!);
    at += STEP_MS;
  }
  return out;
};

const SEVERE = 'plank.hipSagSevere';
const SAG = 'plank.hipSag';
/** The knee is off the floor from here on (plank.json). */
const KNEE_UP = 0.055;

/** A good hold: two seconds of plank-dvids-825280-c, as QC's probe takes. */
const HOLD = (() => {
  const all = clip('plank', 'plank-dvids-825280-c');
  const from = all[Math.floor(all.length / 3)]!.t;
  return all.filter((f) => f.t >= from && f.t < from + 2000);
})();
/**
 * On the toes, propped on the forearms, hips on the floor: the first 0.8 s
 * of plank-dvids-840093-a (its label: lying prone before the plank).
 */
const FLOOR = (() => {
  const all = clip('plank', 'plank-dvids-840093-a');
  return all.filter((f) => f.t - all[0]!.t <= 800);
})();
/** The preview set of the web demo, a steady plank. */
const STEADY = clip('plank', 'plank-dvids-825280-a').slice(0, 400);

type Change = (lm: Landmark[], aspect: number) => void;
type Part = [ms: number, src: readonly PoseFrame[], change?: Change];

/** Each part's frames in a loop for its time, one after the other. */
function play(parts: readonly Part[]): PoseFrame[] {
  const out: PoseFrame[] = [];
  let t = 0;
  for (const [ms, src, change] of parts) {
    const end = t + ms;
    for (let i = 0; t < end - 1e-6; t += STEP_MS, i++) {
      const f = src[i % src.length]!;
      const lm = f.lm.map((p) => ({ ...p }));
      change?.(lm, f.width / f.height);
      out.push({ ...f, t, lm });
    }
  }
  return out;
}

type Seen = {
  t: number;
  faults: string[];
  kneeClearance: number;
  sagDeg: number;
  heldMs: number;
  stop: ReturnType<typeof holdStop>;
};

function run(frames: readonly PoseFrame[], def: ExerciseDef = PLANK) {
  const engine = new ExerciseEngine(def, { source: frames[0]!.src });
  const events: EngineEvent[] = [];
  const seen: Seen[] = [];
  for (const f of frames) {
    events.push(...engine.process(f));
    const s = engine.snapshot();
    seen.push({
      t: f.t,
      faults: s.activeFaults,
      kneeClearance: s.angles.kneeClearance!,
      sagDeg: 180 - s.angles.body!,
      heldMs: s.hold.heldMs,
      stop: holdStop(def, f.lm, s, f.width / f.height),
    });
  }
  const onsets = events.flatMap((e) => (e.type === 'FORM_FAULT' ? [e] : []));
  return {
    seen,
    onsets,
    view: engine.snapshot().viewMismatch,
    of: (id: string) => onsets.filter((e) => e.ruleId === id),
    from: (t: number) => seen.filter((x) => x.t >= t - 1e-6),
  };
}

const LEGS = [
  [11, 23, 25, 27, 13, 31],
  [12, 24, 26, 28, 14, 32],
] as const;

/** How far a-b-c is from a straight line, degrees. */
function bend(a: Landmark, b: Landmark, c: Landmark, aspect: number): number {
  const u = [(a.x - b.x) * aspect, a.y - b.y] as const;
  const w = [(c.x - b.x) * aspect, c.y - b.y] as const;
  const cos = (u[0] * w[0] + u[1] * w[1]) / Math.hypot(...u) / Math.hypot(...w);
  return 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Moves a joint down by `lo`..`hi` until `read` reaches `target`. */
function lower(
  set: (by: number) => void,
  read: () => number,
  target: number,
  lo: number,
  hi: number
): void {
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    set(mid);
    if (read() > target) hi = mid;
    else lo = mid;
  }
}

/**
 * Hips lowered until shoulder-hip-ankle is bent by `sagDeg`, then the knee
 * lowered from the hip-ankle line until the leg is bent by `kneeDeg`.
 */
const sagging =
  (sagDeg: () => number, kneeDeg: () => number = () => 0): Change =>
  (lm, aspect) => {
    const [sag, knee] = [sagDeg(), kneeDeg()];
    for (const [s, h, k, a] of LEGS) {
      const [S, H, K, A] = [lm[s]!, lm[h]!, lm[k]!, lm[a]!];
      const line = S.y + ((A.y - S.y) * (H.x - S.x)) / (A.x - S.x);
      lower(
        (by) => (H.y = line + by),
        () => bend(S, H, A, aspect),
        sag,
        0,
        0.4
      );
      const straight = H.y + ((A.y - H.y) * (K.x - H.x)) / (A.x - H.x);
      K.y = straight;
      if (knee > 0)
        lower(
          (by) => (K.y = straight + by),
          () => bend(H, K, A, aspect),
          knee,
          0,
          0.3
        );
    }
  };

/** Height of the knee above the line from elbow to toes, over its length. */
function clearance(
  lm: readonly Landmark[],
  aspect: number,
  [, , k, , e, toe]: (typeof LEGS)[number]
): number {
  const at = (i: number) => ({ x: lm[i]!.x * aspect, y: lm[i]!.y });
  const [K, E, T] = [at(k), at(e), at(toe)];
  const [l, r] = E.x <= T.x ? [E, T] : [T, E];
  const cross = (r.x - l.x) * (K.y - l.y) - (r.y - l.y) * (K.x - l.x);
  return -cross / ((T.x - E.x) ** 2 + (T.y - E.y) ** 2);
}

/** The knee moved until it clears the floor line by `target()`. */
const kneeAt =
  (target: () => number): Change =>
  (lm, aspect) => {
    const want = target();
    for (const leg of LEGS) {
      const K = lm[leg[2]]!;
      const y = K.y;
      lower(
        (by) => (K.y = y + by),
        () => -clearance(lm, aspect, leg),
        -want,
        -0.3,
        0.3
      );
    }
  };

/**
 * Down on the knees, straight from the shoulders to them, shins back: the
 * bend of the web demo's own test (plank.test.ts, `onKnees`).
 */
const onKnees: Change = (lm) => {
  const floor = Math.max(lm[13]!.y, lm[31]!.y);
  for (const [s, h, k, a] of LEGS) {
    const [S, H, K, A] = [lm[s]!, lm[h]!, lm[k]!, lm[a]!];
    K.y = floor - 0.01;
    H.y = S.y + ((K.y - S.y) * (H.x - S.x)) / (K.x - S.x);
    A.y = floor - 0.02;
  }
};

const SEEDS = [1, 2, 3, 4, 5];

describe('hips sunk to the floor (QC-R23 S1)', () => {
  it('after a hold they get the safety line, within 2.5 s', () => {
    const r = run(
      play([
        [8000, HOLD],
        [20_000, FLOOR],
      ])
    );
    // The posture: the knees are down, by the measure of the clock.
    const down = r.from(8500);
    expect(Math.max(...down.map((x) => x.kneeClearance))).toBeLessThan(0.03);
    const severe = r.of(SEVERE);
    expect(severe).toHaveLength(1);
    expect(severe[0]).toMatchObject({
      severity: 'danger',
      cueConcept: 'hips-up-now',
      announce: true,
    });
    expect(severe[0]!.t - 8000).toBeLessThanOrEqual(2500);
    // It stays for as long as the hips are down, and the clock stands.
    const after = r.from(severe[0]!.t);
    expect(after.every((x) => x.faults.includes(SEVERE))).toBe(true);
    expect(after.every((x) => x.stop === 'posture')).toBe(true);
    expect(r.seen.at(-1)!.heldMs).toBeLessThan(8000);
  });

  it('a person lying there before any hold is told nothing', () => {
    // The same frames: in their clip the person lies down before the plank.
    const r = run(play([[20_000, FLOOR]]));
    expect(r.onsets).toEqual([]);
    expect(r.seen.at(-1)!.heldMs).toBe(0);
  });

  it('a good hold is told nothing', () => {
    const r = run(play([[20_000, HOLD]]));
    expect(r.onsets).toEqual([]);
    expect(r.seen.at(-1)!.heldMs).toBeGreaterThan(19_000);
  });
});

/**
 * R24 (QC-R23 5.5), four more people. Hips on the floor under a trunk that
 * is propped up narrow the picture of the trunk, so the engine takes the
 * camera for one in front, and it used to stop judging there: the safety
 * line never came for three of these five clips.
 */
describe('hips on the floor, four more people', () => {
  const after = (frames: PoseFrame[], ms: number) =>
    run(
      play([
        [8000, HOLD],
        [ms, frames],
      ])
    );

  it.each([
    '154524-cobra-a',
    '154524-cobra-b',
    '154524-cobra-c',
    '154524-prop',
    '923591-cobra',
  ])('after a hold the safety line comes within 3.5 s: %s', (id) => {
    const severe = after(prone(id, 'sunk'), 12_000).of(SEVERE);
    expect(severe[0]).toMatchObject({
      severity: 'danger',
      cueConcept: 'hips-up-now',
      announce: true,
    });
    expect(severe[0]!.t - 8000).toBeLessThanOrEqual(3500);
  });

  it('seen as from the front, only the danger is told, and why it stands', () => {
    const r = after(prone('154524-cobra-b', 'sunk'), 12_000);
    const [severe] = r.of(SEVERE);
    // The camera stands at the side; the trunk that rises looks shorter.
    expect(r.view).toBe('front');
    const told = r.from(severe!.t);
    expect(told.every((x) => x.faults.includes(SEVERE))).toBe(true);
    expect(told.every((x) => x.stop === 'posture')).toBe(true);
    expect(told.at(-1)!.faults).toEqual([SEVERE]);
  });

  it('without a hold before, a camera in front is not judged', () => {
    const r = run(play([[12_000, prone('154524-prop', 'sunk')]]));
    expect(r.seen.at(-1)!.heldMs).toBe(0);
    expect(r.of(SEVERE)).toEqual([]);
  });

  it.each([
    ['154390-knees-a', 'knees'],
    ['154390-knees-b', 'knees'],
    ['154450-knees-a', 'knees'],
    ['154450-knees-b', 'knees'],
    ['154450-knees-c', 'knees'],
    ['154524-knees', 'knees'],
    ['1016258-high', 'straight-arm'],
    ['154524-high', 'straight-arm'],
    ['283728-high', 'straight-arm'],
    ['551422-high', 'straight-arm'],
    ['640233-high', 'straight-arm'],
  ])('a straight trunk is told nothing: %s (%s)', (id, posture) => {
    const r = after(prone(id, posture), 12_000);
    expect(r.of(SAG)).toEqual([]);
    expect(r.of(SEVERE)).toEqual([]);
  });
});

describe('knees on the floor with a straight trunk are no sag (d0388ef)', () => {
  const told = (r: ReturnType<typeof run>, from: number, to: number) => {
    const part = r.seen.filter((x) => x.t >= from + 1000 && x.t < to);
    // No card, the clock stands, and the reason is the posture (the knees).
    expect(part.flatMap((x) => x.faults)).toEqual([]);
    expect(part.at(-1)!.heldMs).toBe(part[0]!.heldMs);
    return part;
  };

  it('the preview set, bent onto its knees', () => {
    const r = run(
      play([
        [6000, STEADY],
        [12_000, STEADY, onKnees],
        [10_000, STEADY],
      ])
    );
    expect(r.onsets).toEqual([]);
    const part = told(r, 6000, 18_000);
    expect(part.every((x) => x.kneeClearance < KNEE_UP)).toBe(true);
    expect(part.every((x) => x.stop === 'posture')).toBe(true);
    // Up again, the clock goes on.
    expect(r.seen.at(-1)!.heldMs).toBeGreaterThan(part[0]!.heldMs + 8000);
  });

  it.each(['pushup-mmfit-w19-s1', 'pushup-mmfit-w19-s2'])(
    'a real person on the knees after a hold: %s',
    (id) => {
      const knees = clip('pushup', id);
      const ms = knees.length * STEP_MS;
      const r = run(
        play([
          [8000, HOLD],
          [ms, knees],
        ])
      );
      expect(r.onsets).toEqual([]);
      const part = told(r, 8000, 8000 + ms);
      expect(part.every((x) => x.kneeClearance < KNEE_UP)).toBe(true);
      // Feet in the air at times: then the reason is the feet, never none.
      expect(part.every((x) => x.stop !== null)).toBe(true);
      expect(part.filter((x) => x.stop === 'posture').length).toBeGreaterThan(
        part.length / 2
      );
    }
  );
});

describe('a knee that hovers at the floor does not restart a sag', () => {
  /** A 30 degree sag whose knee clears the floor line by about `median`. */
  const hovering = (seed: number, median: number, sigma: number): Change => {
    const normal = seededNormal(seed);
    const sag = sagging(() => 30);
    const knee = kneeAt(() => median + sigma * normal());
    return (lm, aspect) => {
      sag(lm, aspect);
      knee(lm, aspect);
    };
  };

  // The engine smooths the joints: 0.009 on the knee reaches it as 0.003.
  it.each([
    ['around 0.060, as the engine sees it', 0.06, 0.009, 15],
    ['at the threshold itself', KNEE_UP, 0.003, 200],
  ] as const)('after a hold, %s', (_, median, sigma, least) => {
    for (const seed of SEEDS) {
      const r = run(
        play([
          [6000, STEADY],
          [20_000, STEADY, hovering(seed, median, sigma)],
        ])
      );
      const part = r.from(6500);
      expect(Math.min(...part.map((x) => x.sagDeg))).toBeGreaterThanOrEqual(28);
      // The knee really is on both sides of the threshold.
      const under = part.filter((x) => x.kneeClearance < KNEE_UP).length;
      expect(under).toBeGreaterThanOrEqual(least);
      expect(part.length - under).toBeGreaterThanOrEqual(least);
      // One fault, in time, never started anew.
      expect(r.of(SEVERE)).toHaveLength(1);
      expect(r.of(SEVERE)[0]!.t - 6000).toBeLessThanOrEqual(3000);
      const after = r.from(r.of(SEVERE)[0]!.t);
      expect(after.every((x) => x.faults.includes(SEVERE))).toBe(true);
    }
  });

  it('before any hold: frames with the knee down do not tell, nor restart', () => {
    for (const seed of SEEDS) {
      const r = run(play([[20_000, STEADY, hovering(seed, KNEE_UP, 0.003)]]));
      const under = r.seen.filter((x) => x.kneeClearance < KNEE_UP).length;
      expect(under).toBeGreaterThanOrEqual(200);
      expect(r.of(SEVERE)).toHaveLength(1);
      expect(r.of(SEVERE)[0]!.t).toBeLessThanOrEqual(3000);
    }
  });

  it('the correction of a lesser sag stays while the knees are bent', () => {
    // 21 to 23 degrees; knees bent until they are under the threshold.
    for (const seed of SEEDS) {
      const normal = seededNormal(seed);
      // Within 2 degrees, most often in the middle.
      const span = () => 1 + Math.max(-1, Math.min(1, normal() / 2));
      const change = sagging(
        () => 21 + span(),
        () => 20 + span()
      );
      const r = run(
        play([
          [6000, STEADY],
          [(575 * 1000) / 30, STEADY, change],
        ])
      );
      const part = r.from(6000);
      expect(part).toHaveLength(575);
      const under = part.filter((x) => x.kneeClearance < KNEE_UP).length;
      expect(under / part.length).toBeGreaterThan(0.9);
      const shown = part.filter((x) => x.faults.includes(SAG)).length;
      expect(shown / part.length).toBeGreaterThanOrEqual(0.9);
      expect(r.of(SEVERE)).toEqual([]);
    }
  });
});

/** Synthetic visibility perturbation over allowed study joints (not holdout).
 * Duplicate the more visible complete side, then hide only its near knee.
 * Geometry stays that of the chosen side, with the original two sides'
 * shoulder offset for view estimation. */
const oneKneeHidden =
  (mirror: boolean): Change =>
  (lm) => {
    if (mirror) for (const p of lm) p.x = 1 - p.x;
    const pairs = [
      [11, 12],
      [13, 14],
      [15, 16],
      [23, 24],
      [25, 26],
      [27, 28],
      [31, 32],
    ] as const;
    const visibility = (side: 0 | 1) =>
      Math.min(...pairs.map((p) => lm[p[side]]!.v));
    const near = visibility(0) >= visibility(1) ? 0 : 1;
    if (visibility(near) < 0.3) return;
    for (const [left, right] of pairs) {
      const p = { ...lm[near === 0 ? left : right]! };
      const offset = lm[right]!.x - lm[left]!.x;
      lm[left] = { ...p, v: 0.95 };
      lm[right] = { ...p, x: p.x + offset, v: 0.8 };
    }
    lm[25]!.v = 0;
  };

const reflect: Change = (lm) => {
  for (const p of lm) p.x = 1 - p.x;
};

describe('F9: a visible alternate knee must not be ignored', () => {
  for (const mirror of [false, true]) {
    it.each(['154524-cobra-c', '923591-cobra', '154524-prop'])(
      'sunk after a hold, one knee hidden, mirrored=' + mirror + ': %s',
      (id) => {
        const r = run(
          play([
            [8000, HOLD, mirror ? reflect : undefined],
            [12_000, prone(id, 'sunk'), oneKneeHidden(mirror)],
          ])
        );
        const severe = r.of(SEVERE);
        expect(severe[0]).toMatchObject({ severity: 'danger', announce: true });
        expect(severe[0]!.t - 8000).toBeLessThanOrEqual(5000);
      }
    );
    it.each(['154390-knees-a', '154450-knees-b', '154524-knees'])(
      'straight trunk on knees, mirrored=' + mirror + ': %s',
      (id) => {
        const r = run(
          play([
            [8000, HOLD, mirror ? reflect : undefined],
            [12_000, prone(id, 'knees'), oneKneeHidden(mirror)],
          ])
        );
        expect(r.of(SEVERE)).toEqual([]);
      }
    );
  }
});
