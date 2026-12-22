/**
 * The twelve "Nhìn cơ" pictures of docs/showcase (R20 MV-4i): for each core
 * exercise its muscle map, and one frame at the bottom of a rep (the middle
 * of the hold for the plank) with the colours the page would draw there.
 *
 *   yarn workspace @gfe/web-demo muscle-showcase
 *
 * Frames are joint coordinates of dev clips, never pictures of a person.
 * There is no dev clip of a glute bridge, so that one frame is a pose built
 * from numbers, and its picture says so.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import {
  bodyExtent,
  buildAvatar,
  MAP_ASPECT,
  MAP_BOX,
  mapFigure,
  type DrawList,
  type LandmarkLike,
} from '@gfe/avatar';
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import { colors, muscleLevels } from '@gfe/tokens';
import { sideBody, toLandmarks } from '../../../packages/core/src/synth';
import { traceMuscles } from '../../../tools/fixtures/muscles';
import { STRINGS } from '../src/lib/i18n';
import {
  drawnMuscles,
  EXERCISE_MUSCLES,
  muscleName,
  musclePaint,
} from '../src/lib/muscles';
import { isDevClip, ROOT } from './previewLib';

const OUT = path.join(ROOT, 'docs/showcase');
const t = STRINGS.vi;

const CORE: ReadonlyArray<{ id: string; clip: string | null }> = [
  { id: 'squat', clip: 'squat-mendeley-s001-good-side' },
  { id: 'pushup', clip: 'pushup-mendeley-s001-good-side' },
  { id: 'plank', clip: 'plank-dvids-825280-a' },
  { id: 'lunge', clip: 'lunge-mmfit-w19-s1' },
  { id: 'situp', clip: 'situp-mmfit-w05-s1' },
  { id: 'glute-bridge', clip: null },
];

type Still = {
  lm: readonly LandmarkLike[];
  aspect: number;
  drive: number;
  caption: string;
};

const loadDef = (id: string) =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  ) as ExerciseDef;

/** The frame of a counted rep where the muscles work most. */
function still(id: string, clip: string): Still {
  const base = path.join(ROOT, 'fixtures', id, clip);
  const labels = JSON.parse(readFileSync(`${base}.labels.json`, 'utf8')) as {
    split?: string;
  };
  if (!isDevClip(clip, labels.split)) throw new Error(`${clip} is not dev`);
  const { frames } = JSON.parse(
    gunzipSync(readFileSync(`${base}.mp-full.landmarks.json.gz`)).toString()
  ) as { frames: PoseFrame[] };
  const tr = traceMuscles(loadDef(id), EXERCISE_MUSCLES[id]!, frames);
  // Frames where the whole trunk was seen (a missed frame has only zeros).
  const seen = (k: number) =>
    [11, 12, 23, 24].every((j) => frames[k]!.lm[j]!.v > 0.5);
  let i = -1;
  if (tr.reps.length) {
    for (const rep of tr.reps)
      tr.t.forEach((x, k) => {
        if (x < rep.startT || x > rep.endT || !seen(k)) return;
        if (i < 0 || tr.top[k]! > tr.top[i]!) i = k;
      });
  } else {
    const held = tr.holding.flatMap((h, k) => (h && seen(k) ? [k] : []));
    i = held[Math.floor(held.length / 2)] ?? -1;
  }
  if (i < 0) throw new Error(`${clip}: nothing counted`);
  const f = frames[i]!;
  return {
    lm: f.lm,
    aspect: f.width / f.height,
    drive: tr.top[i]!,
    caption: `Clip dev ${clip}, ${(f.t / 1000).toFixed(1).replace('.', ',')} giây`,
  };
}

/** The top of a glute bridge, lying on the back, seen from the side. */
function bridge(): Still {
  const body = sideBody({
    ankle: { x: 0.95, y: 0.8 },
    facing: 1,
    shin: 0,
    thigh: -103,
    torso: -112,
    neck: -95,
    upperArm: 100,
    forearm: 92,
  });
  return {
    lm: toLandmarks(body, { mirrorFarSide: 0.6 }),
    aspect: 720 / 1280,
    drive: 1,
    caption: 'Tư thế dựng bằng số (chưa có clip dev cho bài này)',
  };
}

