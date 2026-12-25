/**
 * Two-line cards (docs/DESIGN.md §6.7): line 1 says what to do, line 2 the
 * numbers. Session texts come as "Title: measured, nên target" (lines.json
 * `corrections`) or "Đang chậm lại: lên 0,7 giây, đầu hiệp 0,5 giây"
 * (`notices.slowing`); anything else stays one line.
 */
import type { Locale, SessionState } from '@gfe/session';

export type CardText = { title: string; detail: string | null };

const AIM: Record<Locale, string> = { vi: 'nên', en: 'aim for' };
const MEASURED: Record<Locale, string> = { vi: 'đo được', en: 'measured' };

export function splitMessage(text: string, locale: Locale): CardText {
  const i = text.indexOf(': ');
  if (i <= 0) return { title: text, detail: null };
  const title = text.slice(0, i);
  const rest = text.slice(i + 2);
  const aim = `, ${AIM[locale]} `;
  const j = rest.lastIndexOf(aim);
  if (j > 0) {
    const value = rest.slice(0, j);
    const target = rest.slice(j + aim.length);
    return {
      title,
      detail: `${MEASURED[locale]} ${value} · ${AIM[locale]} ${target}`,
    };
  }
  return { title, detail: rest.split(', ').join(' · ') };
}

/** i18n key of the counting signal's name (DESIGN §6.6). */
export function angleKey(
  measure: string | null
): 'angle.knee' | 'angle.elbow' | 'angle.hip' | 'angle.body' | 'angle.other' {
  switch (measure) {
    case 'knee':
      return 'angle.knee';
    case 'elbow':
      return 'angle.elbow';
    case 'hip':
      return 'angle.hip';
    case 'body':
      return 'angle.body';
    default:
      return 'angle.other';
  }
}

/** What the one card of a set is about (docs/DESIGN.md rule 3). */
export type Card = {
  about: 'safety' | 'timer' | 'stopped' | 'correction' | 'slowdown' | 'hint';
  text: string;
  /** Of a correction or a hint. */
  kind?: string;
};

/**
 * The one card, by priority: safety, why the timer replaced the count, why
 * the clock of a hold stands still (R24: before anything about form, or
 * nobody knows what to do about it), form or range, slowing, what the camera
 * cannot see (R21; on the screen only, never spoken).
 */
export function cardOf(
  state: Pick<
    SessionState,
    'correction' | 'support' | 'hold' | 'slowdown' | 'hint'
  >
): Card | null {
  const { correction: c, support, hold, slowdown, hint } = state;
  if (c?.kind === 'safety')
    return { about: 'safety', text: c.text, kind: c.kind };
  if (support.timerMode && support.message)
    return { about: 'timer', text: support.message };
  if (hold?.stopped && hint)
    return { about: 'stopped', text: hint.text, kind: hint.kind };
  if (c) return { about: 'correction', text: c.text, kind: c.kind };
  if (slowdown?.active && slowdown.message)
    return { about: 'slowdown', text: slowdown.message };
  return hint ? { about: 'hint', text: hint.text, kind: hint.kind } : null;
}
