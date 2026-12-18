/**
 * Avatar replay clip (R14-web, MS-16 b): 5-8 s of the person's own joint
 * numbers (the last three reps, or the best one), redrawn as the avatar on
 * a stage with the count, recorded from a canvas with MediaRecorder. The
 * browsers without canvas capture or MediaRecorder get the image only.
 *
 * Input is a `ShareInput` (numbers only, `checkShareInput`): the canvas
 * never sees a camera frame.
 */
import {
  bodyExtent,
  placementBox,
  placeOnFloor,
  postureOf,
  unionExtent,
  type Extent,
} from '@gfe/avatar';
import { colors } from '@gfe/tokens';
import type { Locale } from '@gfe/session';
import { STRINGS } from '../i18n';
import { BRAND } from './card';
import { drawFloor, paintAvatar } from './paint';
import {
  checkShareInput,
  clipWindow,
  countAt,
  frameAt,
  toLandmarks,
  type Reel,
  type ShareInput,
} from './reel';

export const CLIP_PX = { w: 720, h: 1280 } as const;
export const CLIP_FPS = 30;

/** Container types tried in order (Safari records MP4, others WebM). */
export const CLIP_TYPES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

export function pickClipType(
  isSupported: (t: string) => boolean
): string | null {
  for (const t of CLIP_TYPES) if (isSupported(t)) return t;
  return null;
}

/** Can this browser record a clip? */
export function clipSupported(): boolean {
  if (typeof MediaRecorder === 'undefined') return false;
  if (typeof HTMLCanvasElement === 'undefined') return false;
  if (!('captureStream' in HTMLCanvasElement.prototype)) return false;
  return pickClipType((t) => MediaRecorder.isTypeSupported(t)) !== null;
}

/** One fixed framing for the whole clip: the union of its poses. */
export function clipExtentOf(
  reel: Reel,
  from: number,
  to: number
): Extent | null {
  const list: Extent[] = [];
  for (const f of reel.frames) {
    if (f.t < from || f.t > to) continue;
    const e = bodyExtent(toLandmarks(f), reel.aspect, {
      mirrored: reel.mirrored,
      minVis: 0.25,
      solidOnly: false,
    });
    if (e) list.push(e);
  }
  return unionExtent(list);
}

/** Draws clip time `t` (ms of the set) on a CLIP_PX canvas. */
export function drawClipFrame(
  ctx: CanvasRenderingContext2D,
  reel: Reel,
  e: Extent | null,
  t: number,
  title: string,
  unit: string
): void {
  const { w, h } = CLIP_PX;
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colors.primary;
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(BRAND.toUpperCase(), 48, 84);
  ctx.fillStyle = colors.text;
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText(title, 48, 150);
  const floorY = 1010;
  if (e) {
    const lying = postureOf(e) === 'lying';
    const p = lying
      ? placeOnFloor(e, { floorY, cx: w / 2, length: w * 0.88 })
      : placeOnFloor(e, { floorY, cx: w / 2, height: 720 });
    drawFloor(ctx, w, floorY, {
      cx: ((e.x0 + e.x1) / 2) * p.s + p.ox,
      half: ((e.x1 - e.x0) / 2) * p.s,
      unit: (e.y1 - e.y0) * p.s * 0.3,
    });
    const f = frameAt(reel, t);
    if (f)
      paintAvatar(ctx, toLandmarks(f), {
        aspect: reel.aspect,
        width: w,
        height: h,
        fit: 'contain',
        box: placementBox(
          p,
          reel.aspect,
          { width: w, height: h },
          reel.mirrored
        ),
        mirrored: reel.mirrored,
        minVis: 0.25,
      });
  } else drawFloor(ctx, w, floorY, null);
  const n = countAt(reel, t);
  ctx.fillStyle = colors.text;
  ctx.font = '800 190px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(n), 48, 1220);
  const nw = ctx.measureText(String(n)).width;
  ctx.fillStyle = colors.textMuted;
  ctx.font = '600 40px system-ui, sans-serif';
  ctx.fillText(unit, 48 + nw + 20, 1220);
}

export type ClipResult = { blob: Blob; type: string; ms: number };

/**
 * Records the clip in real time (5-8 s). Resolves null when the browser
 * cannot record or there is nothing to show.
 */
export async function recordClip(
  input: ShareInput,
  locale: Locale,
  title: string
): Promise<ClipResult | null> {
  const { reel } = checkShareInput(input);
  if (!clipSupported()) return null;
  const win = clipWindow(reel);
  if (!win) return null;
  const type = pickClipType((t) => MediaRecorder.isTypeSupported(t))!;
  const canvas = document.createElement('canvas');
  canvas.width = CLIP_PX.w;
  canvas.height = CLIP_PX.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const e = clipExtentOf(reel, win.from, win.to);
  const unit =
    reel.mode === 'hold'
      ? STRINGS[locale]['card.held']
      : STRINGS[locale]['card.reps'];
  drawClipFrame(ctx, reel, e, win.from, title, unit);
  const stream = canvas.captureStream(CLIP_FPS);
  const rec = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: 2_500_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (ev) => {
    if (ev.data.size) chunks.push(ev.data);
  };
  const done = new Promise<void>((res) => {
    rec.onstop = () => res();
  });
  const length = win.to - win.from;
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((res) => {
    const step = () => {
      const el = performance.now() - t0;
      drawClipFrame(ctx, reel, e, win.from + Math.min(el, length), title, unit);
      if (el >= length) res();
      else setTimeout(step, 1000 / CLIP_FPS);
    };
    step();
  });
  rec.stop();
  await done;
  for (const tr of stream.getTracks()) tr.stop();
  return { blob: new Blob(chunks, { type }), type, ms: length };
}
