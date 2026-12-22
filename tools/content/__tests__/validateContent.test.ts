import { describe, expect, it } from '@jest/globals';
import type { ExerciseDef } from '@gfe/core';
import { convert, kebab } from '../convert-upstream';
import {
  catalogUpstreamIds,
  checkLessons,
  checkMuscles,
  checkRom,
  checkStartSafety,
  loadContent,
  loadEvidence,
  loadLessons,
  loadMuscles,
  loadReferences,
  loadStartSafety,
  sourceReport,
  type LoadedContent,
  validateContent,
} from '../validateContent';

const content = loadContent();
const squat = () =>
  structuredClone(
    content.exercises.find((e) => e.file === 'squat.json')!.data
  ) as ExerciseDef;

function withSquat(def: unknown, file = 'squat.json'): LoadedContent {
  return { exercises: [{ file, data: def }], cues: content.cues };
}

describe('validate:content', () => {
  it('accepts the committed content with the 22 v1 exercises', () => {
    const expected = catalogUpstreamIds();
    expect(expected).toHaveLength(22);
    const report = validateContent(content, { expectedV1: expected });
    expect(report.errors).toEqual([]);
    // 41 converted from upstream + 2 knee exercises of R16 (ADR-0025).
    expect(report.counts).toMatchObject({
      total: 43,
      v1: 22,
      beta: 2,
      hidden: 19,
    });
  });

  it('accepts a knee report and the step equipment, and only in that shape (ADR-0025)', () => {
    const def = squat() as unknown as Record<string, unknown>;
    def.kneeReport = { fppa: false };
    def.equipment = ['step'];
    const own = (errors: string[]) =>
      errors.filter((e) => !e.startsWith('_cues.json'));
    expect(own(validateContent(withSquat(def)).errors)).toEqual([]);
    for (const stance of ['stillest', 'higherAnkle']) {
      def.kneeReport = { fppa: true, stance };
      expect(own(validateContent(withSquat(def)).errors)).toEqual([]);
    }
    for (const bad of [
      {},
      { fppa: 'yes' },
      { fppa: true, risk: 1 },
      { fppa: true, stance: 'lowerAnkle' },
    ]) {
      def.kneeReport = bad;
      const { errors } = validateContent(withSquat(def));
      expect(errors.some((e) => e.includes('schema /kneeReport'))).toBe(true);
    }
    const knee = content.exercises
      .filter((e) => (e.data as ExerciseDef).kneeReport)
      .map((e) => [
        (e.data as ExerciseDef).id,
        (e.data as ExerciseDef).catalog,
      ]);
    expect(knee).toEqual([
      ['single-leg-squat', 'beta'],
      ['step-down', 'beta'],
    ]);
  });

  it('rejects schema violations', () => {
    const def = squat() as unknown as Record<string, unknown>;
    def.mode = 'flow';
    const { errors } = validateContent(withSquat(def));
    expect(errors.some((e) => e.includes('schema /mode'))).toBe(true);
  });

  it('needs an explicit countAt on rep exercises, from the enum', () => {
    const def = squat();
    expect(def.countAt).toBe('cycleEnd');
    delete def.countAt;
    expect(validateContent(withSquat(def)).errors).toContain(
      'squat: rep exercise must declare countAt'
    );
    const bad = squat() as unknown as Record<string, unknown>;
    bad.countAt = 'top';
    const { errors } = validateContent(withSquat(bad));
    expect(errors.some((e) => e.includes('schema /countAt'))).toBe(true);
  });

  it('rejects broken cross references and file names', () => {
    const def = squat();
    def.phases[0]!.when[0]!.angle = 'nope';
    const { errors } = validateContent(withSquat(def, 'other.json'));
    expect(errors).toContain('other.json: file name must be squat.json');
    expect(errors.some((e) => e.includes('unknown angle "nope"'))).toBe(true);
  });

  it('needs a cue for every concept and keeps cues short', () => {
    const def = squat();
    def.formRules[0]!.cueConcept = 'no-such-concept';
    const cues = {
      ...content.cues,
      'chest-up': {
        vi: 'một hai ba bốn năm sáu bảy tám chín mười mười một',
        en: 'x',
      },
    };
    const { errors } = validateContent({
      exercises: [{ file: 'squat.json', data: def }],
      cues,
    });
    expect(errors).toContain('squat: no cue for concept "no-such-concept"');
    expect(errors).toContain(
      '_cues.json: "chest-up" vi cue is longer than 10 words'
    );
  });

  it('checks the v1 list, progressions and range of motion', () => {
    const def = squat();
    def.progressions.harder = ['ghost'];
    def.rom!.target = 150;
    const { errors } = validateContent(withSquat(def), {
      expectedV1: ['squat', 'plank'],
    });
    expect(errors).toContain('squat: unknown progression "ghost"');
    expect(errors).toContain('v1 catalog missing: plank');
    expect(checkRom(def)).toEqual([
      'squat: rom.target 150 is outside phase "down"',
    ]);
  });
});

