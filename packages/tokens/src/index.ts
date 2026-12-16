/**
 * Design tokens (docs/DESIGN.md). The base values are the app's
 * example/src/theme.ts, unchanged (a test compares them); R12 adds the three
 * meaning states (ok / attention / danger), type sizes for reading from
 * 2–3 m, and motion.
 */
export const colors = {
  background: '#0B1220',
  surface: '#141E33',
  surfaceAlt: '#1C2944',
  primary: '#10B981',
  primaryDark: '#0E8F67',
  text: '#F8FAFC',
  textMuted: '#A5B4CC',
  border: '#26355A',
  warning: '#F59E0B',
  disabled: '#3B4763',
  // R12, docs/DESIGN.md §2: meaning carried by colour and shape.
  ok: '#10B981',
  attention: '#F59E0B',
  danger: '#F87171',
  info: '#60A5FA',
  // Skeleton, as the app's camera view draws it.
  boneOk: '#00E676',
  boneOff: '#FF9800',
  jointKey: '#00FFFF',
} as const;

export type ColorToken = keyof typeof colors;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

export const radius = { md: 12, lg: 20 } as const;

/** Type sizes, CSS px (docs/DESIGN.md §1, §3). */
export const type = {
  /** The one huge number: share of viewport height, with a floor. */
  bigNumberVh: 22,
  bigNumberMinPx: 120,
  /** The message line (coach or correction). */
  message: 28,
  metric: 20,
  body: 16,
  small: 13,
} as const;

/** Minimum touch target, CSS px. */
export const touchTarget = 44;

/** Motion durations, ms (0 under prefers-reduced-motion). */
export const motion = { fast: 150, normal: 250 } as const;

/** WCAG 2.1 relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #RRGGBB colour: ${hex}`);
  const c = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255);
  const lin = c.map((x) =>
    x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

/** WCAG 2.1 contrast ratio of two colours (1..21). */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Tokens as CSS custom properties (web). */
export function cssVariables(): string {
  const lines = Object.entries(colors).map(
    ([k, v]) =>
      `  --c-${k.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}: ${v};`
  );
  for (const [k, v] of Object.entries(spacing))
    lines.push(`  --s-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(radius))
    lines.push(`  --r-${k}: ${v}px;`);
  return `:root {\n${lines.join('\n')}\n}`;
}
