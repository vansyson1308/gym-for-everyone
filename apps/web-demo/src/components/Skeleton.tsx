/** Joints and bones on a dark stage (no images of people; rule 4). */
import { useEffect, useRef } from 'react';
import type { Landmark } from '@gfe/core';
import { colors } from '@gfe/tokens';

const BONES: ReadonlyArray<readonly [number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
  [28, 32],
];
const KEY = [11, 12, 23, 24, 25, 26, 27, 28];
/** Body joints drawn as dots (hand points 17–22 are left out: they read as noise). */
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

export type SkeletonProps = {
  landmarks: readonly Landmark[] | null;
  /** Frame width / height. */
  aspect: number;
  ok: boolean;
  mirrored?: boolean;
  minVis?: number;
  /** Draw over a transparent background (camera) or the dark stage. */
  overlay?: boolean;
  /**
   * Zoom to this region (normalised frame coordinates) instead of the whole
   * frame, so a small figure in a wide clip stays readable from a distance.
   */
  box?: Box | null;
};

export type Box = { x0: number; y0: number; x1: number; y1: number };

export function Skeleton({
  landmarks,
  aspect,
  ok,
  mirrored = false,
  minVis = 0.5,
  overlay = false,
  box = null,
}: SkeletonProps) {
  const ref = useRef<HTMLCanvasElement>(null);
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
    // Fit the frame, or the zoom box, in the canvas (contain).
    const view = box ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
    const bw = (view.x1 - view.x0) * aspect;
    const bh = view.y1 - view.y0;
    const scale = Math.min(w / bw, h / bh);
    const fw = aspect * scale;
    const fh = scale;
    const ox = (w - bw * scale) / 2 - view.x0 * fw;
    const oy = (h - bh * scale) / 2 - view.y0 * fh;
    if (!overlay && !box) {
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + 0.5, oy + 0.5, fw - 1, fh - 1);
    }
    if (!landmarks) return;
    const px = (p: Landmark) => ({
      x: ox + (mirrored ? 1 - p.x : p.x) * fw,
      y: oy + p.y * fh,
    });
    // Line widths follow the drawn body, not the frame.
    const unit = Math.min(w, h);
    const seen = (i: number) => (landmarks[i]?.v ?? 0) >= minVis;
    const bone = ok ? colors.boneOk : colors.boneOff;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, unit / 70);
    ctx.strokeStyle = bone;
    for (const [a, b] of BONES) {
      if (!seen(a) || !seen(b)) continue;
      const p = px(landmarks[a]!);
      const q = px(landmarks[b]!);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    const r = Math.max(3, unit / 90);
    for (const i of JOINTS) {
      if (!landmarks[i] || !seen(i)) continue;
      const p = px(landmarks[i]!);
      ctx.fillStyle = KEY.includes(i) ? colors.jointKey : bone;
      ctx.beginPath();
      ctx.arc(p.x, p.y, KEY.includes(i) ? r * 1.4 : r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Head: a plain circle at the nose (no face).
    if (seen(0) && seen(11) && seen(12)) {
      const n = px(landmarks[0]!);
      const s1 = px(landmarks[11]!);
      const s2 = px(landmarks[12]!);
      const sh = Math.hypot(s1.x - s2.x, s1.y - s2.y);
      ctx.strokeStyle = bone;
      ctx.beginPath();
      ctx.arc(
        n.x,
        n.y,
        Math.max(r * 3, Math.min(unit / 10, sh * 0.45 + r * 2)),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
  });
  return (
    <canvas
      ref={ref}
      className={overlay ? 'skeleton overlay' : 'skeleton'}
      aria-label="skeleton"
    />
  );
}