describe('pre-start safety lines (R17)', () => {
  const defs = content.exercises.map((e) => e.data as ExerciseDef);
  const lines = loadStartSafety();

  it('has a line for both beta exercises, in both languages, and none for the others', () => {
    expect(checkStartSafety(lines, defs)).toEqual([]);
    expect(Object.keys(lines).sort()).toEqual([
      'single-leg-squat',
      'step-down',
    ]);
    for (const id of ['single-leg-squat', 'step-down']) {
      expect(lines[id]!.vi).toMatch(/tường hoặc ghế/);
      expect(lines[id]!.vi).toMatch(/dừng lại/);
      expect(lines[id]!.en).toMatch(/wall or sturdy chair/);
    }
    expect(lines['step-down']!.vi).toMatch(/bục thấp/);
    expect(lines.squat).toBeUndefined();
  });

  it('flags a beta exercise without a line, unknown ids, a missing language and long lines', () => {
    const beta = [
      { id: 'a', catalog: 'beta' },
      { id: 'b', catalog: 'v1' },
    ] as Array<Pick<ExerciseDef, 'id' | 'catalog'>>;
    expect(checkStartSafety({}, beta)).toEqual([
      'start-safety.json: beta exercise "a" needs a line',
    ]);
    const errors = checkStartSafety(
      {
        a: { vi: 'một hai ba '.repeat(7), en: 'x' },
        b: { vi: 'x', en: '' },
        ghost: { vi: 'x', en: 'x' },
      },
      beta
    );
    expect(errors).toEqual([
      'start-safety.json: "a" vi line is longer than 20 words',
      'start-safety.json: "b" needs vi and en',
      'start-safety.json: unknown exercise "ghost"',
    ]);
  });
});

describe('upstream converter', () => {
  it('turns rule names into kebab-case concepts', () => {
    expect(kebab('hipSag')).toBe('hip-sag');
    expect(kebab('frontKneeTooStraight')).toBe('front-knee-too-straight');
  });

  it('collapses left/right angle pairs into one sideless angle', () => {
    const def = convert('bicep-curl.ts', {
      name: 'Bicep Curl',
      type: 'rep',
      postureFamily: 'standingUpright',
      visibilityThreshold: 0.2,
      cameraAngle: 'front',
      holdDurationMs: 0,
      angles: [
        { name: 'leftElbow', landmarkA: 11, landmarkB: 13, landmarkC: 15 },
        { name: 'rightElbow', landmarkA: 12, landmarkB: 14, landmarkC: 16 },
      ],
      phases: [
        { phase: 'down', angleName: 'leftElbow', minAngle: 150, maxAngle: 180 },
        { phase: 'up', angleName: 'leftElbow', minAngle: 25, maxAngle: 70 },
      ],
      repSequence: ['down', 'up', 'down'],
      formRules: [
        {
          name: 'swinging',
          message: '',
          severity: 'error',
          angleName: 'rightElbow',
          minAngle: 0,
          maxAngle: 180,
        },
      ],
    });
    expect(def.angles).toEqual([
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'] },
    ]);
    expect(def.phases).toEqual([
      { id: 'down', when: [{ angle: 'elbow', min: 150 }] },
      { id: 'up', when: [{ angle: 'elbow', min: 25, max: 70 }] },
    ]);
    // A rule without an effective bound is dropped and recorded.
    expect(def.formRules).toEqual([]);
    expect(def.source?.notes).toContain('swinging (no effective bound)');
    expect(def.rom).toEqual({
      angle: 'elbow',
      start: 150,
      target: 70,
      minPct: 80,
    });
    expect(def.postureGate.minVisibility).toBe(0.3);
  });
});

