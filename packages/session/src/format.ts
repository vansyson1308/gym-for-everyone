/**
 * Locale helpers for the display state: numbers with the locale's decimal
 * mark, and rep counts as spoken words for the coach's text lines.
 */
export type Locale = 'vi' | 'en';

/** A number with `digits` decimals and the locale's decimal mark. */
export function formatNumber(
  x: number,
  digits: number,
  locale: Locale
): string {
  const s = x.toFixed(digits);
  return locale === 'vi' ? s.replace('.', ',') : s;
}

/** Seconds from milliseconds, one decimal ("0,9"). */
export function formatSeconds(ms: number, locale: Locale): string {
  return formatNumber(ms / 1000, 1, locale);
}

const VI_DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];

const EN_SMALL = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

/**
 * 0..99 as words, the way a coach counts aloud. Vietnamese: "mười lăm",
 * "hai mươi mốt", "hai mươi tư", "hai mươi lăm". Larger numbers stay digits.
 */
export function numberWords(n: number, locale: Locale): string {
  if (!Number.isInteger(n) || n < 0 || n > 99) return String(n);
  if (locale === 'en') {
    if (n < 20) return EN_SMALL[n]!;
    const t = Math.floor(n / 10);
    const u = n % 10;
    return u === 0 ? EN_TENS[t]! : `${EN_TENS[t]}-${EN_SMALL[u]}`;
  }
  if (n < 10) return VI_DIGITS[n]!;
  const t = Math.floor(n / 10);
  const u = n % 10;
  const tens = t === 1 ? 'mười' : `${VI_DIGITS[t]} mươi`;
  if (u === 0) return tens;
  let unit = VI_DIGITS[u]!;
  if (u === 5) unit = 'lăm';
  else if (u === 1 && t > 1) unit = 'mốt';
  else if (u === 4 && t > 1) unit = 'tư';
  return `${tens} ${unit}`;
}

/** First letter upper-case (a line starts with the spoken number). */
export function capitalize(s: string): string {
  return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1);
}

/** Fills `{name}` slots; an unknown slot throws (content bug, not silence). */
export function fillSlots(
  template: string,
  slots: Readonly<Record<string, string>>
): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = slots[k];
    if (v === undefined)
      throw new Error(`unknown slot {${k}} in "${template}"`);
    return v;
  });
}
