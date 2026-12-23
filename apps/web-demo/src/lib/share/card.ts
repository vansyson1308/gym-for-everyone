/**
 * Result card (R14-web, MS-16 a): a PNG drawn on the device after the
 * workout summary, 1080×1920 (stories) or 1080×1080 (square). It shows the
 * avatar in the best pose of the session, the exercise, the reps counted
 * and with good form, the tempo, the project name and the demo (or
 * challenge) link. Never a weight, a height, a name or a place: the input
 * type has no field for them and `checkShareInput` refuses extra fields.
 *
 * Made only from a `ShareInput` (joint numbers + counts): no video element,
 * no camera frame, no image comes in.
 */
import { bodyExtent, placementBox, placeOnFloor, postureOf } from '@gfe/avatar';
import { colors } from '@gfe/tokens';
import { fillSlots, type Locale } from '@gfe/session';
import { STRINGS, seconds, type MessageKey } from '../i18n';
import { drawFloor, paintAvatar } from './paint';
import {
  cardPose,
  checkShareInput,
  toLandmarks,
  type JointFrame,
  type ShareInput,
  type ShareStats,
} from './reel';

export type CardSize = 'portrait' | 'square';

export const CARD_PX: Record<CardSize, { w: number; h: number }> = {
  portrait: { w: 1080, h: 1920 },
  square: { w: 1080, h: 1080 },
};

export const BRAND = 'Gym for Everyone';

export type CardText = {
  brand: string;
  title: string;
  challenge: string | null;
  /** The big number and what it counts. */
  big: string;
  bigLabel: string;
  /** Smaller figures: value and label. */
  facts: Array<{ value: string; label: string }>;
  cta: string;
  link: string;
};

/** Everything written on a card (pure: tested in Node). */
export function cardText(stats: ShareStats, locale: Locale): CardText {
  const t = (k: MessageKey) => STRINGS[locale][k];
  const facts: CardText['facts'] = [];
  const hold = stats.heldSec !== null;
  if (!hold && stats.goodForm !== null)
    facts.push({
      value: `${stats.goodForm}/${stats.counted}`,
      label: t('card.good'),
    });
  if (stats.tempo)
    facts.push({
      value: `${seconds(stats.tempo.downMs, locale)} · ${seconds(stats.tempo.upMs, locale)} ${t('unit.s')}`,
      label: t('card.tempo'),
    });
  return {
    brand: BRAND,
    title: stats.name,
    challenge: stats.challenge,
    big: String(hold ? Math.floor(stats.heldSec!) : stats.counted),
    // Several sets are not one long hold (R23).
    bigLabel: !hold
      ? t('card.reps')
      : stats.sets > 1
        ? fillSlots(t('card.heldSets'), { n: String(stats.sets) })
        : t('card.held'),
    facts,
    cta: stats.challenge ? t('card.challenge') : t('card.cta'),
    link: stats.link.replace(/^https?:\/\//, ''),
  };
}

type Ctx = CanvasRenderingContext2D;

const FONT =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

function font(ctx: Ctx, px: number, weight = 700) {
  ctx.font = `${weight} ${px}px ${FONT}`;
}

/** Shrinks the font until the text fits `maxW`. */
function fitText(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  px: number,
  maxW: number,
  weight = 700
) {
  let size = px;
  font(ctx, size, weight);
  while (size > 12 && ctx.measureText(text).width > maxW) {
    size -= 2;
    font(ctx, size, weight);
  }
  ctx.fillText(text, x, y);
}

/**
 * A link exactly as typed: no ligatures or contextual forms (system fonts
 * draw "6x1" as "6×1", which a person would copy wrong).
 */
function linkText(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  px: number,
  maxW: number
) {
  const c = ctx as Ctx & { textRendering?: string };
  const was = c.textRendering;
  c.textRendering = 'optimizeSpeed';
  fitText(ctx, text, x, y, px, maxW);
  if (was !== undefined) c.textRendering = was;
}

/** The avatar on its floor, inside `area` (px). */
function drawPose(
  ctx: Ctx,
  pose: JointFrame | null,
  aspect: number,
  mirrored: boolean,
  area: { x0: number; y0: number; x1: number; y1: number }
) {
  const w = area.x1 - area.x0;
  const h = area.y1 - area.y0;
  const floorY = area.y1;
  const lm = pose ? toLandmarks(pose) : null;
  const e = lm
    ? bodyExtent(lm, aspect, { mirrored, minVis: 0.25, solidOnly: false })
    : null;
  if (!lm || !e) {
    drawFloor(ctx, ctx.canvas.width, floorY, null);
    return;
  }
  const lying = postureOf(e) === 'lying';
  const cx = (area.x0 + area.x1) / 2;
  let p = lying
    ? placeOnFloor(e, { floorY, cx, length: w * 0.9 })
    : placeOnFloor(e, { floorY, cx, height: h * 0.92 });
  // Never taller than the area or wider than it.
  const bw = (e.x1 - e.x0) * p.s;
  const bh = (e.y1 - e.y0) * p.s;
  const k = Math.min(1, (w * 0.94) / bw, (h * 0.96) / bh);
  if (k < 1)
    p = placeOnFloor(e, {
      floorY,
      cx,
      height: bh * k,
    });
  drawFloor(ctx, ctx.canvas.width, floorY, {
    cx: ((e.x0 + e.x1) / 2) * p.s + p.ox,
    half: ((e.x1 - e.x0) / 2) * p.s,
    unit: (e.y1 - e.y0) * p.s * 0.3,
  });
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  paintAvatar(ctx, lm, {
    aspect,
    width: W,
    height: H,
    fit: 'contain',
    box: placementBox(p, aspect, { width: W, height: H }, mirrored),
    mirrored,
    minVis: 0.25,
  });
}

function background(ctx: Ctx, w: number, h: number, glowY: number) {
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, glowY, 0, w / 2, glowY, w * 0.7);
  g.addColorStop(0, 'rgba(16,185,129,0.20)');
  g.addColorStop(1, 'rgba(16,185,129,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function facts(
  ctx: Ctx,
  list: CardText['facts'],
  x: number,
  y: number,
  w: number,
  rows: boolean
) {
  const gap = 24;
  const n = list.length;
  if (!n) return;
  const bw = rows ? w : (w - gap * (n - 1)) / n;
  list.forEach((f, i) => {
    const bx = rows ? x : x + i * (bw + gap);
    const by = rows ? y + i * (150 + gap) : y;
    ctx.fillStyle = colors.surface;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 150, 24);
    ctx.fill();
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'left';
    fitText(ctx, f.value, bx + 32, by + 76, 60, bw - 64);
    ctx.fillStyle = colors.textMuted;
    fitText(ctx, f.label, bx + 32, by + 122, 34, bw - 64, 500);
  });
}

