/**
 * Canvas painting shared by the workout stage, the result card and the
 * avatar clip: the floor line with the body's shadow, and the avatar's
 * draw list (packages/avatar, already sorted far → near).
 */
import {
  buildAvatar,
  type AvatarOptions,
  type LandmarkLike,
} from '@gfe/avatar';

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

/** Fills and outlines the avatar for these landmarks; returns its unit (px). */
export function paintAvatar(
  ctx: CanvasRenderingContext2D,
  lm: readonly LandmarkLike[] | null,
  opts: AvatarOptions
): number {
  const { shapes, unit } = buildAvatar(lm, opts);
  ctx.lineJoin = 'round';
  const outline = Math.max(1.5, unit * 0.018);
  for (const s of shapes) {
    // A muscle is a flat tint; only an unmeasured one has an outline.
    const muscle = s.kind === 'muscle';
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    s.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = s.fill;
    ctx.fill();
    if (muscle && !s.dashed) continue;
    ctx.lineWidth = muscle ? Math.max(1, unit * 0.012) : outline;
    if (muscle) ctx.setLineDash([unit * 0.03, unit * 0.022]);
    ctx.strokeStyle = s.stroke;
    ctx.stroke();
    if (muscle) ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  return unit;
}
