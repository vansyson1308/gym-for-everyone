/**
 * Two-line cards (docs/DESIGN.md §6.7): line 1 says what to do, line 2 the
 * numbers. Session texts come as "Title: measured, nên target" (lines.json
 * `corrections`) or "Đang chậm lại: lên 0,7 giây, đầu hiệp 0,5 giây"
 * (`notices.slowing`); anything else stays one line.
 */
import type { Locale } from '@gfe/session';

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
