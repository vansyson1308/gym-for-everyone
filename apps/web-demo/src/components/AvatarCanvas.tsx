/**
 * Draws the body avatar (packages/avatar, ADR-0014) on a canvas: the draw
 * list is already sorted far → near, so this only fills outlines in order.
 * Smoothing happens here, for drawing only; the engine got the raw points.
 */
import { useEffect, useRef, useState } from 'react';
import {
  AvatarSmoother,
  buildAvatar,
  type AvatarOptions,
  type LandmarkLike,
  type PartKey,
} from '@gfe/avatar';

export type Box = { x0: number; y0: number; x1: number; y1: number };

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
};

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
}: AvatarCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const smoother = useRef(new AvatarSmoother());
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
    const opts: AvatarOptions = {
      aspect,
      width: w,
      height: h,
      fit,
      box,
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
