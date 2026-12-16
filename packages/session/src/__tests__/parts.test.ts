import { describe, expect, it } from '@jest/globals';
import type { RepRecord } from '@gfe/core';
import { fillSlots, formatNumber, formatSeconds, numberWords } from '../format';
import { liftMs, slowdown, velocityLoss } from '../slowdown';
import {
  checkSessionContent,
  pickLine,
  renderLine,
  repContext,
} from '../coach';
import { CONTENT } from './helpers';

const rep = (i: number, upMs: number, romPct = 100): RepRecord => ({
  index: i,
  startT: i * 3000,
  endT: i * 3000 + 2000,
  countT: i * 3000 + 2000,
  durationMs: 900 + 200 + upMs,
  outcome: 'valid',
  formScore: 100,
  romPct,
  romAngle: 85,
  tempo: { downMs: 900, bottomMs: 200, upMs },
  romLeftPct: null,
  romRightPct: null,
  faults: [],
  slow: false,
});

describe('format', () => {
  it('uses the Vietnamese decimal comma', () => {
    expect(formatNumber(1.25, 1, 'vi')).toBe('1,3');
    expect(formatNumber(1.25, 1, 'en')).toBe('1.3');
    expect(formatSeconds(900, 'vi')).toBe('0,9');
  });

  it('counts aloud in Vietnamese and English', () => {
    const vi = [0, 1, 5, 10, 11, 14, 15, 20, 21, 24, 25, 30, 99].map((n) =>
      numberWords(n, 'vi')
    );
    expect(vi).toEqual([
      'không',
      'một',
      'năm',
      'mười',
      'mười một',
      'mười bốn',
      'mười lăm',
      'hai mươi',
      'hai mươi mốt',
      'hai mươi tư',
      'hai mươi lăm',
      'ba mươi',
      'chín mươi chín',
    ]);
    expect(numberWords(21, 'en')).toBe('twenty-one');
    expect(numberWords(13, 'en')).toBe('thirteen');
    expect(numberWords(120, 'vi')).toBe('120');
  });

  it('throws on an unknown slot', () => {
    expect(fillSlots('{a} và {b}', { a: '1', b: '2' })).toBe('1 và 2');
    expect(() => fillSlots('{c}', {})).toThrow(/unknown slot/);
  });
});

describe('slowdown rule (ADR-0013)', () => {
  it('uses the lifting phase, else half the rep', () => {
    expect(liftMs(rep(0, 800))).toBe(800);
    expect(liftMs({ ...rep(0, 800), tempo: null, durationMs: 2000 })).toBe(
      1000
    );
    expect(velocityLoss(1000, 800)).toBeCloseTo(0.2, 9);
  });

  it('needs the baseline reps plus one', () => {
    expect(slowdown([rep(0, 800), rep(1, 800), rep(2, 800)])).toBeNull();
    expect(
      slowdown([rep(0, 800), rep(1, 800), rep(2, 800), rep(3, 800)])!.active
    ).toBe(false);
  });

  it('ignores changes within the timing resolution', () => {
    // 300 → 380 ms is a 21 % velocity loss but only 80 ms (2–3 frames).
    const fast = [rep(0, 300), rep(1, 300), rep(2, 320)];
    expect(slowdown([...fast, rep(3, 380), rep(4, 380)])!.active).toBe(false);
    expect(slowdown([...fast, rep(3, 400), rep(4, 410)])!.active).toBe(true);
  });

  it('fires on two consecutive reps with ≥ 20 % velocity loss', () => {
    // Baseline: the fastest of the first three (700 ms).
    const base = [rep(0, 800), rep(1, 700), rep(2, 750)];
    const one = slowdown([...base, rep(3, 900), rep(4, 800)])!;
    expect(one.active).toBe(false);
    const two = slowdown([...base, rep(3, 880), rep(4, 900)])!;
    expect(two).toMatchObject({
      active: true,
      baselineLiftMs: 700,
      baselineIndex: 1,
      currentLiftMs: 900,
    });
    expect(two.loss).toBeCloseTo(1 - 700 / 900, 6);
    // Range is not part of the rule (ROM has its own correction).
    const shallow = slowdown([...base, rep(3, 700, 75), rep(4, 700, 75)])!;
    expect(shallow.active).toBe(false);
  });
});

describe('coach line contexts', () => {
  it('orders the contexts', () => {
    expect(repContext(10, 10, true)).toBe('done');
    expect(repContext(8, 10, true)).toBe('slowingNearEnd');
    expect(repContext(5, 10, true)).toBe('slowing');
    expect(repContext(9, 10, false)).toBe('oneLeft');
    expect(repContext(8, 10, false)).toBe('twoLeft');
    expect(repContext(5, 10, false)).toBe('half');
    expect(repContext(3, 10, false)).toBe('plain');
    expect(repContext(3, null, false)).toBe('plain');
    expect(repContext(2, 3, false)).toBe('oneLeft');
  });

  it('renders numbers as words and picks deterministically', () => {
    const l = pickLine(CONTENT, 'twoLeft', 7);
    expect(pickLine(CONTENT, 'twoLeft', 7)).toBe(l);
    expect(renderLine(l, 'vi', { n: 8, left: 2 })).toMatch(/^Tám\. /);
    expect(renderLine(l, 'en', { n: 8, left: 2 })).toMatch(/^Eight\. /);
  });
});

describe('content/coach/session/lines.json', () => {
  it('passes the content check', () => {
    expect(checkSessionContent(CONTENT)).toEqual([]);
  });

  it('catches broken content', () => {
    const bad = structuredClone(CONTENT);
    bad.lines.push({
      ...bad.lines[0]!,
      text: { vi: '{n}. Một hai ba bốn năm sáu bảy tám.', en: '{cue}' },
    });
    bad.lines.push({ ...bad.lines[1]!, id: 'x.safety', priority: 'safety' });
    bad.corrections.rom = { vi: 'Hạ sâu hơn', en: 'Go deeper {value}' };
    bad.notices.noisy = { vi: 'Đừng lo cân nặng', en: 'ok' };
    const errs = checkSessionContent({
      ...bad,
      lines: bad.lines.filter((l) => l.when !== 'holdHalf'),
    });
    const joined = errs.join('\n');
    expect(joined).toMatch(/duplicate id/);
    expect(joined).toMatch(/9 words > 8/);
    expect(joined).toMatch(/slot \{cue\} not allowed in plain/);
    expect(joined).toMatch(/x.safety: safety priority/);
    expect(joined).toMatch(/no line for context holdHalf/);
    expect(joined).toMatch(/correction rom/);
    expect(joined).toMatch(/banned word/);
  });
});