const W = 760;
const H = 620;

function svg(list: DrawList, w: number, h: number): string {
  const shapes = list.shapes.map((s) => {
    const d = `M${s.path.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;
    const muscle = s.kind === 'muscle';
    const line =
      muscle && !s.dashed
        ? ''
        : ` stroke="${s.stroke}" stroke-width="${(list.unit * (muscle ? 0.012 : 0.018)).toFixed(2)}"` +
          (muscle
            ? ` stroke-dasharray="${(list.unit * 0.03).toFixed(1)} ${(list.unit * 0.022).toFixed(1)}"`
            : '');
    return `<path d="${d}" fill="${s.fill}" opacity="${s.alpha}"${line}/>`;
  });
  return `<svg width="${w}" height="${h}">${shapes.join('')}</svg>`;
}

function page(title: string, picture: string, id: string, foot: string) {
  const rows = drawnMuscles(id)
    .map((m) => {
      const c =
        m.level === null || m.level === undefined
          ? 'background:#E2E8F0;border-style:dashed'
          : `background:${muscleLevels[m.level - 1]}`;
      const level =
        m.level === null || m.level === undefined
          ? t['muscle.unmeasured']
          : t[`muscle.level.${m.level}` as 'muscle.level.1'];
      return `<li><i style="${c}"></i>${muscleName(m.group, 'vi')} <small>${level}</small></li>`;
    })
    .join('');
  return `<style>
    body{margin:0;width:${W}px;height:${H}px;background:${colors.background};color:${colors.text};font:18px/1.35 system-ui,sans-serif;display:flex;flex-direction:column}
    h1{font-size:24px;margin:18px 22px 0}main{flex:1;display:flex;align-items:center;gap:16px;padding:0 22px}
    ul{list-style:none;margin:0;padding:0;flex:1}li{display:flex;align-items:center;gap:8px;margin:7px 0}
    i{width:18px;height:18px;border:2px solid #E2E8F0;border-radius:5px;flex:none}small,footer{color:${colors.textMuted}}
    footer{font-size:14px;padding:0 22px 16px}</style>
    <h1>${title}</h1><main>${picture}<ul>${rows}</ul></main><footer>${foot}</footer>`;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const tab = await browser.newPage({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
  });
  const save = async (file: string, html: string) => {
    await tab.setContent(html);
    await tab.screenshot({ path: path.join(OUT, file) });
    console.log(file);
  };
  for (const { id, clip } of CORE) {
    const name = loadDef(id).name.vi;
    const honest = t['muscle.honest'];
    const face = (f: 'front' | 'back') =>
      svg(
        buildAvatar(mapFigure(f), {
          aspect: MAP_ASPECT,
          width: 230,
          height: 460,
          box: MAP_BOX,
          muscles: musclePaint(id),
        }),
        230,
        460
      );
    await save(
      `r20-muscle-map-${id}.png`,
      page(name, face('front') + face('back'), id, honest)
    );

    const s = clip ? still(id, clip) : bridge();
    const e = bodyExtent(s.lm, s.aspect, {})!;
    const m = 0.06 * Math.max(e.x1 - e.x0, e.y1 - e.y0);
    // bodyExtent uses the height as its unit; the box is in shares of each side.
    const box = {
      x0: (e.x0 - m) / s.aspect,
      x1: (e.x1 + m) / s.aspect,
      y0: e.y0 - m,
      y1: e.y1 + m,
    };
    await save(
      `r20-muscle-rep-${id}.png`,
      page(
        name,
        svg(
          buildAvatar(s.lm, {
            aspect: s.aspect,
            width: 470,
            height: 470,
            fit: 'contain',
            box,
            muscles: musclePaint(id, s.drive),
          }),
          470,
          470
        ),
        id,
        `${s.caption}. ${honest}`
      )
    );
  }
  await browser.close();
}

void main();
