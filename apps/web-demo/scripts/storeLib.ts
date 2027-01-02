/**
 * Google Play store listing helpers (R35, docs/store/): pure functions, no
 * browser, tested in src/__tests__/store.test.ts.
 *
 * - The Android launcher icon (an adaptive icon: a colour background and a
 *   vector drawable foreground) as an SVG, so that the 512×512 store icon is
 *   rendered from the very drawing the app ships.
 * - A small PNG decoder and encoder (8-bit RGB / RGBA, no interlace): Play
 *   wants the feature graphic and the screenshots as 24-bit PNG without an
 *   alpha channel, and the icon as 32-bit PNG.
 * - The listing texts in docs/store/listing.*.md: parsed and checked against
 *   Play's limits and metadata rules.
 */
import { deflateSync, inflateSync } from 'node:zlib';

// ---------------------------------------------------------------------------
// Vector drawable → SVG

export type VectorPath = {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  cap?: string;
  join?: string;
};
export type VectorGroup = {
  scaleX: number;
  scaleY: number;
  translateX: number;
  translateY: number;
  paths: VectorPath[];
};
export type VectorDrawable = {
  width: number;
  height: number;
  groups: VectorGroup[];
};

const attrs = (s: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/android:(\w+)\s*=\s*"([^"]*)"/g))
    out[m[1]!] = m[2]!;
  return out;
};
const num = (v: string | undefined, d: number) =>
  v === undefined ? d : Number(v);

/**
 * The subset of Android's VectorDrawable the launcher icon uses: one level of
 * `<group>` (scale, translate; no rotation or pivot) and `<path>` with
 * fill, stroke, width, cap and join. Anything else throws, so that a new
 * drawing feature cannot be dropped silently from the store icon.
 */
export function parseVector(xml: string): VectorDrawable {
  const body = xml.replace(/<!--[\s\S]*?-->/g, '');
  const root = /<vector\b([^>]*)>/.exec(body);
  if (!root) throw new Error('no <vector> element');
  const r = attrs(root[1]!);
  const v: VectorDrawable = {
    width: num(r.viewportWidth, NaN),
    height: num(r.viewportHeight, NaN),
    groups: [],
  };
  if (!(v.width > 0 && v.height > 0)) throw new Error('no viewport size');
  const top: VectorGroup = {
    scaleX: 1,
    scaleY: 1,
    translateX: 0,
    translateY: 0,
    paths: [],
  };
  let current: VectorGroup | null = null;
  for (const m of body.matchAll(/<(\/?)([\w-]+)\b([^>]*?)(\/?)>/g)) {
    const [, close, tag, rest] = m as unknown as [
      string,
      string,
      string,
      string,
    ];
    if (tag === 'vector') continue;
    if (tag === 'group') {
      if (close) {
        current = null;
        continue;
      }
      if (current) throw new Error('nested <group> is not supported');
      const a = attrs(rest);
      for (const k of Object.keys(a))
        if (
          !['scaleX', 'scaleY', 'translateX', 'translateY', 'name'].includes(k)
        )
          throw new Error(`group attribute ${k} is not supported`);
      current = {
        scaleX: num(a.scaleX, 1),
        scaleY: num(a.scaleY, 1),
        translateX: num(a.translateX, 0),
        translateY: num(a.translateY, 0),
        paths: [],
      };
      v.groups.push(current);
      continue;
    }
    if (tag === 'path') {
      const a = attrs(rest);
      for (const k of Object.keys(a))
        if (
          ![
            'pathData',
            'fillColor',
            'strokeColor',
            'strokeWidth',
            'strokeLineCap',
            'strokeLineJoin',
            'name',
          ].includes(k)
        )
          throw new Error(`path attribute ${k} is not supported`);
      if (!a.pathData) throw new Error('path without pathData');
      (current ?? top).paths.push({
        d: a.pathData,
        fill: a.fillColor,
        stroke: a.strokeColor,
        strokeWidth:
          a.strokeWidth === undefined ? undefined : Number(a.strokeWidth),
        cap: a.strokeLineCap,
        join: a.strokeLineJoin,
      });
      continue;
    }
    throw new Error(`<${tag}> is not supported`);
  }
  if (top.paths.length) v.groups.unshift(top);
  return v;
}

