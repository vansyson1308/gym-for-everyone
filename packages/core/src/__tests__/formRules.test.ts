import { describe, expect, it } from '@jest/globals';
import type { AngleDef, FormRule } from '../exercise';
import { FaultTracker, RuleEvaluator, type RuleContext } from '../formRules';
import { AngleMeter, estimateView, facingDirection } from '../measures';
import { LANDMARK_COUNT, type Landmark } from '../pose';
import { frontBody, sideBody, toLandmarks, type BodyPoints } from '../synth';
import { squatBody } from './helpers';

const ASPECT = 720 / 1280;

function ctx(
  points: BodyPoints,
  angleDefs: AngleDef[] = [],
  extra: Partial<RuleContext> = {},
  render: Parameters<typeof toLandmarks>[1] = { mirrorFarSide: 0.5 }
): RuleContext {
  const lm = toLandmarks(points, { aspect: ASPECT, ...render });
  const meter = new AngleMeter(angleDefs, 0.3);
  return {
    t: 0,
    lm,
    aspect: ASPECT,
    angles: meter.measure(lm, ASPECT),
    angleDefs: new Map(angleDefs.map((a) => [a.id, a])),
    phase: null,
    view: estimateView(lm, ASPECT, 0.3),
    minVisibility: 0.3,
    ...extra,
  };
}

function read(rule: FormRule, c: RuleContext) {
  return new RuleEvaluator([rule]).evaluate(c).get(rule.id);
}

const base = { severity: 'warn' as const, cueConcept: 'x' };

const plank = (sag: number) =>
  sideBody({
    ankle: { x: 0.08, y: 0.7 },
    facing: 1,
    shin: 80,
    thigh: 80 + sag,
    torso: 80 - sag,
    upperArm: 180,
    forearm: 90,
  });