describe('per-source report (R09)', () => {
  it('lists blocked exercises, fallbacks and disabled rules per source', () => {
    const report = validateContent(content, {
      expectedV1: catalogUpstreamIds(),
    });
    const lines = sourceReport(report.sources);
    expect(lines.some((l) => /^apple-vision · calf-raise: CHẶN/.test(l))).toBe(
      true
    );
    expect(
      lines.some((l) =>
        /^apple-vision · plank: dự phòng kneeClearance: foot_index→ankle \(\+0\.08\)/.test(
          l
        )
      )
    ).toBe(true);
    expect(
      lines.some((l) =>
        /^apple-vision · squat: tắt luật: squat\.heelsLifting/.test(l)
      )
    ).toBe(true);
    // MediaPipe and ML Kit report all 33 points: nothing to say.
    expect(lines.filter((l) => !l.startsWith('apple-vision'))).toEqual([]);
  });
});

describe('muscle table (MV-1)', () => {
  const defs = content.exercises.map((e) => e.data as ExerciseDef);

  it('covers every exercise and cites a source for every number', () => {
    const table = loadMuscles();
    expect(checkMuscles(table, defs)).toEqual([]);
    expect(Object.keys(table.exercises)).toHaveLength(defs.length);
  });

  it('fails when a level is edited by hand', () => {
    const table = structuredClone(loadMuscles());
    table.exercises.squat!.muscles[0]!.level = 4;
    expect(checkMuscles(table, defs)).toEqual([
      expect.stringContaining('squat/quadriceps: level 4'),
    ]);
  });
});

describe('lessons (R21)', () => {
  const exercises = loadContent().exercises.map(
    (e) => e.data as { id: string }
  );
  const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

  it('the movements and the evidence register are valid', () => {
    expect(
      checkLessons(loadReferences(), loadEvidence(), exercises, loadLessons())
    ).toEqual([]);
  });

  it('a lesson says nothing it must not, in either language', () => {
    const bad = (
      change: (l: ReturnType<typeof loadLessons>[number]) => void
    ) => {
      const l = copy(loadLessons());
      change(l[0]!);
      return checkLessons(
        loadReferences(),
        loadEvidence(),
        exercises,
        l
      ).join();
    };
    const purpose = (vi: string) => bad((l) => void (l.purpose.vi = vi));
    expect(purpose('Kích hoạt đùi trước 87%.')).toMatch(
      /a percentage.*"activation"/
    );
    expect(purpose('Giảm cân sau một tuần.')).toMatch(/weight-loss/);
    expect(purpose('Mũi chân mở 15 độ.')).toMatch(/one angle for everybody/);
    expect(purpose('Gối không được vượt mũi chân.')).toMatch(/knee rule/);
    expect(purpose('')).toMatch(/needs vi and en/);
    expect(bad((l) => void (l.stop = []))).toMatch(/stop is empty/);
    expect(bad((l) => void l.tips.push('squat.none'))).toMatch(
      /unknown evidence "squat.none"/
    );
    expect(
      bad((l) => void (l.expertReview = { reviewer: '', date: '' }))
    ).toMatch(/needs the reviewer/);
  });

  it('a source nobody read cannot support a study claim', () => {
    const r = copy(loadEvidence());
    const c = r[0]!.claims.find((x) => x.id === 'squat.effort')!;
    expect(c.basis).toBe('study');
    expect(checkLessons([], r, exercises)).toEqual([]);
    r[0]!.references[c.references[0]!]!.opened = null;
    expect(checkLessons([], r, exercises).join()).toMatch(
      /only cite sources that were read/
    );
  });

  it('a claim that is not measured infers nothing, and ids resolve', () => {
    const r = copy(loadEvidence());
    r[0]!.claims.find((x) => x.id === 'squat.effort')!.inference = 'from pace';
    r[0]!.claims.find((x) => x.id === 'squat.trunk')!.id = 'squat.other';
    const out = checkLessons(loadReferences(), r, exercises).join('\n');
    expect(out).toMatch(/nothing is inferred/);
    expect(out).toMatch(/unknown evidence "squat.trunk"/);
  });
});
