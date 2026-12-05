import { en } from './en';
import { vi, type MessageKey, type Messages } from './vi';

export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';
export const LOCALES: readonly Locale[] = ['vi', 'en'];

export const MESSAGES: Record<Locale, Messages> = { vi, en };

export type TranslateParams = Record<string, string | number>;

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

/** Returns the placeholder names used in a message, e.g. ["reps"]. */
export function placeholdersOf(message: string): string[] {
  return Array.from(message.matchAll(PLACEHOLDER), (m) => m[1] as string);
}

/**
 * Pure translation function (no React). Falls back to Vietnamese, then to the
 * key itself, so the UI never shows an empty string.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: TranslateParams
): string {
  const template = MESSAGES[locale]?.[key] ?? vi[key] ?? key;
  if (!params) return template;
  return template.replace(PLACEHOLDER, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

export type { MessageKey, Messages };
