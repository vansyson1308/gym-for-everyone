/**
 * Follows a movement from its joint coordinates to the drawn avatar and
 * measures what a viewer could take for a broken body (R21, SQ-1):
 *
 *   yarn workspace @gfe/web-demo avatar-audit                  numbers
 *   yarn workspace @gfe/web-demo avatar-audit --check          fails on a regression
 *   yarn workspace @gfe/web-demo avatar-audit --sheet squat-clean out.png
 *
 * Stages: A joint coordinates, B raw skeleton, C smoothed skeleton,
 * D avatar shapes, E/F the avatar framed on the stage with its floor.
 * All lengths are shares of the torso length (T).
 */
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  AvatarSmoother,
  bodyExtent,
  buildAvatar,
  Framer,
  IDX,
  placementBox,
  type DrawList,
  type LandmarkLike,
  type P,
} from '@gfe/avatar';
import { ExerciseEngine, type ExerciseDef, type PoseFrame } from '@gfe/core';
import { toFrames, type PreviewData } from '../src/lib/preview';
import { POSE_ASPECT, startPose } from '../src/lib/poses';
import { postureFor } from '../src/lib/stage';
import { ROOT } from './previewLib';

const DATA = path.join(ROOT, 'apps/web-demo/public/data/preview');
const SIDES = ['left', 'right'] as const;
const K = 1000;

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const quantile = (xs: readonly number[], f: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))]! : NaN;
};

function toSegment(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const k = l
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l))
    : 0;
  return dist(p, { x: a.x + dx * k, y: a.y + dy * k });
}

/** Distance from a point to a closed outline, negative inside it. */
export function signedDistance(p: P, outline: readonly P[]): number {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!;
    const b = outline[j]!;
    d = Math.min(d, toSegment(p, a, b));
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside ? -d : d;
}

/**
 * Space between the end of the shin and the foot, as a share of the torso;
 * above 0 the background shows between them. Null when either is not drawn.
 */
export function ankleGap(
  list: DrawList,
  side: 'left' | 'right'
): number | null {
  const shin = list.shapes.find((s) => s.key === `${side}:shin`);
  const foot = list.shapes.find((s) => s.key === `${side}:foot`);
  if (!shin || shin.kind !== 'capsule' || !foot) return null;
  return (signedDistance(shin.b, foot.path) - shin.rb) / list.unit;
}

const shapesOf = (
  lm: readonly LandmarkLike[],
  aspect: number,
  minVis: number
): DrawList =>
  buildAvatar(lm, { aspect, width: aspect * K, height: K, minVis });

export type Clip = { id: string; exercise: string; frames: PoseFrame[] };

export function loadClip(id: string): Clip {
  const read = <T>(f: string) =>
    JSON.parse(readFileSync(path.join(DATA, f), 'utf8')) as T;
  const { sets } = read<{ sets: { id: string; exercise: string }[] }>(
    'index.json'
  );
  return {
    id,
    exercise: sets.find((s) => s.id === id)!.exercise,
    frames: toFrames(read<PreviewData>(`${id}.json`)),
  };
}

const loadDef = (id: string) =>
  JSON.parse(
    readFileSync(path.join(ROOT, `content/exercises/${id}.json`), 'utf8')
  ) as ExerciseDef;

export type Audit = {
  clip: string;
  frames: number;
  /** Frames where background shows between shin and foot, per side. */
  gapFrames: Record<'left' | 'right', number>;
  drawnFrames: Record<'left' | 'right', number>;
  worstGap: { value: number; frame: number; t: number; side: string };
  /** Foot travel inside one counted rep (p50, max), standing exercises. */
  footTravel: { p50: number; max: number } | null;
  /** p95 / p5 of the drawn length of a limb over the clip. */
  lengthSpread: Record<'thigh' | 'shin', number>;
  /** Frames whose left and right legs fit the previous frame crossed over. */
  swaps: number;
  /** Changes of which side is drawn in front, over the clip. */
  nearFlips: number;
  /** Lowest foot point above the drawn floor line (p50, p95). */
  aboveFloor: { p50: number; p95: number };
};

