import { describe, expect, it } from '@jest/globals';
import {
  APPLE_VISION_JOINTS,
  APPLE_VISION_MISSING,
  APPLE_VISION_TO_MEDIAPIPE,
} from '../appleVision';
import { checkExerciseDef } from '../checkExercise';
import {
  repOutcome,
  romPercent,
  RunningStd,
  scoreRep,
  summarize,
  type RepRecord,
} from '../metrics';
import { classifyPhase, PhaseDebouncer } from '../phases';
import { LANDMARK_COUNT, LM, type Landmark } from '../pose';
import { isPostureFamily, PostureGate } from '../posture';
import { frontBody, sideBody, toLandmarks } from '../synth';
import { squatBody, squatDef } from './helpers';

const ASPECT = 720 / 1280;
const lmOf = (p: Parameters<typeof toLandmarks>[0]) =>
  toLandmarks(p, { aspect: ASPECT, mirrorFarSide: 0.5 });

describe('posture families', () => {
  const standing = lmOf(squatBody(178, 5));
  const plank = lmOf(
    sideBody({
      ankle: { x: 0.08, y: 0.7 },
      facing: 1,
      shin: 80,
      thigh: 80,
      torso: 80,
    })
  );
  const front = toLandmarks(frontBody({ hip: { x: 0.28, y: 0.5 } }), {
    aspect: ASPECT,
  });
  const empty: Landmark[] = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: 0,
    y: 0,
    v: 0,
  }));

  it('recognizes standing, prone and seated shapes', () => {
    expect(isPostureFamily(standing, 'standingUpright', 0.3)).toBe(true);
    expect(isPostureFamily(front, 'standingUpright', 0.3)).toBe(true);
    expect(isPostureFamily(plank, 'standingUpright', 0.3)).toBe(false);
    expect(isPostureFamily(plank, 'horizontalProne', 0.3)).toBe(true);
    expect(isPostureFamily(plank, 'supine', 0.3)).toBe(true);
    expect(isPostureFamily(standing, 'horizontalProne', 0.3)).toBe(false);
    expect(isPostureFamily(standing, 'seated', 0.3)).toBe(false);
    expect(isPostureFamily(plank, 'sidePlank', 0.3)).toBe(false);
    expect(isPostureFamily(standing, 'inverted', 0.3)).toBe(false);
    expect(isPostureFamily(standing, 'kneeling', 0.3)).toBe(false);
    expect(isPostureFamily(empty, 'none', 0.3)).toBe(true);
    expect(isPostureFamily(empty, 'standingUpright', 0.3)).toBe(false);
  });

  it('recognizes kneeling on all fours', () => {
    const lm = empty.map((p) => ({ ...p }));
    const set = (i: number, x: number, y: number) => (lm[i] = { x, y, v: 0.9 });
    set(LM.LEFT_SHOULDER, 0.7, 0.6);
    set(LM.LEFT_HIP, 0.4, 0.62);
    set(LM.LEFT_KNEE, 0.4, 0.8);
    set(LM.LEFT_ANKLE, 0.2, 0.82);
    expect(isPostureFamily(lm, 'kneeling', 0.3)).toBe(true);
  });

  it('recognizes an inverted V (downward dog)', () => {
    const lm = [...empty].map((p) => ({ ...p }));
    const set = (i: number, x: number, y: number) => (lm[i] = { x, y, v: 0.9 });
    set(LM.LEFT_SHOULDER, 0.7, 0.75);
    set(LM.RIGHT_SHOULDER, 0.71, 0.75);
    set(LM.LEFT_HIP, 0.5, 0.45);
    set(LM.RIGHT_HIP, 0.51, 0.45);
    set(LM.LEFT_ANKLE, 0.3, 0.8);
    set(LM.RIGHT_ANKLE, 0.31, 0.8);
    expect(isPostureFamily(lm, 'inverted', 0.3)).toBe(true);
  });

  it('gates with time hysteresis', () => {
    const gate = new PostureGate({
      family: 'standingUpright',
      minVisibility: 0.3,
    });
    expect(gate.update(true, 0)).toBeNull();
    expect(gate.update(true, 350)).toBe('ok');
    expect(gate.update(false, 400)).toBeNull();
    expect(gate.failingFor(900)).toBe(500);
    expect(gate.update(false, 1450)).toBe('lost');
    expect(gate.state).toBe('lost');
    gate.reset();
    expect(gate.state).toBe('unknown');
  });

  it('requires the listed joints to be visible', () => {
    const gate = new PostureGate({
      family: 'standingUpright',
      minVisibility: 0.3,
      required: ['ankle'],
    });
    expect(gate.check(standing, 'left')).toBe(true);
    const noAnkle = standing.map((p, i) =>
      i === LM.LEFT_ANKLE ? { ...p, v: 0 } : p
    );
    expect(gate.check(noAnkle, 'left')).toBe(false);
  });
});

