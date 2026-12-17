/**
 * Text normalisation before VieNeu-TTS (docs/VOICE_PIPELINE.md step 2):
 * numbers as a Northern speaker reads them, units and symbols as words.
 *
 * - 1 → "một", 15 → "mười lăm", 21 → "hai mươi mốt", 24 → "hai mươi tư",
 *   105 → "một trăm linh năm", 114 → "một trăm mười bốn".
 * - "0,5" → "không phẩy năm" (Vietnamese decimal comma).
 * - "12 s" → "mười hai giây", "80%" → "tám mươi phần trăm",
 *   "15°" → "mười lăm độ", "2,5 m" → "hai phẩy năm mét".
 * - "≤" → "không quá", "≥" → "ít nhất", "·" → ",".
 */
import { numberWords } from '@gfe/session';

const DIGIT = [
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

/** 0..999 in words (Northern reading); larger numbers digit by digit. */
export function numberToWordsVi(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new Error(`not a count: ${n}`);
  if (n < 100) return numberWords(n, 'vi');
  if (n > 999)
    return String(n)
      .split('')
      .map((d) => DIGIT[Number(d)])
      .join(' ');
  const h = Math.floor(n / 100);
  const r = n % 100;
  const head = `${DIGIT[h]} trăm`;
  if (r === 0) return head;
  // 105 → "một trăm linh năm": after "linh" the unit keeps its own word.
  if (r < 10) return `${head} linh ${DIGIT[r]}`;
  return `${head} ${numberWords(r, 'vi')}`;
}

/** "0,5" / "12" → words; the digits after the comma are read one by one. */
function readNumber(raw: string): string {
  const [int, frac] = raw.split(',');
  const words = numberToWordsVi(Number(int));
  if (frac === undefined) return words;
  return `${words} phẩy ${frac
    .split('')
    .map((d) => DIGIT[Number(d)])
    .join(' ')}`;
}

// A unit letter must end there: "2 mét" is not "2 m" + "ét" (\b is ASCII-only).
const END = '(?![\\p{L}\\d])';
const UNITS: Array<[RegExp, string]> = [
  [/^\s*%/u, ' phần trăm'],
  [/^\s*°/u, ' độ'],
  [new RegExp(`^\\s*cm${END}`, 'u'), ' xen-ti-mét'],
  [new RegExp(`^\\s*m${END}`, 'u'), ' mét'],
  [new RegExp(`^\\s*s${END}`, 'u'), ' giây'],
];

export function normalizeVi(text: string): string {
  let out = '';
  const re = /\d+(?:,\d+)?/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out += text.slice(last, m.index) + readNumber(m[0]);
    last = m.index + m[0].length;
    const tail = text.slice(last);
    for (const [u, word] of UNITS) {
      const um = u.exec(tail);
      if (um) {
        out += word;
        last += um[0].length;
        break;
      }
    }
  }
  out += text.slice(last);
  return out
    .replace(/≤/g, 'không quá')
    .replace(/≥/g, 'ít nhất')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}
