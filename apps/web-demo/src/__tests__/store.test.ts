/**
 * The Google Play listing (R35, docs/store/): the texts keep Play's limits
 * and metadata rules, the launcher vector renders as the store icon, the PNG
 * helpers round-trip, and the evidence table of the Data safety answers
 * points at lines that exist.
 */
import { describe, expect, it } from '@jest/globals';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  addAlpha,
  assetProblems,
  chars,
  decodePng,
  dropAlpha,
  encodePng,
  listingProblems,
  parseListing,
  parseVector,
  pngInfo,
  readColor,
  vectorSvg,
  type Raster,
} from '../../scripts/storeLib';

const ROOT = path.resolve(__dirname, '../../../..');
const STORE = path.join(ROOT, 'docs/store');
const RES = path.join(ROOT, 'apps/android-shell/android/app/src/main/res');
const read = (f: string) => readFileSync(path.join(ROOT, f), 'utf8');
const PRIVACY_URL =
  'https://vansyson1308.github.io/gym-for-everyone/privacy.html';

describe('store listing texts', () => {
  for (const lang of ['vi', 'en'] as const) {
    const md = read(`docs/store/listing.${lang}.md`);
    const l = parseListing(md);

    it(`${lang}: within Play's limits and metadata rules`, () => {
      expect(listingProblems(l, lang)).toEqual([]);
      expect(chars(l.title)).toBeLessThanOrEqual(30);
      expect(chars(l.short)).toBeLessThanOrEqual(80);
      expect(chars(l.full)).toBeLessThanOrEqual(4000);
      expect(chars(l.releaseNotes)).toBeLessThanOrEqual(500);
    });

    it(`${lang}: the app's own name, the privacy link, sharing without a camera image`, () => {
      const label = /<string name="app_name">([^<]+)<\/string>/.exec(
        readFileSync(path.join(RES, 'values/strings.xml'), 'utf8')
      )?.[1];
      expect(l.title).toBe(label);
      expect(read('docs/store/listing.vi.md')).toContain(PRIVACY_URL);
      // Sharing is the app's own plugin (R33); what leaves has no camera image.
      expect(l.full).toMatch(
        lang === 'vi' ? /không có hình camera/ : /no camera image/
      );
    });
  }

  it('the checks catch what Play forbids', () => {
    const ok = parseListing(read('docs/store/listing.en.md'));
    const bad = (patch: Partial<typeof ok>) =>
      listingProblems({ ...ok, ...patch }, 'en');
    expect(bad({ title: 'Gym for Everyone Free' })).toContain(
      'deal words in the title'
    );
    expect(bad({ short: 'The #1 home workout' }).join()).toContain('banned');
    expect(bad({ short: 'Best coach 💪' })).toContain('emoji');
    expect(bad({ full: ok.full.replace('cure, or', 'or') })).toContain(
      'health disclaimer missing'
    );
    expect(bad({ short: 'x'.repeat(81) })).toContain('short 81 chars');
    expect(bad({ short: 'WORKOUT at home' })).toContain('ALL CAPS');
  });
});

describe('store icon from the launcher vector', () => {
  const xml = readFileSync(
    path.join(RES, 'drawable/ic_launcher_foreground.xml'),
    'utf8'
  );

  it('reads every path of the adaptive icon foreground', () => {
    const v = parseVector(xml);
    expect(v.width).toBe(108);
    expect(v.height).toBe(108);
    const paths = v.groups.flatMap((g) => g.paths);
    expect(paths).toHaveLength(xml.match(/<path\b/g)!.length);
    expect(v.groups[0]).toMatchObject({
      scaleX: 0.1571,
      translateX: 13.78,
    });
  });

  it('draws them on the launcher background in the chosen crop', () => {
    const bg = readColor(
      readFileSync(path.join(RES, 'values/ic_launcher_background.xml'), 'utf8'),
      'ic_launcher_background'
    );
    expect(bg).toBe('#0B1220');
    const svg = vectorSvg(parseVector(xml), {
      size: 512,
      background: bg,
      crop: [13.5, 13.5, 81, 81],
    });
    expect(svg).toContain('viewBox="13.5 13.5 81 81"');
    expect(svg).toContain('fill="#0B1220"');
    expect(svg).toContain('translate(13.78 13.78) scale(0.1571 0.1571)');
    expect(svg.match(/<path /g)).toHaveLength(xml.match(/<path\b/g)!.length);
    // Android's defaults where the drawing sets nothing.
    expect(svg).toContain('stroke-linecap="butt"');
    expect(svg).toContain('fill="none"');
  });

  it('refuses drawing features it cannot render', () => {
    expect(() =>
      parseVector(
        '<vector android:viewportWidth="1" android:viewportHeight="1"><clip-path android:pathData="M0,0"/></vector>'
      )
    ).toThrow('clip-path');
    expect(() =>
      parseVector(
        '<vector android:viewportWidth="1" android:viewportHeight="1"><group android:rotation="9"></group></vector>'
      )
    ).toThrow('rotation');
  });
});