/** Draws the card on a canvas of CARD_PX[size]. */
export function drawCard(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  input: ShareInput,
  size: CardSize,
  locale: Locale
): void {
  const { reel, stats } = checkShareInput(input);
  const { w, h } = CARD_PX[size];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d') as Ctx | null;
  if (!ctx) throw new Error('no 2d canvas');
  const text = cardText(stats, locale);
  const pose = cardPose(reel);
  const M = 72;
  ctx.textBaseline = 'alphabetic';
  if (size === 'portrait') {
    background(ctx, w, h, 760);
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.primary;
    font(ctx, 40, 800);
    ctx.fillText(text.brand.toUpperCase(), M, 140);
    ctx.fillStyle = colors.text;
    fitText(ctx, text.title, M, 236, 84, w - 2 * M, 800);
    if (text.challenge) {
      ctx.fillStyle = colors.attention;
      fitText(ctx, text.challenge, M, 306, 46, w - 2 * M);
    }
    drawPose(ctx, pose, reel.aspect, reel.mirrored, {
      x0: M,
      y0: 360,
      x1: w - M,
      y1: 1170,
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.text;
    font(ctx, 230, 800);
    ctx.fillText(text.big, M, 1430);
    const bigW = ctx.measureText(text.big).width;
    ctx.fillStyle = colors.textMuted;
    fitText(
      ctx,
      text.bigLabel,
      M + bigW + 28,
      1430,
      52,
      w - 2 * M - bigW - 28,
      600
    );
    facts(ctx, text.facts, M, 1490, w - 2 * M, false);
    ctx.fillStyle = colors.textMuted;
    fitText(ctx, text.cta, M, 1772, 38, w - 2 * M, 500);
    ctx.fillStyle = colors.primary;
    linkText(ctx, text.link, M, 1830, 42, w - 2 * M);
  } else {
    background(ctx, w, h, 560);
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.primary;
    font(ctx, 34, 800);
    ctx.fillText(text.brand.toUpperCase(), M, 110);
    ctx.fillStyle = colors.text;
    fitText(ctx, text.title, M, 186, 64, w - 2 * M, 800);
    if (text.challenge) {
      ctx.fillStyle = colors.attention;
      fitText(ctx, text.challenge, M, 240, 38, w - 2 * M);
    }
    drawPose(ctx, pose, reel.aspect, reel.mirrored, {
      x0: M - 20,
      y0: 290,
      x1: 560,
      y1: 880,
    });
    const rx = 600;
    const rw = w - rx - M;
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.text;
    font(ctx, 190, 800);
    ctx.fillText(text.big, rx, 460);
    ctx.fillStyle = colors.textMuted;
    fitText(ctx, text.bigLabel, rx, 520, 40, rw, 600);
    facts(ctx, text.facts, rx, 560, rw, true);
    ctx.fillStyle = colors.textMuted;
    fitText(ctx, text.cta, M, 966, 32, w - 2 * M, 500);
    ctx.fillStyle = colors.primary;
    linkText(ctx, text.link, M, 1014, 36, w - 2 * M);
  }
}

/** The card as a PNG blob. */
export async function cardPng(
  input: ShareInput,
  size: CardSize,
  locale: Locale
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  drawCard(canvas, input, size, locale);
  // Encoded synchronously, once per card: the async encoders (toBlob,
  // OffscreenCanvas.convertToBlob) never called back for a second card in
  // headless Chromium (R14-web), and a card must come out every time.
  const url = canvas.toDataURL('image/png');
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}