export function audit(clip: Clip): Audit {
  const { frames } = clip;
  const def = loadDef(clip.exercise);
  const minVis = def.postureGate.minVisibility;
  const aspect = frames[0]!.width / frames[0]!.height;
  const smoother = new AvatarSmoother();
  const framer = new Framer({ posture: postureFor(clip.exercise) });
  const stage = { width: 412, height: 700, top: 0, bottom: 700, keepOut: [] };
  const engine = new ExerciseEngine(def);
  const reps: { startT: number; endT: number }[] = [];
  const out: Audit = {
    clip: clip.id,
    frames: frames.length,
    gapFrames: { left: 0, right: 0 },
    drawnFrames: { left: 0, right: 0 },
    worstGap: { value: -Infinity, frame: -1, t: 0, side: '' },
    footTravel: null,
    lengthSpread: { thigh: 1, shin: 1 },
    swaps: 0,
    nearFlips: 0,
    aboveFloor: { p50: 0, p95: 0 },
  };
  const feet: { t: number; p: P; T: number }[] = [];
  const lengths = { thigh: [] as number[], shin: [] as number[] };
  const above: number[] = [];
  let prev: LandmarkLike[] | null = null;
  let front: string | null = null;
  frames.forEach((f, i) => {
    for (const e of engine.process(f))
      if (e.type === 'REP_DONE')
        reps.push({ startT: e.rep.startT, endT: e.rep.endT });
    const lm = smoother.smooth(f.lm, f.t);
    const list = shapesOf(lm, aspect, minVis);
    if (!list.shapes.length) return;
    const px = (k: number): P => ({
      x: lm[k]!.x * aspect * K,
      y: lm[k]!.y * K,
    });
    for (const side of SIDES) {
      const g = ankleGap(list, side);
      if (g === null) continue;
      out.drawnFrames[side]++;
      if (g > 0) out.gapFrames[side]++;
      if (g > out.worstGap.value)
        out.worstGap = { value: g, frame: i, t: f.t, side };
    }
    const near = SIDES.map((s) => ({
      s,
      v: lm[IDX.hip[s]]!.v + lm[IDX.knee[s]]!.v + lm[IDX.ankle[s]]!.v,
    })).sort((a, b) => b.v - a.v)[0]!.s;
    lengths.thigh.push(dist(px(IDX.hip[near]), px(IDX.knee[near])));
    lengths.shin.push(dist(px(IDX.knee[near]), px(IDX.ankle[near])));
    const a = px(IDX.heel[near]);
    const b = px(IDX.foot[near]);
    feet.push({
      t: f.t,
      p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      T: list.unit,
    });
    if (prev) {
      const at = (l: readonly LandmarkLike[], k: number): P => ({
        x: l[k]!.x * aspect * K,
        y: l[k]!.y * K,
      });
      const legs = [IDX.knee, IDX.ankle];
      const sum = (cross: boolean) =>
        legs.reduce(
          (acc, j) =>
            acc +
            dist(at(lm, j.left), at(prev!, cross ? j.right : j.left)) +
            dist(at(lm, j.right), at(prev!, cross ? j.left : j.right)),
          0
        );
      // Crossed over by a clear margin, not two legs seen on one line.
      if (sum(false) > sum(true) + 0.2 * list.unit) out.swaps++;
    }
    prev = lm;
    const order = list.shapes
      .filter((s) => s.part === 'thigh')
      .map((s) => s.side)
      .join();
    if (front !== null && order !== front) out.nearFlips++;
    front = order;
    const e = bodyExtent(lm, aspect, { minVis });
    framer.update(e, f.t, stage);
    const u = framer.extent();
    if (e && u) above.push(((u.y1 - e.y1) * K) / list.unit);
  });
  for (const k of ['thigh', 'shin'] as const)
    out.lengthSpread[k] =
      quantile(lengths[k], 0.95) / quantile(lengths[k], 0.05);
  if (postureFor(clip.exercise) === 'standing' && reps.length) {
    const travel = reps.map((r) => {
      const xs = feet.filter((x) => x.t >= r.startT && x.t <= r.endT);
      const span = (k: 'x' | 'y') =>
        Math.max(...xs.map((x) => x.p[k])) - Math.min(...xs.map((x) => x.p[k]));
      return (
        Math.hypot(span('x'), span('y')) /
        quantile(
          xs.map((x) => x.T),
          0.5
        )
      );
    });
    out.footTravel = { p50: quantile(travel, 0.5), max: Math.max(...travel) };
  }
  out.aboveFloor = { p50: quantile(above, 0.5), p95: quantile(above, 0.95) };
  return out;
}

export const clipIds = () =>
  readdirSync(DATA)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .map((f) => f.replace('.json', ''));

