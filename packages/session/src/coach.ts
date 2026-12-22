/**
 * Text lines of the coach during a set (MS-5). A minimal, deterministic
 * subset of Coach Brain (docs/COACH_BRAIN.md, M3): the count of a confirmed
 * rep with one idea from the context, at most one line per rep; safety lines
 * are never dropped. Content lives in content/coach/session/lines.json.
 */
import { capitalize, fillSlots, numberWords, type Locale } from './format';
import { checkCoverageContent, type CoverageContent } from './coverage';
import { PRECHECK_IDS, type PrecheckContent } from './precheck';

export type LineContext =
  | 'plain'
  | 'half'
  | 'twoLeft'
  | 'oneLeft'
  | 'slowing'
  | 'slowingNearEnd'
  | 'done'
  | 'holdHalf'
  | 'holdDone'
  | 'recount'
  | 'safety';

export const LINE_CONTEXTS: readonly LineContext[] = [
  'plain',
  'half',
  'twoLeft',
  'oneLeft',
  'slowing',
  'slowingNearEnd',
  'done',
  'holdHalf',
  'holdDone',
  'recount',
  'safety',
];

export type LinePriority = 'safety' | 'critical' | 'high' | 'normal';

export type Localized = { vi: string; en: string };

export type CoachLineDef = {
  id: string;
  concept: string;
  when: LineContext;
  priority: LinePriority;
  text: Localized;
};

export type SessionContent = {
  lines: CoachLineDef[];
  corrections: { fault: Localized; rom: Localized; tooFast: Localized };
  notices: { slowing: Localized; lowFps: Localized; noisy: Localized };
  precheck: PrecheckContent;
  /** What the camera could and could not see (R21). */
  coverage: CoverageContent;
};

export type CueMap = Readonly<Record<string, Localized>>;

export type CoachLine = {
  id: string;
  text: string;
  priority: LinePriority;
  /** Time the line was produced (frame time, ms). */
  t: number;
  /**
   * The number this line counts: the shown number at that moment, confirmed
   * or still held (ADR-0020); null for safety, hold and recount lines.
   */
  rep: number | null;
};

/**
 * Context of the line for confirmed rep `n` of `target`. Ending the set wins
 * over the rest; slowing wins over half-way and plain counting.
 */
export function repContext(
  n: number,
  target: number | null,
  slowingStarted: boolean
): LineContext {
  const left = target === null ? null : target - n;
  if (left !== null && left <= 0) return 'done';
  if (slowingStarted) {
    return left !== null && left <= 2 ? 'slowingNearEnd' : 'slowing';
  }
  if (left === 1) return 'oneLeft';
  if (left === 2) return 'twoLeft';
  if (target !== null && target >= 4 && n === Math.ceil(target / 2)) {
    return 'half';
  }
  return 'plain';
}

/**
 * Picks a line of `context`, deterministically from `seq` (the rep number):
 * replays give the same transcript, and neighbouring reps do not repeat a
 * line when the context has more than one.
 */
export function pickLine(
  content: SessionContent,
  context: LineContext,
  seq: number
): CoachLineDef {
  const pool = content.lines.filter((l) => l.when === context);
  if (pool.length === 0) throw new Error(`no line for context ${context}`);
  return pool[Math.abs(seq) % pool.length]!;
}

/**
 * The count line that is a number and nothing else ("{n}."): spoken for a
 * rep the engine still holds (ADR-0020). It is a line of the `plain` pool,
 * so the voice pack already has its clips (num.1 … num.20).
 */
export function bareCountLine(content: SessionContent): CoachLineDef {
  const bare = content.lines.find(
    (l) =>
      l.when === 'plain' &&
      l.text.vi.trim() === '{n}.' &&
      l.text.en.trim() === '{n}.'
  );
  if (!bare) throw new Error('no number-only count line ("{n}.")');
  return bare;
}

export function renderLine(
  def: CoachLineDef,
  locale: Locale,
  slots: { n?: number; left?: number; cue?: string }
): string {
  const values: Record<string, string> = {};
  if (slots.n !== undefined)
    values.n = capitalize(numberWords(slots.n, locale));
  if (slots.left !== undefined) values.left = numberWords(slots.left, locale);
  if (slots.cue !== undefined) values.cue = slots.cue;
  return fillSlots(def.text[locale], values);
}