describe('phases', () => {
  const phases = [
    { id: 'up', when: [{ angle: 'knee', min: 155 }] },
    { id: 'down', when: [{ angle: 'knee', max: 120 }] },
  ];

  it('classifies by the first matching phase', () => {
    expect(classifyPhase(phases, { knee: 170 })).toBe('up');
    expect(classifyPhase(phases, { knee: 100 })).toBe('down');
    expect(classifyPhase(phases, { knee: 140 })).toBeNull();
    expect(classifyPhase(phases, { knee: Number.NaN })).toBeNull();
    expect(classifyPhase(phases, {})).toBeNull();
  });

  it('debounces phase changes', () => {
    const d = new PhaseDebouncer(100);
    expect(d.update('up', 0)).toBeNull();
    expect(d.update('up', 120)).toBe('up');
    expect(d.update(null, 150)).toBeNull();
    expect(d.current).toBe('up');
    expect(d.update('down', 200)).toBeNull();
    expect(d.update('up', 250)).toBeNull(); // blip cancelled
    expect(d.update('down', 300)).toBeNull();
    expect(d.update('down', 420)).toBe('down');
  });
});

describe('metrics', () => {
  it('scores reps from faults and missing range', () => {
    expect(scoreRep([], 100)).toBe(100);
    expect(scoreRep([{ severity: 'warn' }], 100)).toBe(85);
    expect(scoreRep([{ severity: 'info' }], null)).toBe(100);
    expect(scoreRep([{ severity: 'danger' }, { severity: 'warn' }], 60)).toBe(
      25
    );
    expect(
      scoreRep(
        [
          { severity: 'danger' },
          { severity: 'danger' },
          { severity: 'danger' },
        ],
        0
      )
    ).toBe(0);
  });

  it('classifies rep outcomes', () => {
    expect(repOutcome([], 90, 80)).toBe('valid');
    expect(repOutcome([], 70, 80)).toBe('partial');
    expect(repOutcome([{ severity: 'danger' }], 100, 80)).toBe('rejected');
    expect(repOutcome([], null, null)).toBe('valid');
  });

  it('computes ROM % in either direction', () => {
    expect(romPercent(175, 90, 90)).toBe(100);
    expect(romPercent(175, 90, 132.5)).toBeCloseTo(50);
    expect(romPercent(20, 170, 170)).toBe(100);
    expect(romPercent(20, 170, 0)).toBe(0);
    expect(romPercent(50, 50, 10)).toBe(100);
  });

  const rep = (
    i: number,
    ms: number,
    score: number,
    l?: number,
    r?: number
  ): RepRecord => ({
    index: i,
    startT: i * 3000,
    endT: i * 3000 + ms,
    countT: i * 3000 + ms,
    durationMs: ms,
    outcome: 'valid',
    formScore: score,
    romPct: 100,
    romAngle: 90,
    tempo: { downMs: ms / 2, bottomMs: 0, upMs: ms / 2 },
    romLeftPct: l ?? null,
    romRightPct: r ?? null,
    faults: score < 100 ? [{ ruleId: 'x.y', severity: 'warn' }] : [],
    slow: false,
  });

  it('detects fatigue from slowing tempo and falling scores', () => {
    const reps = [1, 2, 3, 4, 5, 6].map((i) =>
      rep(i, 1500 + i * 200, 110 - i * 10)
    );
    const s = summarize('rep', reps, null);
    expect(s.fatigue!.likely).toBe(true);
    expect(s.fatigue!.tempoChangePct).toBeGreaterThan(20);
    expect(s.faults).toEqual([{ ruleId: 'x.y', severity: 'warn', count: 5 }]);
    expect(s.tutMs).toBe(reps.reduce((a, r) => a + r.durationMs, 0));
  });

  it('reports left/right balance and hold summaries', () => {
    const s = summarize('rep', [rep(1, 2000, 100, 100, 80)], null);
    expect(s.balanceDiffPct).toBe(20);
    expect(s.fatigue).toBeNull();
    const h = summarize('hold', [], {
      heldMs: 30000,
      breaks: 1,
      stability: 90,
    });
    expect(h.tutMs).toBe(30000);
    expect(h.avgFormScore).toBeNull();
    expect(h.tempo).toBeNull();
  });

  it('computes running standard deviation', () => {
    const s = new RunningStd();
    [2, 4, 4, 4, 5, 5, 7, 9].forEach((x) => s.push(x));
    expect(s.std).toBeCloseTo(2.138, 3);
    s.reset();
    expect(s.std).toBe(0);
  });
});

