import { describe, expect, it } from '@jest/globals';
import {
  DEFAULT_LOCALE,
  LOCALES,
  MESSAGES,
  placeholdersOf,
  translate,
} from '../translate';
import { vi, type MessageKey } from '../vi';

const keys = Object.keys(vi) as MessageKey[];

describe('i18n', () => {
  it('defaults to Vietnamese', () => {
    expect(DEFAULT_LOCALE).toBe('vi');
  });

  it.each(LOCALES)('%s has exactly the same keys as vi', (locale) => {
    expect(Object.keys(MESSAGES[locale]).sort()).toEqual([...keys].sort());
  });

  it.each(LOCALES)('%s has no empty messages', (locale) => {
    for (const key of keys) {
      expect(MESSAGES[locale][key].trim()).not.toBe('');
    }
  });

  it.each(LOCALES)('%s uses the same placeholders as vi', (locale) => {
    for (const key of keys) {
      expect(placeholdersOf(MESSAGES[locale][key]).sort()).toEqual(
        placeholdersOf(vi[key]).sort()
      );
    }
  });

  it('interpolates parameters', () => {
    expect(translate('vi', 'camera.start', { reps: 10 })).toBe(
      'Bắt đầu (10 rep)'
    );
    expect(translate('en', 'home.version', { version: '0.1.0' })).toBe(
      'Version 0.1.0'
    );
  });

  it('leaves unknown placeholders visible instead of dropping them', () => {
    expect(translate('en', 'camera.start')).toBe('Start ({{reps}} reps)');
  });
});