/** The seven moments of one counted rep, by how far the knee has bent. */
export function repMoments(clip: Clip, nth = 2): { i: number; name: string }[] {
  const engine = new ExerciseEngine(loadDef(clip.exercise));
  const reps: { startT: number; endT: number }[] = [];
  for (const f of clip.frames)
    for (const e of engine.process(f))
      if (e.type === 'REP_DONE')
        reps.push({ startT: e.rep.startT, endT: e.rep.endT });
  const rep = reps[Math.min(nth, reps.length - 1)]!;
  const asp = clip.frames[0]!.width / clip.frames[0]!.height;
  const bend = (f: PoseFrame) => {
    const one = (s: 'left' | 'right') => {
      const at = (k: number) => ({ x: f.lm[k]!.x * asp, y: f.lm[k]!.y });
      const h = at(IDX.hip[s]);
      const k = at(IDX.knee[s]);
      const a = at(IDX.ankle[s]);
      const u = Math.atan2(h.y - k.y, h.x - k.x);
      const w = Math.atan2(a.y - k.y, a.x - k.x);
      const d = Math.abs(((u - w) * 180) / Math.PI) % 360;
      return 180 - (d > 180 ? 360 - d : d);
    };
    return (one('left') + one('right')) / 2;
  };
  const idx = clip.frames.flatMap((f, i) =>
    f.t >= rep.startT && f.t <= rep.endT ? [i] : []
  );
  const b = idx.map((i) => bend(clip.frames[i]!));
  const low = b.indexOf(Math.max(...b));
  const rest = Math.min(...b);
  const level = (f: number) => rest + f * (b[low]! - rest);
  const down = (f: number) => b.findIndex((x, k) => k <= low && x >= level(f));
  const up = (f: number) => {
    for (let k = low; k < b.length; k++) if (b[k]! <= level(f)) return k;
    return b.length - 1;
  };
  return [
    { i: idx[0]!, name: 'Đứng' },
    { i: idx[down(0.2)]!, name: 'Bắt đầu xuống' },
    { i: idx[down(0.55)]!, name: 'Giữa đường xuống' },
    { i: idx[low]!, name: 'Đáy' },
    { i: idx[up(0.85)]!, name: 'Bắt đầu lên' },
    { i: idx[up(0.5)]!, name: 'Giữa đường lên' },
    { i: idx[idx.length - 1]!, name: 'Đứng lại' },
  ];
}

const poly = (path_: readonly P[]) =>
  `M${path_.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;

export function avatarSvg(list: DrawList): string {
  return list.shapes
    .map(
      (s) =>
        `<path d="${poly(s.path)}" fill="${s.fill}" opacity="${s.alpha}" stroke="${s.stroke}" stroke-width="${(list.unit * 0.018).toFixed(2)}" stroke-linejoin="round"/>`
    )
    .join('');
}

const BONES: [number, number][] = [
  [11, 12],
  [23, 24],
  ...[0, 1].flatMap((s): [number, number][] => [
    [11 + s, 13 + s],
    [13 + s, 15 + s],
    [11 + s, 23 + s],
    [23 + s, 25 + s],
    [25 + s, 27 + s],
    [27 + s, 29 + s],
    [29 + s, 31 + s],
    [27 + s, 31 + s],
  ]),
];

async function sheet(id: string, out: string): Promise<void> {
  const { chromium } = await import('@playwright/test');
  const clip = loadClip(id);
  const def = loadDef(clip.exercise);
  const minVis = def.postureGate.minVisibility;
  const aspect = clip.frames[0]!.width / clip.frames[0]!.height;
  const smoother = new AvatarSmoother();
  const framer = new Framer({ posture: postureFor(clip.exercise) });
  const W = 230;
  const H = 300;
  const stage = { width: W, height: H, top: 0, bottom: H - 6, keepOut: [] };
  const want = new Map(repMoments(clip).map((m) => [m.i, m.name]));
  const columns: string[] = [];
  clip.frames.forEach((f, i) => {
    const lm = smoother.smooth(f.lm, f.t);
    const e = bodyExtent(lm, aspect, { minVis });
    const p = framer.update(e, f.t, stage);
    const name = want.get(i);
    if (!name || !p) return;
    const bones = (l: readonly LandmarkLike[], colour: string) => {
      const at = (k: number) => ({
        x: l[k]!.x * p.s + (p.ox - 0) + l[k]!.x * p.s * (aspect - 1),
        y: l[k]!.y * p.s + p.oy,
      });
      return BONES.filter(([a, b]) => Math.min(l[a]!.v, l[b]!.v) >= 0.15)
        .map(([a, b]) => {
          const q = at(a);
          const r = at(b);
          return `<line x1="${q.x}" y1="${q.y}" x2="${r.x}" y2="${r.y}" stroke="${colour}" stroke-width="2.5" stroke-linecap="round" opacity="${Math.min(l[a]!.v, l[b]!.v) >= minVis ? 1 : 0.35}"/><circle cx="${r.x}" cy="${r.y}" r="3" fill="${colour}"/>`;
        })
        .join('');
    };
    const list = buildAvatar(lm, {
      aspect,
      width: W,
      height: H,
      box: placementBox(p, aspect, stage),
      fit: 'contain',
      minVis,
    });
    const floor = framer.extent()!.y1 * p.s + p.oy;
    const line = `<line x1="0" y1="${floor}" x2="${W}" y2="${floor}" stroke="#334155" stroke-width="2"/>`;
    const gaps = SIDES.map((s) => ankleGap(list, s)).filter(
      (g): g is number => g !== null
    );
    const c = (k: number) =>
      `${f.lm[k]!.x.toFixed(3)}; ${f.lm[k]!.y.toFixed(3)}`;
    const cell = (body: string) =>
      `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
    columns.push(
      `<td><b>${name}</b><br><small>khung ${i} · ${(f.t / 1000).toFixed(2)} s<br>cổ chân ${c(27)}<br>gót ${c(29)}<br>mũi chân ${c(31)}</small></td>` +
        `<td>${cell(line + bones(f.lm, '#38BDF8'))}</td>` +
        `<td>${cell(line + bones(lm, '#34D399'))}</td>` +
        `<td>${cell(line + avatarSvg(list))}<br><small>khe cổ chân ${Math.max(...gaps).toFixed(3)} T</small></td>`
    );
  });
  const rows = ['A. Toạ độ', 'B. Khung thô', 'C. Làm mượt', 'D–F. Avatar'].map(
    (h, r) =>
      `<tr><th>${h}</th>${columns.map((c) => c.split('</td><td>').map((x) => x.replace(/^<td>|<\/td>$/g, ''))[r]).map((x) => `<td>${x}</td>`)}</tr>`
  );
  const html = `<meta charset="utf-8"><style>body{margin:0;padding:16px;background:#0B1220;color:#E2E8F0;font:15px 'Noto Sans','DejaVu Sans',sans-serif;width:max-content}table{border-spacing:6px}td{background:#111A2B;text-align:center;padding:4px;border-radius:8px}th{width:90px}small{color:#94A3B8}</style><h3>${id}: một rep qua từng tầng</h3><table>${rows.join('').replace(/<\/td>,<td>/g, '</td><td>')}</table>`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.setContent(html);
  await (await page.$('body'))!.screenshot({ path: out });
  await browser.close();
}