describe('checkExerciseDef', () => {
  it('accepts a consistent definition', () => {
    expect(checkExerciseDef(squatDef())).toEqual([]);
  });

  it('reports broken references', () => {
    const def = squatDef({
      repSequence: ['up', 'bottom', 'bottom'],
      formRules: [
        {
          id: 'other.rule',
          type: 'angleRange',
          angle: 'nope',
          severity: 'warn',
          cueConcept: 'x',
        },
        {
          id: 'squat.sym',
          type: 'symmetryDiff',
          angle: 'kneeL',
          maxDiffDeg: 10,
          severity: 'info',
          cueConcept: 'x',
          phases: ['middle'],
        },
        {
          id: 'squat.off',
          type: 'relativeOffset',
          from: 'toe',
          to: 'knee',
          axis: 'x',
          severity: 'info',
          cueConcept: 'x',
        },
      ],
      angles: [
        { id: 'knee', points: ['hip', 'knee', 'ankle'] },
        { id: 'kneeL', points: ['left_hip', 'left_knee', 'left_ankle'] },
        { id: 'knee', points: ['hip', 'knee', 'ankel'] },
      ],
    });
    const errors = checkExerciseDef(def).join('\n');
    expect(errors).toMatch(/duplicate angle id "knee"/);
    expect(errors).toMatch(/unknown joint "ankel"/);
    expect(errors).toMatch(/unknown phase "bottom"/);
    expect(errors).toMatch(/repeats the same phase/);
    expect(errors).toMatch(/rule id "other.rule" must start with "squat."/);
    expect(errors).toMatch(/unknown angle "nope"/);
    expect(errors).toMatch(/must use sideless joints/);
    expect(errors).toMatch(/unknown phase "middle"/);
    expect(errors).toMatch(/unknown joint "toe"/);
    expect(errors).toMatch(/squat.off has no bound/);
  });

  it('needs phases for an inZone rule', () => {
    const def = squatDef({
      formRules: [
        {
          id: 'squat.z',
          type: 'angleRange',
          angle: 'knee',
          min: 10,
          inZone: true,
          severity: 'info',
          cueConcept: 'x',
        },
      ],
    });
    expect(checkExerciseDef(def).join('\n')).toMatch(/inZone needs phases/);
  });

  it('checks hold-specific fields', () => {
    const def = squatDef({ mode: 'hold', defaults: { sets: 1, restSec: 10 } });
    const errors = checkExerciseDef(def).join('\n');
    expect(errors).toMatch(/needs a phase "hold"/);
    expect(errors).toMatch(/must not have reps/);
    expect(errors).toMatch(/needs defaults.holdSec/);
  });
});

describe('Apple Vision mapping', () => {
  it('maps 17 of the 19 Vision joints to distinct MediaPipe indices', () => {
    expect(APPLE_VISION_JOINTS).toHaveLength(19);
    const values = Object.values(APPLE_VISION_TO_MEDIAPIPE);
    expect(values).toHaveLength(17);
    expect(new Set(values).size).toBe(17);
    values.forEach((i) => {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(LANDMARK_COUNT);
    });
    expect(APPLE_VISION_TO_MEDIAPIPE.neck).toBeUndefined();
    expect(APPLE_VISION_TO_MEDIAPIPE.root).toBeUndefined();
    expect(APPLE_VISION_MISSING).toHaveLength(LANDMARK_COUNT - 17);
  });

  it('keeps left and right on the same body side', () => {
    for (const [joint, index] of Object.entries(APPLE_VISION_TO_MEDIAPIPE)) {
      const name = Object.entries(LM).find(([, i]) => i === index)![0];
      if (joint.startsWith('left')) expect(name.startsWith('LEFT_')).toBe(true);
      if (joint.startsWith('right'))
        expect(name.startsWith('RIGHT_')).toBe(true);
    }
  });
});
