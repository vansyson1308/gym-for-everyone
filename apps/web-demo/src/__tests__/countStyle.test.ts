/**
 * MVP checklist A6 (owner's decision after QC-R15): a shown number that is
 * not confirmed yet (ADR-0020) is drawn in another style than a confirmed
 * one, on the workout screen and on the video-scoring panel.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { blend, colors, contrast, scrim } from '@gfe/tokens';
import type { SessionState } from '@gfe/session';
import { BigCount } from '../components/WorkoutScreen';
import { BigNumber } from '../components/WorkoutPanel';
import { isProvisional } from '../lib/countStyle';

type Reps = SessionState['reps'];

function reps(over: Partial<Reps>): Reps {
  return {
    confirmed: 0,
    target: 10,
    left: 10,
    shown: 0,
    held: 0,
    withdrawn: null,
    ...over,
  };
}

function stateOf(r: Reps): SessionState {
  return {
    support: { timerMode: false, message: null },
    mode: 'reps',
    hold: null,
    reps: r,
  } as unknown as SessionState;
}

const HELD = reps({ shown: 1, held: 1 });
const CONFIRMED = reps({ confirmed: 1, shown: 1, left: 9 });
const WITHDRAWN = reps({ withdrawn: { t: 5000, from: 1, to: 0 } });

/** The element with data-testid="count" and the number inside it. */
function countOf(html: string) {
  const m = /<div([^>]*data-testid="count"[^>]*)>(.*?)<\/div>/.exec(html);
  expect(m).not.toBeNull();
  const attrs = m![1]!;
  const inner = m![2]!;
  const num = /<span class="([^"]*)" data-n="(\d+)">(\d+)<\/span>/.exec(inner);
  expect(num).not.toBeNull();
  // The hidden bold copy (CSS ::after) reads the same number.
  expect(num![2]).toBe(num![3]);
  return {
    provisional: /data-provisional="([^"]*)"/.exec(attrs)?.[1],
    cls: num![1]!.split(/\s+/),
    n: Number(num![3]),
  };
}

describe('the count not confirmed yet looks different (A6)', () => {
  it('is provisional only while part of the shown count is held', () => {
    expect(isProvisional(HELD)).toBe(true);
    expect(isProvisional(reps({ confirmed: 3, shown: 5, held: 2 }))).toBe(true);
    expect(isProvisional(CONFIRMED)).toBe(false);
    expect(isProvisional(reps({}))).toBe(false);
    // A number taken back is the confirmed count: the normal style.
    expect(isProvisional(WITHDRAWN)).toBe(false);
  });

  it('workout screen: held number styled apart, normal once confirmed', () => {
    const noop = () => undefined;
    const held = countOf(
      renderToStaticMarkup(
        createElement(BigCount, { state: stateOf(HELD), onOpen: noop })
      )
    );
    expect(held).toMatchObject({ provisional: 'true', n: 1 });
    expect(held.cls).toContain('unconfirmed');
    expect(held.cls).toContain('wsNum');

    const done = countOf(
      renderToStaticMarkup(
        createElement(BigCount, { state: stateOf(CONFIRMED), onOpen: noop })
      )
    );
    expect(done).toMatchObject({ provisional: 'false', n: 1 });
    expect(done.cls).not.toContain('unconfirmed');

    // Taken back: the confirmed count, normal style, no pulse.
    const back = countOf(
      renderToStaticMarkup(
        createElement(BigCount, { state: stateOf(WITHDRAWN), onOpen: noop })
      )
    );
    expect(back).toMatchObject({ provisional: 'false', n: 0 });
    expect(back.cls).not.toContain('unconfirmed');
    expect(back.cls).not.toContain('pulse');
  });

  it('video-scoring panel: the same rule', () => {
    const held = countOf(
      renderToStaticMarkup(createElement(BigNumber, { state: stateOf(HELD) }))
    );
    expect(held).toMatchObject({ provisional: 'true', n: 1 });
    expect(held.cls).toEqual(['bigNum', 'unconfirmed']);
    for (const r of [CONFIRMED, WITHDRAWN]) {
      const c = countOf(
        renderToStaticMarkup(createElement(BigNumber, { state: stateOf(r) }))
      );
      expect(c.provisional).toBe('false');
      expect(c.cls).toEqual(['bigNum']);
    }
  });

  it('the style: lighter, muted colour, dashed underline', () => {
    const css = readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
    const ruleOf = (sel: string) => {
      const i = css.indexOf(`${sel} {`);
      expect(i).toBeGreaterThanOrEqual(0);
      return css.slice(i, css.indexOf('}', i));
    };
    // The light number is drawn over the bold one, out of the flow.
    const drawn = ruleOf(
      '.wsNum.unconfirmed::after, .bigNum.unconfirmed::after'
    );
    expect(drawn).toMatch(/content: attr\(data-n\)/);
    expect(drawn).toMatch(/position: absolute/);
    expect(drawn).toMatch(/color: var\(--c-text-muted\)/);
    expect(drawn).toMatch(/text-decoration-line: underline/);
    expect(drawn).toMatch(/text-decoration-style: dashed/);
    const weight = Number(/font-weight: (\d+)/.exec(drawn)?.[1]);
    // The confirmed number is drawn at 800 (.wsCount, .bigValue).
    expect(weight).toBeLessThanOrEqual(500);
    expect(css).toMatch(/\.wsCount \{[^}]*font-weight: 800/);
    expect(css).toMatch(/\.bigValue \{[^}]*font-weight: 800/);
    // The bold number stays in the flow, unseen, with no weight or size of
    // its own: the box (a keep-out area on the stage) does not change.
    // A class of its own: a bare `.provisional` rule (the old label's dashed
    // frame and padding) would change the box, and the stage view jumps.
    expect(css).not.toMatch(/(^|[\s,}])\.unconfirmed\b/);
    const box = ruleOf('.wsNum.unconfirmed, .bigNum.unconfirmed');
    expect(box).toMatch(/color: transparent/);
    expect(box).not.toMatch(/font-(weight|size)|letter-spacing|padding|margin/);
    // The pulse of a held number does not flash the bold copy in colour.
    expect(ruleOf('.wsNum.unconfirmed.pulse')).toMatch(
      /animation-name: gfePulseShape/
    );
    const shape = /@keyframes gfePulseShape \{([\s\S]*?)\n\}/.exec(css);
    expect(shape?.[1]).not.toMatch(/color/);
  });

  it('keeps at least 3:1 (large text) wherever the count is drawn', () => {
    const worst = blend(scrim.color, '#FFFFFF', scrim.alpha);
    for (const bg of [
      colors.background,
      colors.surface,
      colors.surfaceAlt,
      worst,
    ]) {
      expect(contrast(colors.textMuted, bg)).toBeGreaterThanOrEqual(3);
    }
    // And it is visibly not the confirmed colour.
    expect(colors.textMuted).not.toBe(colors.text);
  });
});
