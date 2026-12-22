/**
 * The muscle colours against the thresholds of MV-4b–d (docs/qc/QC-R20.md):
 *   yarn tsx tools/design/muscleColors.ts
 *
 * Lightness is CIE L* (D65). Colour blindness: the full protanopia and
 * deuteranopia matrices of Machado, Oliveira, Fernandes 2009 (IEEE TVCG
 * 15:1291–1298, doi 10.1109/TVCG.2009.113), applied to linear RGB. Hue is
 * reported in HSL and in CIELAB; both must pass.
 */
import { colors, contrast, luminance, muscleLevels } from '@gfe/tokens';
import { DEFAULT_PALETTE, muscleFill } from '@gfe/avatar';

type Rgb = [number, number, number];

const PROTAN = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];
const DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

const rgbOf = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const hexOf = (c: Rgb): string =>
  `#${c
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')
    .toUpperCase()}`;
const toLinear = (x: number) =>
  x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
const toSrgb = (x: number) =>
  x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;

export function lightness(hex: string): number {
  const y = luminance(hex);
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

export function simulate(hex: string, kind: 'protan' | 'deutan'): string {
  const lin = rgbOf(hex).map(toLinear);
  return hexOf(
    (kind === 'protan' ? PROTAN : DEUTAN).map((row) =>
      toSrgb(
        Math.max(
          0,
          Math.min(
            1,
            row.reduce((s, k, i) => s + k * lin[i]!, 0)
          )
        )
      )
    ) as Rgb
  );
}

export function hslHue(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b) || 1;
  const h =
    max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export function labHue(hex: string): number {
  const [r, g, b] = rgbOf(hex).map(toLinear) as Rgb;
  const f = (x: number) => (x > 0.008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  const h = (Math.atan2(200 * (y - z), 500 * (x - y)) * 180) / Math.PI;
  return (h + 360) % 360;
}

const apart = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export type ColourReport = {
  /** Smallest L* step between neighbouring levels, by viewing condition. */
  step: Record<'normal' | 'protan' | 'deutan', number>;
  /** Smallest contrast of levels 3 and 4 on each body colour. */
  contrast: Record<string, number>;
  /** Smallest hue distance to a fault colour, degrees. */
  hue: Record<'hsl' | 'lab', number>;
};

/** On the colours as drawn: each level filled on each body colour. */
export function colourReport(): ColourReport {
  const p = DEFAULT_PALETTE;
  const bodies = { near: p.near, far: p.far, torso: p.torso };
  const step = { normal: Infinity, protan: Infinity, deutan: Infinity };
  const ratios: Record<string, number> = {};
  for (const [name, body] of Object.entries(bodies)) {
    const drawn = [1, 2, 3, 4].map((l) => muscleFill(l, body));
    for (const kind of ['normal', 'protan', 'deutan'] as const) {
      const l = drawn.map((c) =>
        lightness(kind === 'normal' ? c : simulate(c, kind))
      );
      for (let i = 1; i < l.length; i++)
        step[kind] = Math.min(step[kind], l[i - 1]! - l[i]!);
    }
    ratios[name] = Math.min(
      contrast(drawn[2]!, body),
      contrast(drawn[3]!, body)
    );
  }
  const faults = [colors.attention, colors.danger];
  const hue = (of: (hex: string) => number) =>
    Math.min(
      ...muscleLevels.flatMap((m) => faults.map((f) => apart(of(m), of(f))))
    );
  return {
    step,
    contrast: ratios,
    hue: { hsl: hue(hslHue), lab: hue(labHue) },
  };
}

if (require.main === module)
  console.log(JSON.stringify(colourReport(), null, 2));