/** Slots each context's lines may use. */
export const CONTEXT_SLOTS: Readonly<Record<LineContext, readonly string[]>> = {
  plain: ['n'],
  half: ['n', 'left'],
  twoLeft: ['n', 'left'],
  oneLeft: ['n', 'left'],
  slowing: ['n', 'left'],
  slowingNearEnd: ['n', 'left'],
  done: ['n'],
  holdHalf: [],
  holdDone: [],
  recount: [],
  safety: ['cue'],
};

/** In-set lines are short (docs/COACH_BRAIN.md, skill gfe-coach-lines). */
export const MAX_SET_LINE_WORDS = 8;

/** Words that have no place in a coach line (luật vàng 6). */
const BANNED =
  /(béo|mập|gầy|cân nặng|ngoại hình|xấu|đẹp|thon|bụng mỡ|\bfat\b|skinny|weight|ugly|thuốc|chữa|bệnh|diagnos|\bcure\b|medic)/i;

const slotsOf = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);

/** Problems in the session content; empty when valid. */
export function checkSessionContent(content: SessionContent): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const l of content.lines) {
    if (ids.has(l.id)) errors.push(`${l.id}: duplicate id`);
    ids.add(l.id);
    if (!LINE_CONTEXTS.includes(l.when)) {
      errors.push(`${l.id}: unknown context ${l.when}`);
      continue;
    }
    if ((l.priority === 'safety') !== (l.when === 'safety')) {
      errors.push(`${l.id}: safety priority only and always for safety lines`);
    }
    for (const lang of ['vi', 'en'] as const) {
      const text = l.text[lang];
      if (!text) {
        errors.push(`${l.id}: missing ${lang} text`);
        continue;
      }
      const words = text
        .replace(/\{\w+\}/g, 'x')
        .split(/\s+/)
        .filter(Boolean);
      if (words.length > MAX_SET_LINE_WORDS) {
        errors.push(
          `${l.id} (${lang}): ${words.length} words > ${MAX_SET_LINE_WORDS}`
        );
      }
      for (const s of slotsOf(text)) {
        if (!CONTEXT_SLOTS[l.when].includes(s)) {
          errors.push(
            `${l.id} (${lang}): slot {${s}} not allowed in ${l.when}`
          );
        }
      }
    }
  }
  for (const c of LINE_CONTEXTS) {
    if (!content.lines.some((l) => l.when === c))
      errors.push(`no line for context ${c}`);
  }
  // ADR-0020: a held rep is counted with the number alone.
  if (
    !content.lines.some(
      (l) =>
        l.when === 'plain' &&
        l.text.vi?.trim() === '{n}.' &&
        l.text.en?.trim() === '{n}.'
    )
  )
    errors.push('no number-only count line ("{n}.") in context plain');
  for (const [k, c] of Object.entries(content.corrections)) {
    for (const s of [c.vi, c.en]) {
      if (!s.includes('{value}') || !s.includes('{target}')) {
        errors.push(`correction ${k}: needs {value} and {target}`);
      }
    }
  }
  for (const id of PRECHECK_IDS) {
    if (!content.precheck?.labels[id])
      errors.push(`precheck: no label for ${id}`);
  }
  errors.push(...checkCoverageContent(content.coverage));
  const texts = [
    ...Object.values(content.coverage)
      .flatMap((g) => Object.values(g))
      .flatMap((x) => [x.vi, x.en]),
    ...content.lines.flatMap((l) => [l.text.vi, l.text.en]),
    ...Object.values(content.corrections).flatMap((x) => [x.vi, x.en]),
    ...Object.values(content.notices).flatMap((x) => [x.vi, x.en]),
    ...Object.values(content.precheck?.fix ?? {}).flatMap((x) => [x.vi, x.en]),
  ];
  for (const s of texts) {
    if (BANNED.test(s)) errors.push(`banned word in "${s}"`);
  }
  return errors;
}
