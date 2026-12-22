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

/**
 * R20 (DESIGN §2): muscle levels 1–4, darker = more active. One violet hue,
 * so that level is told by lightness alone (it survives colour blindness)
 * and never looks like `attention` or `danger`. The avatar's body is light in
 * every theme, so the same four colours serve light and dark screens.
 */
export const muscleLevels = [
  '#B88BF6',
  '#9255E7',
  '#6322BF',
  '#37106E',
] as const;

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

/** Minimum touch target, CSS px (44 in R12, 48 from R13, DESIGN §6.9). */
export const touchTarget = 48;

/**
 * The see-through layer under text on the full-screen workout screen
 * (DESIGN §6.1). 0.8 was the first choice; at 0.8 over a white pixel the
 * danger, ok and info colours fall under 4.5:1, so it is 0.88.
 */
export const scrim = { color: '#0B1220', alpha: 0.88 } as const;

/** `fg` at opacity `alpha` over `bg`, as one #RRGGBB colour. */
export function blend(fg: string, bg: string, alpha: number): string {
  const rgb = (h: string) => {
    const m = /^#([0-9a-f]{6})$/i.exec(h);
    if (!m) throw new Error(`not a #RRGGBB colour: ${h}`);
    return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16));
  };
  const f = rgb(fg);
  const b = rgb(bg);
  return (
    '#' +
    f
      .map((x, i) =>
        Math.round(alpha * x + (1 - alpha) * b[i]!)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
      .toUpperCase()
  );
}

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
  muscleLevels.forEach((v, i) => lines.push(`  --c-muscle-${i + 1}: ${v};`));
  return `:root {\n${lines.join('\n')}\n}`;
}
