/**
 * Draws the body avatar (packages/avatar, ADR-0014) on a canvas: the draw
 * list is already sorted far → near, so this only fills outlines in order.
 * Smoothing happens here, for drawing only; the engine got the raw points.
 *
 * With `stage` (R14-web, MS-15: no camera picture under the avatar) the
 * canvas is a stage: the view follows the body (`Framer`), a floor line runs
 * under it and a soft shadow sits on the floor.
 */
import { useEffect, useRef, useState } from 'react';
import {
  AvatarSmoother,
  bodyExtent,
  buildAvatar,
  Framer,
  placementBox,
  sizeShare,
  type AvatarOptions,
  type Extent,
  type LandmarkLike,
  type PartKey,
  type Placement,
  type Posture,
  type Stage,
} from '@gfe/avatar';

export type Box = { x0: number; y0: number; x1: number; y1: number };

export type StageOptions = {
  /** The exercise's posture (else from the body's shape). */
  posture?: Posture;
  /** A typical extent known in advance (a whole preview clip). */
  seed?: Extent | null;
  /** Free band and keep-out rectangles, in canvas px (measured each draw). */
  measure: (w: number, h: number) => Omit<Stage, 'width' | 'height'>;
  /** prefers-reduced-motion. */
  reduced?: boolean;
  /** Draw the floor line and the shadow (default true). */
  floor?: boolean;
};

export type FramingInfo = {
  posture: Posture;
  share: number;
  placement: Placement;
  stage: Stage;
  floorY: number;
};

declare global {
  interface Window {
    /** Last framing of the workout stage (tests read it). */
    __gfeFraming?: FramingInfo;
  }
}

export type AvatarCanvasProps = {
  landmarks: readonly LandmarkLike[] | null;
  /** Frame width / height. */
  aspect: number;
  /** Frame time, ms (drives the smoothing). */
  t?: number;
  fit?: 'contain' | 'cover';
  box?: Box | null;
  mirrored?: boolean;
  minVis?: number;
  highlight?: Partial<Record<PartKey, 'attention' | 'danger'>>;
  smooth?: boolean;
  className?: string;
  label?: string;
  stage?: StageOptions | null;
  /** Zoom box from the canvas size (drawings on a floor line). */
  boxFor?: ((w: number, h: number) => Box) | null;
};

const FLOOR = '#334155';

/** The floor line and the body's shadow (drawn before the body). */
export function drawFloor(
  ctx: CanvasRenderingContext2D,
  w: number,
  floorY: number,
  shadow: { cx: number; half: number; unit: number } | null
): void {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(51,65,85,0)');
  g.addColorStop(0.15, FLOOR);
  g.addColorStop(0.85, FLOOR);
  g.addColorStop(1, 'rgba(51,65,85,0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.fillRect(0, floorY - 1, w, 2);
  if (!shadow || shadow.half <= 0) return;
  const ry = Math.max(3, shadow.unit * 0.09);
  const rx = shadow.half * 1.1;
  ctx.save();
  ctx.translate(shadow.cx, floorY);
  ctx.scale(1, ry / rx);
  const r = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  r.addColorStop(0, 'rgba(0,0,0,0.55)');
  r.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = r;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function AvatarCanvas({
  landmarks,
  aspect,
  t,
  fit = 'contain',
  box = null,
  mirrored = false,
  minVis = 0.5,
  highlight,
  smooth = true,
  className = 'avatar',
  label = 'avatar',
  stage = null,
  boxFor = null,
}: AvatarCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const smoother = useRef(new AvatarSmoother());
  const framer = useRef<Framer | null>(null);
  // Redraw when the canvas changes size (rotation, drawer, window).
  const [, setSize] = useState(0);
  useEffect(() => {
    const c = ref.current;
    if (!c || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSize((n) => n + 1));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!landmarks || w === 0 || h === 0) {
      smoother.current.reset();
      return;
    }
    const lm =
      smooth && t !== undefined
        ? smoother.current.smooth(landmarks, t)
        : landmarks;
    let useBox = boxFor ? boxFor(w, h) : box;
    let useFit = fit;
    if (stage) {
      const f =
        framer.current &&
        framer.current.opts.reduced === (stage.reduced ?? false) &&
        framer.current.opts.posture === stage.posture
          ? framer.current
          : (framer.current = new Framer({
              reduced: stage.reduced ?? false,
              ...(stage.posture ? { posture: stage.posture } : {}),
            }));
      f.setSeed(stage.seed ?? null);
      const st: Stage = { width: w, height: h, ...stage.measure(w, h) };
      const e = bodyExtent(lm, aspect, { mirrored, minVis });
      const p = f.update(e, t ?? 0, st);
      if (p) {
        useBox = placementBox(p, aspect, st, mirrored);
        useFit = 'contain';
        const u = f.extent();
        if (u) {
          const posture = f.posture(u);
          const floorY = u.y1 * p.s + p.oy;
          window.__gfeFraming = {
            posture,
            share: sizeShare(u, p, st, posture),
            placement: p,
            stage: st,
            floorY,
          };
          if (stage.floor !== false) {
            const now = e ?? u;
            drawFloor(ctx, w, floorY, {
              cx: ((now.x0 + now.x1) / 2) * p.s + p.ox,
              half: ((now.x1 - now.x0) / 2) * p.s,
              unit: (u.y1 - u.y0) * p.s * 0.3,
            });
          }
        }
      }
    }
    const opts: AvatarOptions = {
      aspect,
      width: w,
      height: h,
      fit: useFit,
      box: useBox,
      mirrored,
      minVis,
      highlight,
    };
    const { shapes, unit } = buildAvatar(lm, opts);
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.5, unit * 0.018);
    for (const s of shapes) {
      ctx.globalAlpha = s.alpha;
      ctx.beginPath();
      s.path.forEach((p, i) =>
        i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)
      );
      ctx.closePath();
      ctx.fillStyle = s.fill;
      ctx.fill();
      ctx.strokeStyle = s.stroke;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
  return (
    <canvas ref={ref} className={className} aria-label={label} role="img" />
  );
}
