import { describe, expect, it } from '@jest/globals';
import {
  checkMuscleContent,
  evidenceGrade,
  groupMvic,
  mvicLevel,
  type MuscleContent,
  type MuscleMeasurement,
} from '../evidence';

const m = (
  values: Record<string, number>,
  n?: number,
  more: Partial<MuscleMeasurement> = {}
): MuscleMeasurement => ({
  source: 's1',
  where: 'Table 1, p. 1',
  variant: 'bodyweight',
  values,
  ...(n === undefined ? {} : { n }),
  ...more,
});

/** One exercise: quads measured at 50 (one study), glutes from anatomy. */
const good = (): MuscleContent => ({
  groups: {
    quads: {
      name: { vi: 'Đùi trước', en: 'Quads' },
      faces: ['front'],
      anatomy: ['vastus lateralis', 'rectus femoris'],
    },
    glutes: {
      name: { vi: 'Mông', en: 'Glutes' },
      faces: ['back'],
      anatomy: ['gluteus maximus'],
    },
  },
  sources: {
    s1: {
      authors: 'A',
      year: 2000,
      title: 'T',
      journal: 'J',
      doi: '10.1/x',
      kind: 'study',
    },
  },
  exercises: {
    squat: {
      why: { vi: 'vì', en: 'why' },
      muscles: [
        {
          group: 'quads',
          role: 'main',
          grade: 'B',
          level: 3,
          mvic: { mean: 50, min: 40, max: 60 },
          measurements: [
            m({ 'vastus lateralis': 60, 'rectus femoris': 40 }, 9),
          ],
        },
        { group: 'glutes', role: 'support', grade: 'C' },
      ],
    },
  },
});
const field = { squat: { primary: ['quads'], secondary: ['glutes'] } };
const check = (
  edit: (c: MuscleContent) => void,
  opts: { core?: string[]; exercises?: typeof field } = {}
) => {
  const c = good();
  edit(c);
  return checkMuscleContent(c, { exercises: field, ...opts });
};
const quads = (c: MuscleContent) => c.exercises.squat!.muscles[0]!;
const glutes = (c: MuscleContent) => c.exercises.squat!.muscles[1]!;

describe('muscle levels (MV-1)', () => {
  it('uses the bands 0-20, 21-40, 41-60 and above 60 on whole numbers', () => {
    expect([0, 20, 20.4].map(mvicLevel)).toEqual([1, 1, 1]);
    expect([20.5, 21, 40.4].map(mvicLevel)).toEqual([2, 2, 2]);
    expect([40.5, 60.4].map(mvicLevel)).toEqual([3, 3]);
    expect([60.5, 61, 120].map(mvicLevel)).toEqual([4, 4, 4]);
  });

  it('averages the heads of a study, then weights the studies by people', () => {
    const got = groupMvic([m({ a: 40, b: 60 }, 10), m({ a: 20 }, 30)]);
    expect(got).toEqual({ mean: (50 * 10 + 20 * 30) / 40, min: 20, max: 60 });
  });

  it('lets a pooled value decide alone, and keeps the range of all', () => {
    const got = groupMvic([
      m({ a: 90 }, 10),
      m({ a: 30 }, undefined, { pooled: true }),
    ]);
    expect(got).toEqual({ mean: 30, min: 30, max: 90 });
  });

  it('grades A for two studies or a pooled value, else B', () => {
    expect(evidenceGrade([m({ a: 1 }, 1)])).toBe('B');
    expect(evidenceGrade([m({ a: 1 }, 1), m({ b: 2 }, 1)])).toBe('B');
    expect(
      evidenceGrade([m({ a: 1 }, 1), m({ a: 2 }, 1, { study: 'other' })])
    ).toBe('A');
    expect(evidenceGrade([m({ a: 1 }, undefined, { pooled: true })])).toBe('A');
  });
});

describe('checkMuscleContent (MV-1)', () => {
  it('accepts a sound table', () => {
    expect(check(() => {})).toEqual([]);
  });

  it.each<[string, (c: MuscleContent) => void, string]>([
    ['a missing exercise', (c) => delete c.exercises.squat, 'no muscle entry'],
    [
      'an unknown exercise',
      (c) => (c.exercises.jump = c.exercises.squat!),
      'unknown exercise',
    ],
    ['no English why', (c) => (c.exercises.squat!.why.en = ''), 'vi and en'],
    ['an unknown group', (c) => (quads(c).group = 'wings'), 'unknown muscle'],
    ['a group twice', (c) => (glutes(c).group = 'quads'), 'listed twice'],
    ['numbers on grade C', (c) => (glutes(c).level = 1), 'must not carry'],
    ['idle without a measurement', (c) => (glutes(c).role = 'idle'), 'idle'],
    ['no measurement', (c) => (quads(c).measurements = []), 'without a'],
    ['a level off its numbers', (c) => (quads(c).level = 4), 'numbers give 3'],
    ['a wrong mean', (c) => (quads(c).mvic!.mean = 55), 'does not match'],
    ['a wrong grade', (c) => (quads(c).grade = 'A'), 'sources give B'],
    [
      'an unknown source',
      (c) => (quads(c).measurements![0]!.source = 'x'),
      'unknown source',
    ],
    [
      'a number without its page',
      (c) => (quads(c).measurements![0]!.where = ''),
      'where and variant',
    ],
    [
      'a study without its size',
      (c) => delete quads(c).measurements![0]!.n,
      'needs n',
    ],
    [
      'a muscle of another group',
      (c) => (quads(c).measurements![0]!.values = { triceps: 50 }),
      'not in this group',
    ],
    ['a source without DOI', (c) => delete c.sources.s1!.doi, 'DOI or a PMID'],
    [
      'an unused source',
      (c) => (c.sources.s2 = c.sources.s1!),
      'source s2: not used',
    ],
    [
      'a group without a name',
      (c) => (c.groups.quads!.name.vi = ''),
      'vi and en',
    ],
    ['a group on no face', (c) => (c.groups.quads!.faces = []), 'no face'],
  ])('refuses %s', (_, edit, message) => {
    expect(check(edit).join('\n')).toContain(message);
  });

  it('refuses a low muscle as main, and hiding one measured high (MV-1d)', () => {
    const low = check((c) => {
      quads(c).measurements = [m({ 'vastus lateralis': 15 }, 9)];
      quads(c).mvic = { mean: 15, min: 15, max: 15 };
      quads(c).level = 1;
    });
    expect(low).toEqual(['squat/quads: a level 1 muscle cannot be main']);
    const hidden = check((c) => {
      quads(c).role = 'idle';
      quads(c).measurements = [
        m({ 'vastus lateralis': 45 }, 1),
        m({ 'vastus lateralis': 2 }, 99),
      ];
      quads(c).mvic = { mean: 2, min: 2, max: 45 };
      quads(c).level = 1;
    });
    expect(hidden.join('\n')).toContain('measured high in a source');
  });

  it('wants measurements on core exercises, and one truth with the files', () => {
    expect(check(() => {}, { core: ['squat'] })).toEqual([
      'squat/glutes: a core exercise needs grade A or B',
    ]);
    const other = { squat: { primary: ['glutes'], secondary: ['quads'] } };
    expect(check(() => {}, { exercises: other }).join()).toContain(
      'differs from the table'
    );
  });
});
