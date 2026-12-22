/**
 * The language the person picked, kept on this device. Nothing is written
 * until they press the language button; "Xoá mọi thứ" removes it as well.
 */
import type { Locale } from '@gfe/session';

export const LANG_KEY = 'gfe.lang.v1';

export function readLocale(): Locale | null {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'vi' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

export function keepLocale(l: Locale): void {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    // Not kept: the page still changes language now.
  }
}