describe('form rule types', () => {
  it('angleRange flags values outside the bounds', () => {
    const angles: AngleDef[] = [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ];
    const rule: FormRule = {
      ...base,
      id: 'a.b',
      type: 'angleRange',
      angle: 'knee',
      min: 100,
    };
    expect(read(rule, ctx(squatBody(90, 20), angles))?.violating).toBe(true);
    expect(read(rule, ctx(squatBody(150, 10), angles))?.violating).toBe(false);
    // Unknown angle → not measurable.
    expect(
      read({ ...rule, angle: 'nope' }, ctx(squatBody(90, 20), angles))
    ).toBeNull();
  });

  it('a rule with `when` is over once that is measured to be broken (R23)', () => {
    const rule: FormRule = {
      ...base,
      id: 'p.sag',
      type: 'lineDeviation',
      points: ['shoulder', 'hip', 'ankle'],
      maxDeg: 10,
      when: [{ angle: 'up', min: 0.05 }],
    };
    const at = (up: number) => ({ ...ctx(plank(30)), angles: { up } });
    expect(read(rule, at(0.1))?.violating).toBe(true);
    // Not measured speaks for the rule: the joints it needs are still seen.
    expect(read(rule, at(Number.NaN))?.violating).toBe(true);
    expect(read(rule, at(0.01))).toMatchObject({ violating: false });
  });

  it('a line whose `when` is broken is read to the joint it rests on', () => {
    const line: FormRule = {
      ...base,
      id: 'p.sag',
      type: 'lineDeviation',
      points: ['shoulder', 'hip', 'ankle'],
      maxDeg: 25,
      direction: 'below',
    };
    const gated: FormRule = { ...line, when: [{ angle: 'up', min: 0.05 }] };
    const rule: FormRule = {
      ...gated,
      restsAt: { joint: 'knee', straightDeg: 8, phases: ['hold'] },
    };
    // The knee is measured to be down, after the hold has begun.
    const down = (points: BodyPoints, extra: Partial<RuleContext> = {}) => ({
      ...ctx(points),
      angles: { up: 0.01 },
      phase: 'hold',
      ...extra,
    });
    // Trunk and thighs sag by `sag` at the hips, shins folded back.
    const kneeling = (sag: number) =>
      sideBody({
        ankle: { x: 0.2, y: 0.5 },
        facing: 1,
        shin: 150,
        thigh: 70 + sag,
        torso: 70 - sag,
        upperArm: 180,
        forearm: 180,
      });
    // Straight to the knees: the ankle line is bent, and it is no fault.
    expect(read(line, ctx(kneeling(0)))?.violating).toBe(true);
    expect(read(rule, down(kneeling(0)))).toMatchObject({ violating: false });
    expect(read(rule, down(kneeling(3)))).toMatchObject({ violating: false });
    // Hips sunk although the knees are down: the rule's own line and value.
    for (const body of [kneeling(8), plank(20)]) {
      const own = read(line, ctx(body))!;
      expect(own.violating).toBe(true);
      expect(read(rule, down(body))).toEqual(own);
      // Without `restsAt` the rule is off, as the gate alone has it.
      expect(read(gated, down(body))).toMatchObject({ violating: false });
      // Before the hold nobody can tell it from a person lying down.
      expect(read(rule, down(body, { phase: null }))).toBeNull();
    }
    // Not sunk far enough for the rule's own limit.
    expect(read(rule, down(plank(8)))).toMatchObject({ violating: false });
    // The joint is not seen: not measured, which is not "over".
    const seen = down(kneeling(8));
    const unseen = {
      ...seen,
      lm: seen.lm.map((p, i) => (i === 25 || i === 26 ? { ...p, v: 0 } : p)),
    };
    expect(read(rule, unseen)).toBeNull();
    // The preferred shoulder/hip/ankle side can have an occluded knee.
    // Make the other side measurable, without inventing a knee for the
    // hidden side. Also reflect both sides of the image.
    for (const mirror of [false, true]) {
      for (const body of [kneeling(0), kneeling(8)]) {
        const c = down(body);
        const lm = c.lm.map((p, i) => ({
          ...p,
          x: mirror ? 1 - p.x : p.x,
          v: i === 25 ? 0 : p.v,
        }));
        const both = read(rule, {
          ...c,
          lm: c.lm.map((p) => ({ ...p, x: mirror ? 1 - p.x : p.x })),
        });
        expect(both).toBeDefined();
        expect(both).not.toBeNull();
        expect(read(rule, { ...c, lm })?.violating).toBe(both?.violating);
      }
    }
    // With the knee up the rule reads as it always did.
    const up = { ...ctx(plank(20)), angles: { up: 0.1 } };
    expect(read(rule, up)).toEqual(read(line, ctx(plank(20))));
  });

  it('lineDeviation ends at the knee of a leg that is folded (R23)', () => {
    const line: FormRule = {
      ...base,
      id: 'p.sag',
      type: 'lineDeviation',
      points: ['shoulder', 'hip', 'ankle'],
      maxDeg: 10,
    };
    const onKnee: FormRule = {
      ...line,
      bentAt: { joint: 'knee', overDeg: 30 },
    };
    // Trunk and thighs in one line, `bend` between them, shins folded back.
    const kneeling = (bend: number) =>
      sideBody({
        ankle: { x: 0.2, y: 0.5 },
        facing: 1,
        shin: 150,
        thigh: 70 + bend,
        torso: 70,
        upperArm: 180,
        forearm: 180,
      });
    expect(read(line, ctx(kneeling(0)))?.violating).toBe(true);
    expect(read(onKnee, ctx(kneeling(0)))?.value).toBeCloseTo(0, 0);
    expect(read(onKnee, ctx(kneeling(20)))?.value).toBeCloseTo(20, 0);
    // A straight leg reads as before.
    expect(read(onKnee, ctx(plank(25)))).toEqual(read(line, ctx(plank(25))));
  });

  it('lineDeviation separates sagging from piking hips', () => {
    const sag: FormRule = {
      ...base,
      id: 'p.sag',
      type: 'lineDeviation',
      points: ['shoulder', 'hip', 'ankle'],
      maxDeg: 10,
      direction: 'below',
    };
    const pike: FormRule = { ...sag, id: 'p.pike', direction: 'above' };
    expect(read(sag, ctx(plank(25)))?.violating).toBe(true);
    expect(read(pike, ctx(plank(25)))?.violating).toBe(false);
    expect(read(pike, ctx(plank(-25)))?.violating).toBe(true);
    expect(read(sag, ctx(plank(0)))?.violating).toBe(false);
    expect(read({ ...sag, direction: 'any' }, ctx(plank(-25)))?.violating).toBe(
      true
    );
  });

  it('relativeOffset measures forward offsets in the facing direction', () => {
    const kneeOverToe: FormRule = {
      ...base,
      id: 's.knee',
      type: 'relativeOffset',
      from: 'foot_index',
      to: 'knee',
      axis: 'forward',
      normalizeBy: 'torso',
      max: 0.1,
    };
    const deep = squatBody(70, 40); // shin far forward
    expect(read(kneeOverToe, ctx(deep))?.violating).toBe(true);
    expect(read(kneeOverToe, ctx(squatBody(175, 0)))?.violating).toBe(false);
    // Same body facing the other way gives the same reading.
    const mirrored = Object.fromEntries(
      Object.entries(deep).map(([k, p]) => [k, { x: 0.56 - p!.x, y: p!.y }])
    ) as BodyPoints;
    expect(read(kneeOverToe, ctx(mirrored))?.value).toBeCloseTo(
      read(kneeOverToe, ctx(deep))!.value,
      5
    );
  });

  it('relativeOffset distanceRatio catches knees caving in (front view)', () => {
    const valgus: FormRule = {
      ...base,
      id: 's.valgus',
      type: 'relativeOffset',
      measure: 'distanceRatio',
      numerator: ['left_knee', 'right_knee'],
      denominator: ['left_ankle', 'right_ankle'],
      min: 0.8,
      view: 'front',
    };
    const caving = frontBody({
      hip: { x: 0.28, y: 0.5 },
      ankleSpread: 0.07,
      kneeSpread: 0.035,
    });
    const good = frontBody({
      hip: { x: 0.28, y: 0.5 },
      ankleSpread: 0.07,
      kneeSpread: 0.075,
    });
    const c = ctx(caving, [], {}, {});
    expect(c.view).toBe('front');
    expect(read(valgus, c)?.violating).toBe(true);
    expect(read(valgus, ctx(good, [], {}, {}))?.violating).toBe(false);
    // Side view: the rule is skipped.
    const side = ctx(squatBody(90, 20));
    expect(side.view).toBe('side');
    expect(new RuleEvaluator([valgus]).evaluate(side).has('s.valgus')).toBe(
      false
    );
  });

  it('symmetryDiff compares left and right angles', () => {
    const angles: AngleDef[] = [
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'] },
    ];
    const rule: FormRule = {
      ...base,
      id: 'l.sym',
      type: 'symmetryDiff',
      angle: 'elbow',
      maxDiffDeg: 20,
    };
    const uneven = frontBody({
      hip: { x: 0.28, y: 0.5 },
      leftArmRaise: 90,
      rightArmRaise: 40,
    });
    const even = frontBody({ hip: { x: 0.28, y: 0.5 }, armRaise: 90 });
    // Straight arms → elbows ~180 on both sides even when raised unevenly.
    expect(read(rule, ctx(even, angles, {}, {}))?.violating).toBe(false);
    const shoulders: AngleDef[] = [
      { id: 'arm', points: ['hip', 'shoulder', 'elbow'] },
    ];
    const r2: FormRule = { ...rule, angle: 'arm' };
    const reading = read(r2, ctx(uneven, shoulders, {}, {}));
    expect(reading?.violating).toBe(true);
    expect(reading!.value).toBeGreaterThan(40);
  });

  it('velocity flags angles changing too fast', () => {
    const angles: AngleDef[] = [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ];
    const rule: FormRule = {
      ...base,
      id: 'c.fast',
      type: 'velocity',
      angle: 'knee',
      maxDegPerSec: 200,
    };
    const ev = new RuleEvaluator([rule]);
    expect(
      ev.evaluate(ctx(squatBody(170, 5), angles, { t: 0 })).get('c.fast')
    ).toBeNull();
    const slow = ev
      .evaluate(ctx(squatBody(165, 5), angles, { t: 100 }))
      .get('c.fast');
    expect(slow?.violating).toBe(false);
    const fast = ev
      .evaluate(ctx(squatBody(100, 5), angles, { t: 133 }))
      .get('c.fast');
    expect(fast?.violating).toBe(true);
  });

  it('landmarkMissing flags joints out of view', () => {
    const rule: FormRule = {
      ...base,
      id: 's.feet',
      type: 'landmarkMissing',
      landmarks: ['ankle', 'foot_index'],
      minVisibility: 0.5,
    };
    const body = squatBody(170, 5);
    expect(read(rule, ctx(body))?.violating).toBe(false);
    const noFeet = { ...body };
    delete noFeet.LEFT_ANKLE;
    delete noFeet.LEFT_FOOT_INDEX;
    expect(read(rule, ctx(noFeet, [], {}, {}))?.violating).toBe(true);
  });

  it('applies rules only in their phases', () => {
    const angles: AngleDef[] = [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ];
    const rule: FormRule = {
      ...base,
      id: 'a.p',
      type: 'angleRange',
      angle: 'knee',
      min: 100,
      phases: ['down'],
    };
    const ev = new RuleEvaluator([rule]);
    expect(
      ev.evaluate(ctx(squatBody(90, 20), angles, { phase: 'up' })).size
    ).toBe(0);
    expect(
      ev.evaluate(ctx(squatBody(90, 20), angles, { phase: null })).size
    ).toBe(0);
    expect(
      ev.evaluate(ctx(squatBody(90, 20), angles, { phase: 'down' })).size
    ).toBe(1);
  });

  it('with inZone, needs the frame inside the phase zone', () => {
    const angles: AngleDef[] = [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ];
    const rule: FormRule = {
      ...base,
      id: 'a.z',
      type: 'angleRange',
      angle: 'knee',
      min: 100,
      phases: ['down'],
      inZone: true,
    };
    const ev = new RuleEvaluator([rule]);
    const body = squatBody(90, 20);
    // Last accepted phase is still "down" but the frame is between zones.
    expect(
      ev.evaluate(ctx(body, angles, { phase: 'down', observedPhase: null }))
        .size
    ).toBe(0);
    expect(
      ev.evaluate(ctx(body, angles, { phase: 'up', observedPhase: 'down' }))
        .size
    ).toBe(1);
  });
});

