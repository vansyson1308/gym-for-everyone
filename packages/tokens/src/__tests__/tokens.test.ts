import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  blend,
  colors,
  contrast,
  cssVariables,
  radius,
  scrim,
  spacing,
  touchTarget,
} from '../index';

const ROOT = path.resolve(__dirname, '../../../..');

describe('design tokens (docs/DESIGN.md)', () => {
  it('keeps the app theme values', () => {
    const theme = readFileSync(path.join(ROOT, 'example/src/theme.ts'), 'utf8');
    const block = /colors = \{([\s\S]*?)\}/.exec(theme)![1]!;
    const entries = [...block.matchAll(/(\w+): '(#[0-9A-Fa-f]{6})'/g)];
    expect(entries.length).toBeGreaterThan(5);
    for (const [, k, v] of entries) {
      expect(colors[k as keyof typeof colors]).toBe(v);
    }
    expect(theme).toContain(
      `spacing = { xs: ${spacing.xs}, sm: ${spacing.sm}, md: ${spacing.md}, lg: ${spacing.lg}, xl: ${spacing.xl} }`
    );
    expect(theme).toContain(`radius = { md: ${radius.md}, lg: ${radius.lg} }`);
  });

  it('meets WCAG AA on the background and surface', () => {
    for (const bg of [colors.background, colors.surface]) {
      for (const fg of [colors.text, colors.textMuted]) {
        expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const fg of [
        colors.ok,
        colors.attention,
        colors.danger,
        colors.info,
      ]) {
        expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Text on coloured buttons uses the background colour.
    for (const fill of [colors.ok, colors.attention, colors.danger]) {
      expect(contrast(colors.background, fill)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('matches the ratios written in DESIGN.md', () => {
    const r = (a: string) =>
      Math.round(contrast(a, colors.background) * 100) / 100;
    expect(r(colors.ok)).toBe(7.38);
    expect(r(colors.attention)).toBe(8.72);
    expect(r(colors.danger)).toBe(6.77);
    expect(r(colors.text)).toBe(17.89);
    expect(r(colors.textMuted)).toBe(8.92);
    expect(r(colors.info)).toBe(7.36);
  });

  it('keeps text readable on the scrim over a white pixel (DESIGN §6.1)', () => {
    const worst = blend(scrim.color, '#FFFFFF', scrim.alpha);
    expect(worst).toBe('#282E3B');
    for (const fg of [
      colors.text,
      colors.textMuted,
      colors.ok,
      colors.attention,
      colors.danger,
      colors.info,
    ]) {
      expect(contrast(fg, worst)).toBeGreaterThanOrEqual(4.5);
    }
    // The first choice (0.8) does not pass: the reason the scrim is 0.88.
    const at08 = blend(scrim.color, '#FFFFFF', 0.8);
    expect(contrast(colors.danger, at08)).toBeLessThan(4.5);
  });

  it('asks 48 px touch targets (DESIGN §6.9)', () => {
    expect(touchTarget).toBe(48);
  });

  it('emits CSS variables', () => {
    expect(cssVariables()).toContain('--c-text-muted: #A5B4CC;');
    expect(cssVariables()).toContain('--s-md: 16px;');
  });
});