describe('PNG helpers', () => {
  const rgba = (w: number, h: number, alpha = 255): Raster => {
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = (i * 37) & 0xff;
      data[i * 4 + 1] = (i * 11) & 0xff;
      data[i * 4 + 2] = (255 - i * 5) & 0xff;
      data[i * 4 + 3] = alpha;
    }
    return { width: w, height: h, channels: 4, data };
  };

  it('round-trips RGBA and RGB', () => {
    const a = rgba(7, 5);
    const back = decodePng(encodePng(a));
    expect(back).toEqual({ ...a, data: back.data });
    expect([...back.data]).toEqual([...a.data]);
    const rgb = dropAlpha(a);
    const png = encodePng(rgb);
    expect(pngInfo(png)).toMatchObject({ width: 7, height: 5, colorType: 2 });
    expect([...decodePng(png).data]).toEqual([...rgb.data]);
  });

  it('will not drop an alpha that is not opaque', () => {
    expect(() => dropAlpha(rgba(2, 2, 128))).toThrow('not opaque');
  });

  it('gives the opaque icon the alpha channel Play asks for', () => {
    const a = rgba(512, 512);
    const rgb = dropAlpha(a);
    expect(assetProblems('icon', encodePng(rgb))).toEqual([
      'icon must be 32-bit PNG (with alpha)',
    ]);
    const back = addAlpha(rgb);
    expect(Buffer.compare(back.data, a.data)).toBe(0);
    expect(assetProblems('icon', encodePng(back))).toEqual([]);
    expect(addAlpha(a)).toBe(a);
  });

  it('checks the sizes Play asks for', () => {
    const rgb = (w: number, h: number): Raster => ({
      width: w,
      height: h,
      channels: 3,
      data: new Uint8Array(w * h * 3),
    });
    expect(assetProblems('feature', encodePng(rgb(1024, 500)))).toEqual([]);
    expect(assetProblems('feature', encodePng(rgba(1024, 500)))).toEqual([
      'feature must be 24-bit PNG (no alpha)',
    ]);
    expect(assetProblems('icon', encodePng(rgba(512, 512)))).toEqual([]);
    expect(assetProblems('phone', encodePng(rgb(1080, 1920)))).toEqual([]);
    expect(assetProblems('phone', encodePng(rgb(540, 960)))).toEqual([
      'screenshot under 1080 px tall',
    ]);
  });
});

describe('committed store graphics', () => {
  const dir = path.join(STORE, 'graphics');
  const files = existsSync(dir) ? readdirSync(dir) : [];

  it('has the icon, both feature graphics and 4 to 8 phone shots per language', () => {
    expect(files).toContain('icon-512.png');
    expect(files).toContain('feature-vi.png');
    expect(files).toContain('feature-en.png');
    for (const lang of ['vi', 'en']) {
      const n = files.filter((f) => f.startsWith(`phone-${lang}-`)).length;
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(8);
    }
  });

  it('every file is what Play accepts', () => {
    for (const f of files) {
      const kind = f.startsWith('icon')
        ? 'icon'
        : f.startsWith('feature')
          ? 'feature'
          : 'phone';
      expect([f, assetProblems(kind, readFileSync(path.join(dir, f)))]).toEqual(
        [f, []]
      );
    }
  });
});

describe('Data safety evidence', () => {
  it('every file:line in docs/store/data-safety.md exists', () => {
    const md = read('docs/store/data-safety.md');
    const full = new Map<string, string>();
    const refs = [...md.matchAll(/`([\w./-]+\.[a-z]+):(\d+)(?:-(\d+))?`/g)].map(
      (m) => {
        const file = m[1]!;
        if (file.includes('/')) full.set(path.basename(file), file);
        return { file, from: Number(m[2]), to: Number(m[3] ?? m[2]) };
      }
    );
    expect(refs.length).toBeGreaterThan(20);
    for (const r of refs) {
      const file = r.file.includes('/') ? r.file : full.get(r.file);
      expect([r.file, file !== undefined]).toEqual([r.file, true]);
      const lines = read(file!).split('\n').length;
      expect([r.file, r.to <= lines && r.from <= r.to]).toEqual([r.file, true]);
    }
  });
});
