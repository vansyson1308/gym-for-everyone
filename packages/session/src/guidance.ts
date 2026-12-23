/**
 * Words around a set (content/coach/session/guidance.json, R21): how it
 * felt, the way out when something hurts, and the next-time suggestion.
 */
import type { Localized } from './coach';
import type { AdviceContent } from './advice';
import { EFFORTS, type Effort } from './workout';

export type GuidanceContent = {
  expertReview: 'pending' | { reviewer: string; date: string };
  effort: { question: Localized } & Record<Effort, Localized>;
  discomfort: {
    button: Localized;
    title: Localized;
    /** What to do, in order; one of them names the emergency number. */
    steps: Localized[];
    limit: Localized;
  };
  advice: AdviceContent;
};

/** Pushing on, looks and weight have no place next to pain or effort. */
const NEVER =
  /cố lên|cố thêm|gắng|chịu đau|giảm cân|béo|gầy|push through|no pain|weight loss|\bfat\b/i;

export function checkGuidance(g: GuidanceContent): string[] {
  const e: string[] = [];
  const fail = (s: string) => e.push(`guidance: ${s}`);
  if (g.expertReview !== 'pending' && !g.expertReview?.reviewer)
    fail('expertReview is "pending" or names the reviewer');
  const all: Array<[string, Localized | undefined]> = [
    ['effort.question', g.effort.question],
    ...EFFORTS.map((k): [string, Localized] => [`effort.${k}`, g.effort[k]]),
    ['discomfort.button', g.discomfort.button],
    ['discomfort.title', g.discomfort.title],
    ['discomfort.limit', g.discomfort.limit],
    ...g.discomfort.steps.map((s, i): [string, Localized] => [
      `discomfort.steps.${i}`,
      s,
    ]),
    ...Object.entries({
      ...g.advice.title,
      ...g.advice.reason,
      ...g.advice.plan,
    }),
    ...Object.entries(g.advice.holdReason).map(
      ([k, v]): [string, Localized] => [`advice.holdReason.${k}`, v]
    ),
  ];
  for (const [k, v] of all) {
    if (!v?.vi || !v.en) fail(`${k} needs vi and en`);
    else if (NEVER.test(v.vi) || NEVER.test(v.en)) fail(`${k} pushes on`);
  }
  for (const lang of ['vi', 'en'] as const)
    if (!g.discomfort.steps.some((s) => s[lang]?.includes('115')))
      fail(`discomfort.steps (${lang}) must name 115`);
  return e;
}
