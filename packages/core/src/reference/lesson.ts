/**
 * The words of a lesson (content/lessons, R21): what the movement is for,
 * how to stand, two levels, when to stop. Every claim about bodies or
 * training is an id into the evidence register, and the checks refuse the
 * sentences this app must never say.
 */
import type { Bilingual } from '../muscles/evidence';
import type { EvidenceRegister } from './evidence';

export type Lesson = {
  schemaVersion: 1;
  exerciseId: string;
  /** `pending`, or who reviewed it and when. */
  expertReview: 'pending' | { reviewer: string; date: string };
  purpose: Bilingual;
  terms: Array<{ term: Bilingual; meaning: Bilingual }>;
  /** Start position, in order. */
  start: Bilingual[];
  startClaims: string[];
  /** Claims shown as tips for the way down and up. */
  tips: string[];
  levels: Array<{ name: Bilingual; how: Bilingual }>;
  /** Stop at once if… */
  stop: Bilingual[];
  /** Claims about what the camera cannot tell. */
  limits: string[];
};

/** Never in a lesson: promises, looks, tests of strength, universal angles. */
const FORBIDDEN: ReadonlyArray<[RegExp, string]> = [
  [/\d\s*%/, 'a percentage'],
  [/kích hoạt|activat/i, 'muscle "activation"'],
  [
    /giảm (cân|mỡ)|đốt mỡ|lose weight|weight loss|burn fat/i,
    'a weight-loss promise',
  ],
  [/tối đa|hết sức mình|max(imum)? test|1\s?RM/i, 'a maximum test'],
  [
    /gối không (được )?(vượt|qua)|knees? (must|should) (not|never)/i,
    'a universal knee rule',
  ],
  [/\d+\s*(°|độ(?! rộng)|degrees)/i, 'one angle for everybody'],
  [/chẩn đoán được|chữa|diagnos\w+ (your|you)|cures?\b/i, 'a medical claim'],
];

function texts(x: unknown, at = ''): Array<[string, string]> {
  if (typeof x === 'string') return [[at, x]];
  if (!x || typeof x !== 'object') return [];
  return Object.entries(x)
    .filter(([k]) => !k.startsWith('$') && k !== 'expertReview')
    .flatMap(([k, v]) => texts(v, at ? `${at}.${k}` : k));
}

export function checkLesson(
  l: Lesson,
  known: {
    exercises: readonly string[];
    register: EvidenceRegister | undefined;
  }
): string[] {
  const e: string[] = [];
  const fail = (s: string) => e.push(`${l.exerciseId}: ${s}`);
  if (l.schemaVersion !== 1) fail('schemaVersion must be 1');
  if (!known.exercises.includes(l.exerciseId)) fail('unknown exercise');
  if (
    l.expertReview !== 'pending' &&
    !(
      l.expertReview?.reviewer &&
      /^\d{4}-\d{2}-\d{2}$/.test(l.expertReview?.date ?? '')
    )
  )
    fail('an expert review needs the reviewer and the date');
  const claims = known.register?.claims.map((c) => c.id) ?? [];
  for (const id of [...l.startClaims, ...l.tips, ...l.limits])
    if (!claims.includes(id)) fail(`unknown evidence "${id}"`);
  const blocks: Array<[string, unknown[]]> = [
    ['start', l.start],
    ['terms', l.terms],
    ['levels', l.levels],
    ['tips', l.tips],
    ['stop', l.stop],
    ['limits', l.limits],
  ];
  for (const [name, list] of blocks)
    if (!list?.length) fail(`${name} is empty`);
  const pairs: Array<[string, Bilingual]> = [
    ['purpose', l.purpose],
    ...l.start.map((x, i): [string, Bilingual] => [`start.${i}`, x]),
    ...l.stop.map((x, i): [string, Bilingual] => [`stop.${i}`, x]),
    ...l.terms.flatMap((x, i): Array<[string, Bilingual]> => [
      [`terms.${i}.term`, x.term],
      [`terms.${i}.meaning`, x.meaning],
    ]),
    ...l.levels.flatMap((x, i): Array<[string, Bilingual]> => [
      [`levels.${i}.name`, x.name],
      [`levels.${i}.how`, x.how],
    ]),
  ];
  for (const [at, p] of pairs)
    if (!p?.vi?.trim() || !p?.en?.trim()) fail(`${at}: needs vi and en`);
  for (const [at, text] of texts(l))
    for (const [re, what] of FORBIDDEN)
      if (re.test(text)) fail(`${at}: says ${what} ("${text}")`);
  return e;
}