function report(a: Audit): string {
  const pct = (s: 'left' | 'right') =>
    a.drawnFrames[s] ? `${a.gapFrames[s]}/${a.drawnFrames[s]}` : 'không vẽ';
  return `| ${a.clip} | ${a.frames} | ${pct('left')} | ${pct('right')} | ${a.worstGap.value.toFixed(3)} (khung ${a.worstGap.frame}) | ${a.footTravel ? `${a.footTravel.p50.toFixed(3)} / ${a.footTravel.max.toFixed(3)}` : '–'} | ${a.lengthSpread.thigh.toFixed(2)} / ${a.lengthSpread.shin.toFixed(2)} | ${a.swaps} | ${a.nearFlips} | ${a.aboveFloor.p50.toFixed(3)} / ${a.aboveFloor.p95.toFixed(3)} |`;
}

async function main(argv: string[]): Promise<void> {
  const k = argv.indexOf('--sheet');
  if (k >= 0) return sheet(argv[k + 1]!, argv[k + 2]!);
  console.log(
    '| Bộ | Khung | Khe chân trái | Khe chân phải | Khe lớn nhất (T) | Bàn chân trôi trong rep p50 / max (T) | Co giãn đùi / cẳng (p95/p5) | Đảo trái phải | Đổi lớp gần/xa | Chân cao hơn sàn p50 / p95 (T) |'
  );
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  let open = 0;
  for (const id of clipIds()) {
    const a = audit(loadClip(id));
    open += a.gapFrames.left + a.gapFrames.right;
    console.log(report(a));
  }
  for (const id of ['squat', 'pushup', 'plank']) {
    const list = shapesOf(startPose(id), POSE_ASPECT, 0.25);
    const g = SIDES.map((s) => ankleGap(list, s) ?? 0);
    if (Math.max(...g) > 0) open++;
    console.log(
      `\nTư thế đứng/nằm dựng bằng số ${id}: khe ${g.map((x) => x.toFixed(3)).join(' / ')} T`
    );
  }
  if (argv.includes('--check') && open > 0) {
    console.error(`\n${open} drawn feet are detached from their shin`);
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('avatar-audit.ts'))
  void main(process.argv.slice(2));