/** `<color name="…">#RRGGBB</color>` from a values XML file. */
export function readColor(xml: string, name: string): string {
  const m = new RegExp(
    `<color\\s+name="${name}"\\s*>\\s*(#[0-9A-Fa-f]{6,8})\\s*</color>`
  ).exec(xml);
  if (!m) throw new Error(`colour ${name} not found`);
  return m[1]!;
}

export type IconOptions = {
  /** Output size in px (square). */
  size: number;
  /** Full-bleed background colour; omitted: transparent. */
  background?: string;
  /** The part of the viewport to show, [x, y, w, h]; default all of it. */
  crop?: readonly [number, number, number, number];
};

/**
 * Android's default stroke cap and join are butt and miter, fill and stroke
 * none unless set; the group applies scale first, then translate, as SVG's
 * `translate() scale()`.
 */
export function vectorSvg(v: VectorDrawable, o: IconOptions): string {
  const [x, y, w, h] = o.crop ?? [0, 0, v.width, v.height];
  const paths = v.groups
    .map((g) => {
      const inner = g.paths
        .map((p) => {
          const a = [
            `d="${p.d}"`,
            `fill="${p.fill ?? 'none'}"`,
            `stroke="${p.stroke ?? 'none'}"`,
          ];
          if (p.strokeWidth !== undefined)
            a.push(`stroke-width="${p.strokeWidth}"`);
          a.push(`stroke-linecap="${p.cap ?? 'butt'}"`);
          a.push(`stroke-linejoin="${p.join ?? 'miter'}"`);
          return `<path ${a.join(' ')}/>`;
        })
        .join('');
      return `<g transform="translate(${g.translateX} ${g.translateY}) scale(${g.scaleX} ${g.scaleY})">${inner}</g>`;
    })
    .join('');
  const bg = o.background
    ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.background}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.size}" height="${o.size}" viewBox="${x} ${y} ${w} ${h}">${bg}${paths}</svg>`;
}

// ---------------------------------------------------------------------------
// PNG (8-bit RGB / RGBA, no interlace)

export type Raster = {
  width: number;
  height: number;
  /** 3 (RGB) or 4 (RGBA). */
  channels: 3 | 4;
  data: Uint8Array;
};

const SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type PngInfo = {
  width: number;
  height: number;
  bitDepth: number;
  /** 2 = RGB, 6 = RGBA (others are not written here). */
  colorType: number;
  interlace: number;
};