describe('FaultTracker', () => {
  const rule: FormRule = {
    ...base,
    id: 'a.b',
    type: 'angleRange',
    angle: 'x',
    min: 0,
    minDurationMs: 200,
    cooldownMs: 1000,
  };
  const on = new Map([['a.b', { violating: true, value: 1 }]]);
  const off = new Map([['a.b', { violating: false, value: 0 }]]);

  it('needs persistence and rate-limits announcements', () => {
    const ft = new FaultTracker([rule]);
    expect(ft.update(on, 0)).toHaveLength(0);
    expect(ft.update(on, 100)).toHaveLength(0);
    const first = ft.update(on, 250);
    expect(first).toHaveLength(1);
    expect(first[0]!.announce).toBe(true);
    expect(ft.activeIds.has('a.b')).toBe(true);
    expect(ft.update(on, 400)).toHaveLength(0); // still active, no repeat
    ft.update(off, 500);
    ft.update(on, 600);
    const again = ft.update(on, 900);
    expect(again).toHaveLength(1);
    expect(again[0]!.announce).toBe(false); // inside cooldown
    ft.update(off, 1000);
    ft.update(on, 1500);
    expect(ft.update(on, 1800)[0]!.announce).toBe(true);
    ft.reset();
    expect(ft.activeIds.size).toBe(0);
  });

  it('records a speak:false rule but never announces it (R06)', () => {
    const ft = new FaultTracker([{ ...rule, speak: false }]);
    ft.update(on, 0);
    const first = ft.update(on, 250);
    expect(first).toHaveLength(1);
    expect(first[0]!.announce).toBe(false);
    expect(ft.activeIds.has('a.b')).toBe(true);
    ft.update(off, 2000);
    ft.update(on, 3000);
    expect(ft.update(on, 3300)[0]!.announce).toBe(false);
  });

  it('keeps a fault over frames nobody could measure, for holds (R23)', () => {
    const unseen = new Map([['a.b', null]]);
    const ft = new FaultTracker([rule], undefined, undefined, 500);
    ft.update(on, 0);
    ft.update(unseen, 100);
    expect(ft.update(on, 250)).toHaveLength(1);
    ft.update(unseen, 600);
    expect(ft.activeIds.has('a.b')).toBe(true);
    ft.update(new Map(), 700); // nobody found
    expect(ft.activeIds.has('a.b')).toBe(true);
    ft.update(unseen, 750); // 500 ms since it was seen
    expect(ft.activeIds.has('a.b')).toBe(false);
    ft.update(on, 800);
    ft.update(off, 850); // seen to be over: at once
    ft.update(on, 900);
    expect(ft.update(on, 1050)).toHaveLength(0);
  });

  it('treats unmeasurable readings as clear', () => {
    const ft = new FaultTracker([rule]);
    ft.update(on, 0);
    ft.update(new Map([['a.b', null]]), 100);
    expect(ft.update(on, 250)).toHaveLength(0);
  });
});

