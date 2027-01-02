/**
 * R30: the health check keeps only the day it was completed, asks again
 * after 180 days, and goes with "delete all your data". The legal pages say
 * the same in the app and in the static copies for store listings.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  allAnswered,
  anyYes,
  createHealthCheck,
  dayOf,
  HEALTH_KEY,
  HEALTH_QUESTIONS,
  HEALTH_VALID_DAYS,
  mayContinue,
  type HealthAnswers,
} from '../lib/healthCheck';
import { STRINGS, type MessageKey } from '../lib/i18n';
import { DISCLAIMER, ISSUES_URL, PRIVACY, TERMS } from '../lib/legal';
import { legalHtml, STATIC_HREF } from '../lib/legalHtml';
import { createLocalData } from '../lib/localData';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2027-01-02T09:30:00Z');

class Memory {
  readonly data = new Map<string, string>();
  broken = false;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    if (this.broken) throw new Error('not now');
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.broken) throw new Error('not now');
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function setup(at = T0) {
  const store = new Memory();
  const clock = { now: at };
  const check = createHealthCheck(
    () => store,
    () => clock.now
  );
  return { store, clock, check };
}

describe('health check storage', () => {
  it('keeps the day only: one key, a date, no answers', () => {
    const { store, check } = setup();
    expect(check.isCurrent()).toBe(false);
    // It takes no argument: answers cannot be handed to it.
    expect(check.markDone.length).toBe(0);
    expect(check.markDone()).toBe(true);
    expect([...store.data.entries()]).toEqual([[HEALTH_KEY, '2027-01-02']]);
    expect(check.checkedOn()).toBe('2027-01-02');
    expect(check.isCurrent()).toBe(true);
    // Nothing a question is about ends up in it.
    const all = JSON.stringify([...store.data]);
    for (const q of HEALTH_QUESTIONS) expect(all).not.toContain(q);
    expect(all).not.toMatch(/true|false|yes|no/i);
  });

  it('is asked again after 180 days', () => {
    const { clock, check } = setup();
    check.markDone();
    const start = Date.parse('2027-01-02T00:00:00Z');
    clock.now = start + (HEALTH_VALID_DAYS - 1) * DAY;
    expect(check.isCurrent()).toBe(true);
    clock.now = start + HEALTH_VALID_DAYS * DAY - 1;
    expect(check.isCurrent()).toBe(true);
    clock.now = start + HEALTH_VALID_DAYS * DAY;
    expect(check.isCurrent()).toBe(false);
    // Completed again: current again, with the new day.
    expect(check.markDone()).toBe(true);
    expect(check.checkedOn()).toBe(dayOf(clock.now));
    expect(check.isCurrent()).toBe(true);
  });

  it('does not count a day in the future or anything unreadable', () => {
    const { store, check } = setup();
    store.setItem(HEALTH_KEY, dayOf(T0 + 3 * DAY));
    expect(check.isCurrent()).toBe(false);
    store.setItem(HEALTH_KEY, dayOf(T0 + DAY / 2));
    expect(check.isCurrent()).toBe(true);
    for (const bad of ['yes', '{"day":"2027-01-02"}', '2027-13-45', '']) {
      store.setItem(HEALTH_KEY, bad);
      expect(check.isCurrent()).toBe(false);
      expect(check.checkedOn()).toBeNull();
    }
  });

  it('a browser that keeps nothing: not current, and says so', () => {
    const { store, check } = setup();
    store.broken = true;
    expect(check.markDone()).toBe(false);
    expect(check.isCurrent()).toBe(false);
    const none = createHealthCheck(() => null);
    expect(none.markDone()).toBe(false);
    expect(none.isCurrent()).toBe(false);
  });

  it('"delete all your data" removes it with the rest', () => {
    const local = new Memory();
    const tab = new Memory();
    const check = createHealthCheck(
      () => local,
      () => T0
    );
    check.markDone();
    local.setItem('gfe.lang.v1', 'en');
    local.setItem('other.site', 'kept');
    const data = createLocalData(
      () => local,
      () => tab,
      () => {},
      () => T0
    );
    expect(check.isCurrent()).toBe(true);
    expect(data.clearAll()).toBe(true);
    expect(check.isCurrent()).toBe(false);
    expect([...local.data.keys()]).toEqual(['other.site']);
  });
});

describe('health check answers', () => {
  const no: HealthAnswers = Object.fromEntries(
    HEALTH_QUESTIONS.map((q) => [q, false])
  );
  it('needs every question answered', () => {
    expect(HEALTH_QUESTIONS).toHaveLength(6);
    expect(allAnswered({})).toBe(false);
    expect(mayContinue({}, true)).toBe(false);
    const five: HealthAnswers = { ...no };
    delete five.recent;
    expect(mayContinue(five, false)).toBe(false);
    expect(mayContinue(no, false)).toBe(true);
  });
  it('after any "yes", only with the tick', () => {
    for (const q of HEALTH_QUESTIONS) {
      const a = { ...no, [q]: true };
      expect(anyYes(a)).toBe(true);
      expect(mayContinue(a, false)).toBe(false);
      expect(mayContinue(a, true)).toBe(true);
    }
  });
  it('every question has words in both languages', () => {
    for (const locale of ['vi', 'en'] as const)
      for (const q of HEALTH_QUESTIONS) {
        const text = STRINGS[locale][`health.q.${q}` as MessageKey];
        expect(text).toMatch(/\?$/);
      }
  });
});

describe('legal pages', () => {
  const PUBLIC = path.resolve(__dirname, '../../public');

  it('the static files are exactly what the app says (yarn legal)', () => {
    for (const kind of ['privacy', 'terms'] as const)
      expect(readFileSync(path.join(PUBLIC, `${kind}.html`), 'utf8')).toBe(
        legalHtml(kind)
      );
  });

  it('the static files load nothing and run nothing', () => {
    for (const kind of ['privacy', 'terms'] as const) {
      const html = legalHtml(kind);
      expect(html).not.toMatch(
        /<script|<link|<img|<iframe|src=|@import|url\(/i
      );
      expect(html).toContain("default-src 'none'");
      // The only address outside the site: the project's issues page.
      const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
      for (const h of hrefs)
        expect(h === ISSUES_URL || h!.startsWith('./') || h === '#en').toBe(
          true
        );
      expect(hrefs).toContain(ISSUES_URL);
    }
    expect(legalHtml('terms')).toContain(`href="${STATIC_HREF.sources}"`);
  });

  it('names no person, e-mail address or phone number', () => {
    const all = JSON.stringify([PRIVACY, TERMS, DISCLAIMER]);
    expect(all).not.toMatch(/@|\+84|\b0\d{9}\b/);
    for (const kind of ['privacy', 'terms'] as const)
      expect(legalHtml(kind)).not.toMatch(/mailto:|tel:/);
  });

  it('says the same in both languages', () => {
    for (const doc of [PRIVACY, TERMS]) {
      const ids = (l: 'vi' | 'en') => doc[l].sections.map((s) => s.id);
      expect(ids('vi')).toEqual(ids('en'));
      doc.vi.sections.forEach((s, i) => {
        const e = doc.en.sections[i]!;
        expect(s.p?.length ?? 0).toBe(e.p?.length ?? 0);
        expect(s.list?.length ?? 0).toBe(e.list?.length ?? 0);
        expect(s.links?.map((l) => l.to)).toEqual(e.links?.map((l) => l.to));
      });
    }
    expect(DISCLAIMER.vi.points).toHaveLength(DISCLAIMER.en.points.length);
  });

  it('covers what the round asked for', () => {
    const en = JSON.stringify([PRIVACY.en, TERMS.en, DISCLAIMER.en]);
    for (const must of [
      'not a medical device',
      'estimates',
      'chest pain',
      'shortness of breath',
      'pregnant',
      'surgery',
      'No cookies, no analytics',
      'under 16',
      'Data sources',
      'To the extent the law allows',
      'Your answers are not stored',
    ])
      expect(en).toContain(must);
    const vi = JSON.stringify([PRIVACY.vi, TERMS.vi, DISCLAIMER.vi]);
    for (const must of [
      'không phải thiết bị y tế',
      'ước tính',
      'khó thở',
      'mang thai',
      'phẫu thuật',
      'Không cookie, không analytics',
      'dưới 16 tuổi',
      'Nguồn dữ liệu',
      'Trong phạm vi pháp luật cho phép',
      'Câu trả lời của bạn không được lưu',
    ])
      expect(vi).toContain(must);
  });
});