export function pngInfo(buf: Uint8Array): PngInfo {
  for (let i = 0; i < 8; i++)
    if (buf[i] !== SIGNATURE[i]) throw new Error('not a PNG');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (String.fromCharCode(...buf.subarray(12, 16)) !== 'IHDR')
    throw new Error('PNG without IHDR first');
  return {
    width: dv.getUint32(16),
    height: dv.getUint32(20),
    bitDepth: buf[24]!,
    colorType: buf[25]!,
    interlace: buf[28]!,
  };
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(buf: Uint8Array): Raster {
  const info = pngInfo(buf);
  if (info.bitDepth !== 8 || info.interlace !== 0)
    throw new Error('only 8-bit, non-interlaced PNG');
  const channels =
    info.colorType === 2 ? 3 : info.colorType === 6 ? 4 : undefined;
  if (!channels) throw new Error(`PNG colour type ${info.colorType}`);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const idat: Uint8Array[] = [];
  for (let at = 8; at < buf.length;) {
    const len = dv.getUint32(at);
    const type = String.fromCharCode(...buf.subarray(at + 4, at + 8));
    if (type === 'IDAT') idat.push(buf.subarray(at + 8, at + 8 + len));
    if (type === 'IEND') break;
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = info.width * channels;
  const data = new Uint8Array(stride * info.height);
  for (let y = 0; y < info.height; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const out = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x]!;
      const a = x >= channels ? data[out + x - channels]! : 0;
      const b = y > 0 ? data[out - stride + x]! : 0;
      const c = x >= channels && y > 0 ? data[out - stride + x - channels]! : 0;
      const p =
        f === 0
          ? 0
          : f === 1
            ? a
            : f === 2
              ? b
              : f === 3
                ? (a + b) >> 1
                : f === 4
                  ? paeth(a, b, c)
                  : NaN;
      if (Number.isNaN(p)) throw new Error(`PNG filter ${f}`);
      data[out + x] = (v + p) & 0xff;
    }
  }
  return { width: info.width, height: info.height, channels, data };
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/**
 * Each row gets the filter with the smallest sum of absolute values (the
 * usual heuristic), then zlib level 9: deterministic, and smaller than a
 * browser's fast screenshot encoding.
 */
export function encodePng(r: Raster): Buffer {
  const { width, height, channels, data } = r;
  const stride = width * channels;
  if (data.length !== stride * height) throw new Error('raster size');
  const raw = new Uint8Array((stride + 1) * height);
  const row = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const cur = y * stride;
    let best = Infinity;
    let bestF = 0;
    let bestRow = new Uint8Array(stride);
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const a = x >= channels ? data[cur + x - channels]! : 0;
        const b = y > 0 ? data[cur - stride + x]! : 0;
        const c =
          x >= channels && y > 0 ? data[cur - stride + x - channels]! : 0;
        const p =
          f === 0
            ? 0
            : f === 1
              ? a
              : f === 2
                ? b
                : f === 3
                  ? (a + b) >> 1
                  : paeth(a, b, c);
        const v = (data[cur + x]! - p) & 0xff;
        row[x] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < best) {
        best = sum;
        bestF = f;
        bestRow = row.slice();
      }
    }
    raw[y * (stride + 1)] = bestF;
    raw.set(bestRow, y * (stride + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * RGBA → RGB for a picture that must be opaque (feature graphic,
 * screenshots). Throws if any pixel is not fully opaque: such a picture would
 * change when its alpha is dropped.
 */
export function dropAlpha(r: Raster): Raster {
  if (r.channels === 3) return r;
  const n = r.width * r.height;
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (r.data[i * 4 + 3] !== 255)
      throw new Error(`pixel ${i} is not opaque (alpha ${r.data[i * 4 + 3]})`);
    out[i * 3] = r.data[i * 4]!;
    out[i * 3 + 1] = r.data[i * 4 + 1]!;
    out[i * 3 + 2] = r.data[i * 4 + 2]!;
  }
  return { width: r.width, height: r.height, channels: 3, data: out };
}

/**
 * RGB → RGBA, fully opaque: a browser writes an opaque screenshot without an
 * alpha channel even with `omitBackground`, and Play asks for a 32-bit icon.
 */
export function addAlpha(r: Raster): Raster {
  if (r.channels === 4) return r;
  const n = r.width * r.height;
  const out = new Uint8Array(n * 4).fill(255);
  for (let i = 0; i < n; i++) out.set(r.data.subarray(i * 3, i * 3 + 3), i * 4);
  return { width: r.width, height: r.height, channels: 4, data: out };
}

// ---------------------------------------------------------------------------
// Store assets and listing rules

/** Play Console Help 9866151 (preview assets) and 13393723, 9859348. */
export const PLAY = {
  icon: { width: 512, height: 512, maxBytes: 1024 * 1024 },
  feature: { width: 1024, height: 500 },
  /** Phone screenshots: 2 to 8, sides 320–3840 px, long side ≤ 2.3 × short. */
  phone: { min: 2, max: 8, minSide: 320, maxSide: 3840, maxRatio: 2.3 },
  maxScreenshotBytes: 8 * 1024 * 1024,
  title: 30,
  short: 80,
  full: 4000,
  releaseNotes: 500,
} as const;

/** What an asset must be before it goes into docs/store/graphics/. */
export function assetProblems(
  kind: 'icon' | 'feature' | 'phone',
  buf: Uint8Array
): string[] {
  const p: string[] = [];
  const i = pngInfo(buf);
  if (i.bitDepth !== 8) p.push(`bit depth ${i.bitDepth}`);
  if (kind === 'icon') {
    if (i.width !== PLAY.icon.width || i.height !== PLAY.icon.height)
      p.push(`icon is ${i.width}×${i.height}`);
    if (i.colorType !== 6) p.push('icon must be 32-bit PNG (with alpha)');
    if (buf.length > PLAY.icon.maxBytes) p.push(`icon is ${buf.length} bytes`);
    return p;
  }
  if (i.colorType !== 2) p.push(`${kind} must be 24-bit PNG (no alpha)`);
  if (kind === 'feature') {
    if (i.width !== PLAY.feature.width || i.height !== PLAY.feature.height)
      p.push(`feature graphic is ${i.width}×${i.height}`);
    return p;
  }
  const lo = Math.min(i.width, i.height);
  const hi = Math.max(i.width, i.height);
  if (lo < PLAY.phone.minSide || hi > PLAY.phone.maxSide)
    p.push(`screenshot sides ${i.width}×${i.height}`);
  if (hi / lo > PLAY.phone.maxRatio) p.push('screenshot too long');
  // The brief for R35: portrait 9:16, at least 1080 px tall.
  if (i.width * 16 !== i.height * 9) p.push('screenshot is not 9:16');
  if (i.height < 1080) p.push('screenshot under 1080 px tall');
  if (buf.length > PLAY.maxScreenshotBytes)
    p.push(`screenshot is ${buf.length} bytes`);
  return p;
}

export type Listing = {
  title: string;
  short: string;
  full: string;
  releaseNotes: string;
};
export const LISTING_FIELDS = [
  'title',
  'short',
  'full',
  'releaseNotes',
] as const;

/**
 * The listing texts: each field is the fenced `text` block right after an
 * HTML comment `<!-- play:<field> -->` in docs/store/listing.<lang>.md.
 */
export function parseListing(md: string): Listing {
  const out: Partial<Listing> = {};
  for (const f of LISTING_FIELDS) {
    const m = new RegExp(
      `<!-- play:${f} -->\\s*\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``
    ).exec(md);
    if (!m) throw new Error(`field ${f} not found`);
    out[f] = m[1]!;
  }
  return out as Listing;
}

/** Characters as Play counts them (Unicode code points). */
export const chars = (s: string) => [...s].length;

/**
 * Metadata rules (Play Console Help 9898842, 13393723) that a test can
 * check: lengths, no emoji, no ranking, price or programme claims, no
 * "free" / "no ads" in the title, the health disclaimer that the Health
 * Content and Services policy (16679511) asks for in the description.
 */
export function listingProblems(l: Listing, lang: 'vi' | 'en'): string[] {
  const p: string[] = [];
  if (chars(l.title) > PLAY.title) p.push(`title ${chars(l.title)} chars`);
  if (chars(l.short) > PLAY.short) p.push(`short ${chars(l.short)} chars`);
  if (chars(l.full) > PLAY.full) p.push(`full ${chars(l.full)} chars`);
  if (chars(l.releaseNotes) > PLAY.releaseNotes)
    p.push(`release notes ${chars(l.releaseNotes)} chars`);
  const all = `${l.title}\n${l.short}\n${l.full}\n${l.releaseNotes}`;
  if (/\p{Extended_Pictographic}/u.test(all)) p.push('emoji');
  const banned = [
    /#\s?1\b/,
    /\bno\.?\s?1\b/i,
    /số\s+(1|một)\b/i,
    /tốt nhất/i,
    /hàng đầu/i,
    /\bbest\b/i,
    /\btop\s?\d/i,
    /app of the year/i,
    /editor'?s choice/i,
    /giảm giá/i,
    /\d+\s?% off/i,
    /\bAI PT\b/i,
    /\bPT AI\b/i,
    /100\s?%/,
  ];
  for (const b of banned) if (b.test(all)) p.push(`banned wording ${b}`);
  if (/free|miễn phí|no ads|không quảng cáo/i.test(l.title))
    p.push('deal words in the title');
  if (/\p{Lu}{6,}/u.test(all)) p.push('ALL CAPS');
  const disclaimer =
    lang === 'en'
      ? 'not a medical device and does not diagnose, treat, cure, or prevent any medical condition'
      : 'không phải thiết bị y tế và không chẩn đoán, điều trị, chữa khỏi hay phòng ngừa bất kỳ bệnh nào';
  if (!l.full.includes(disclaimer)) p.push('health disclaimer missing');
  return p;
}