describe('view and facing', () => {
  it('estimates the camera view from body proportions', () => {
    const front = toLandmarks(frontBody({ hip: { x: 0.28, y: 0.5 } }), {
      aspect: ASPECT,
    });
    const side = toLandmarks(squatBody(170, 5), {
      aspect: ASPECT,
      mirrorFarSide: 0.5,
    });
    expect(estimateView(front, ASPECT, 0.3)).toBe('front');
    expect(estimateView(side, ASPECT, 0.3)).toBe('side');
    const empty: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
      x: 0,
      y: 0,
      v: 0,
    }));
    expect(estimateView(empty, ASPECT, 0.3)).toBeNull();
  });

  it('finds the facing direction from the feet', () => {
    const lm = toLandmarks(squatBody(170, 5), { aspect: ASPECT });
    expect(facingDirection(lm, 'left', 0.3)).toBe(1);
    expect(facingDirection(lm, 'right', 0.3)).toBe(0);
  });
});

describe('AngleMeter side choices', () => {
  it('combines both sides with mean, min and max', () => {
    const body = frontBody({
      hip: { x: 0.28, y: 0.5 },
      leftArmRaise: 90,
      rightArmRaise: 30,
    });
    const lm = toLandmarks(body, { aspect: ASPECT });
    const pts: [string, string, string] = ['hip', 'shoulder', 'wrist'];
    const meter = new AngleMeter(
      [
        { id: 'l', points: pts, side: 'left' },
        { id: 'r', points: pts, side: 'right' },
        { id: 'mean', points: pts, side: 'mean' },
        { id: 'min', points: pts, side: 'min' },
        { id: 'max', points: pts, side: 'max' },
      ],
      0.3
    );
    const a = meter.measure(lm, ASPECT);
    expect(Math.abs(a.l! - a.r!)).toBeGreaterThan(40);
    expect(a.min).toBeCloseTo(Math.min(a.l!, a.r!), 5);
    expect(a.max).toBeCloseTo(Math.max(a.l!, a.r!), 5);
    expect(a.mean).toBeCloseTo((a.l! + a.r!) / 2, 5);
  });
});
