/**
 * Auto-framing of the avatar on a stage with no camera picture (R14-web,
 * MS-15, docs/DESIGN.md §6.11). Pure geometry: no React, no DOM.
 *
 * - The body's extent is measured on the avatar itself (the drawn shapes,
 *   not the bare landmarks), as horizontal slices, so the planner knows
 *   where the body is narrow (feet) and where it is wide (a squat's knees).
 * - A standing body is scaled to `stand.target` of the stage height, a
 *   lying one (push-up, plank) to `lie.target` of the stage width, inside
 *   the band between the top bar and the coach strip, away from the cards
 *   (`keepOut`): the count and the correction never cover the body.
 * - `Framer` keeps the extent of the last `windowMs` (a squat's bottom does
 *   not zoom in), follows its target smoothly on the frame clock, and with
 *   reduced motion only cuts when the body would leave the rules.
 */
import { buildAvatar } from './body';
import type { LandmarkLike } from './types';

export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Number of horizontal slices of an extent. */
export const SLICES = 16;

/**
 * Where the body is, in frame units (x: 0…aspect, y: 0…1, so both axes have
 * the same scale), as seen on the screen (`mirrored` already applied).
 * `rows[i]` is the x range of slice i of [y0, y1], or null when empty.
 */
export type Extent = Rect & { rows: ([number, number] | null)[] };

export type Posture = 'standing' | 'lying';

export const FRAMING = {
  /** Standing: body height / stage height. */
  stand: { min: 0.6, target: 0.67, max: 0.75 },
  /** Lying: body length / stage width. */
  lie: { min: 0.8, target: 0.86, max: 0.94 },
  /** A standing body never wider than this share of the stage. */
  maxWidth: 0.92,
  /** Margin kept free around the body, px (a preference). */
  pad: 6,
  /** Margin that is a rule: the outline's stroke and anti-aliasing, px. */
  edge: 3,
} as const;

/**
 * The extent of the avatar drawn from these landmarks (full-opacity parts
 * only; faint parts if nothing else is seen). Null when no body is drawn.
 */
export function bodyExtent(
  lm: readonly LandmarkLike[] | null | undefined,
  aspect: number,
  opts: { mirrored?: boolean; minVis?: number; solidOnly?: boolean } = {}
): Extent | null {
  const K = 1000;
  const { shapes } = buildAvatar(lm, {
    aspect,
    width: aspect * K,
    height: K,
    fit: 'contain',
    mirrored: opts.mirrored ?? false,
    minVis: opts.minVis,
  });
  if (!shapes.length) return null;
  const solid = shapes.filter((s) => s.alpha >= 0.99);
  const use = solid.length && opts.solidOnly !== false ? solid : shapes;
  const pts = use.flatMap((s) => s.path);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const rows: ([number, number] | null)[] = Array.from(
    { length: SLICES },
    () => null
  );
  const h = Math.max(1e-6, y1 - y0);
  // Each shape's outline, edge by edge: an edge covers the slices between
  // its two ends (shapes are convex-ish, so the outline bounds them).
  for (const s of use) {
    const path = s.path;
    for (let i = 0; i < path.length; i++) {
      const a = path[i]!;
      const b = path[(i + 1) % path.length]!;
      const ia = sliceOf(a.y, y0, h);
      const ib = sliceOf(b.y, y0, h);
      const lo = Math.min(ia, ib);
      const hi = Math.max(ia, ib);
      for (let k = lo; k <= hi; k++) {
        const r = rows[k];
        const xa = Math.min(a.x, b.x);
        const xb = Math.max(a.x, b.x);
        rows[k] = r ? [Math.min(r[0], xa), Math.max(r[1], xb)] : [xa, xb];
      }
    }
  }
  return {
    x0: x0 / K,
    y0: y0 / K,
    x1: x1 / K,
    y1: y1 / K,
    rows: rows.map((r) => (r ? [r[0] / K, r[1] / K] : null)),
  };
}

function sliceOf(y: number, y0: number, h: number): number {
  return Math.max(0, Math.min(SLICES - 1, Math.floor(((y - y0) / h) * SLICES)));
}

/** The union of extents (re-sliced on the union's own height). */
export function unionExtent(list: readonly Extent[]): Extent | null {
  if (!list.length) return null;
  if (list.length === 1) return list[0]!;
  const x0 = Math.min(...list.map((e) => e.x0));
  const x1 = Math.max(...list.map((e) => e.x1));
  const y0 = Math.min(...list.map((e) => e.y0));
  const y1 = Math.max(...list.map((e) => e.y1));
  const h = Math.max(1e-6, y1 - y0);
  const rows: ([number, number] | null)[] = Array.from(
    { length: SLICES },
    () => null
  );
  for (const e of list) {
    const eh = (e.y1 - e.y0) / SLICES;
    e.rows.forEach((r, i) => {
      if (!r) return;
      const lo = sliceOf(e.y0 + i * eh, y0, h);
      const hi = sliceOf(e.y0 + (i + 1) * eh - 1e-9, y0, h);
      for (let k = lo; k <= hi; k++) {
        const c = rows[k];
        rows[k] = c ? [Math.min(c[0], r[0]), Math.max(c[1], r[1])] : [...r];
      }
    });
  }
  return { x0, y0, x1, y1, rows };
}

/** Standing or lying, from the extent's shape. */
export function postureOf(e: Extent): Posture {
  return e.x1 - e.x0 > 1.25 * (e.y1 - e.y0) ? 'lying' : 'standing';
}

export type Stage = {
  /** Stage size, px. */
  width: number;
  height: number;
  /** Free vertical band: below the top bar, above the coach strip, px. */
  top: number;
  bottom: number;
  /** Rectangles the body must not touch (count, cards, buttons), px. */
  keepOut: readonly Rect[];
};

/** Frame units → stage px: X = ox + x·s, Y = oy + y·s. */
export type Placement = { s: number; ox: number; oy: number };

/** The body's slices on the stage under a placement. */
export function placedRows(e: Extent, p: Placement): Rect[] {
  const eh = (e.y1 - e.y0) / SLICES;
  const out: Rect[] = [];
  e.rows.forEach((r, i) => {
    if (!r) return;
    out.push({
      x0: p.ox + r[0] * p.s,
      x1: p.ox + r[1] * p.s,
      y0: p.oy + (e.y0 + i * eh) * p.s,
      y1: p.oy + (e.y0 + (i + 1) * eh) * p.s,
    });
  });
  return out;
}

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Area of the body (as slices) inside the keep-out rectangles, px². */
export function keepOutOverlap(
  e: Extent,
  p: Placement,
  keepOut: readonly Rect[],
  pad = 0
): number {
  let sum = 0;
  for (const r of placedRows(e, p)) {
    const g = {
      x0: r.x0 - pad,
      y0: r.y0 - pad,
      x1: r.x1 + pad,
      y1: r.y1 + pad,
    };
    for (const k of keepOut) sum += overlap(g, k);
  }
  return sum;
}

/** Body size on the stage as the share the rules talk about. */
export function sizeShare(
  e: Extent,
  p: Placement,
  st: Stage,
  posture: Posture
) {
  return posture === 'lying'
    ? ((e.x1 - e.x0) * p.s) / st.width
    : ((e.y1 - e.y0) * p.s) / st.height;
}

/**
 * Chooses scale and position: the target size, then the place in the free
 * band that touches no keep-out rectangle and is closest to the middle.
 * When no place is free the body shrinks (down to the rule's minimum), then
 * the place with the least overlap wins.
 */
export function planFraming(
  e: Extent,
  st: Stage,
  posture: Posture = postureOf(e)
): Placement {
  const bw0 = Math.max(1e-6, e.x1 - e.x0);
  const bh0 = Math.max(1e-6, e.y1 - e.y0);
  const band = Math.max(1, st.bottom - st.top);
  const rule = posture === 'lying' ? FRAMING.lie : FRAMING.stand;
  const sFor = (share: number) => {
    let s =
      posture === 'lying'
        ? (share * st.width) / bw0
        : (share * st.height) / bh0;
    // Never wider than the stage, never taller than the free band.
    s = Math.min(s, (FRAMING.maxWidth * st.width) / bw0);
    s = Math.min(s, (band - 2 * FRAMING.pad) / bh0);
    return s;
  };
  const best: { p: Placement | null; cost: number } = {
    p: null,
    cost: Infinity,
  };
  const shares: number[] = [];
  // Not covering the body ranks above its size: below the rule's minimum
  // only when no free place exists at any allowed size.
  for (let k = rule.target; k >= rule.min - 0.1 - 1e-9; k -= 0.01)
    shares.push(k);
  const HARD = 1000;
  for (const share of shares) {
    const s = sFor(share);
    const bw = bw0 * s;
    const bh = bh0 * s;
    const xLo = bw >= st.width ? st.width / 2 : bw / 2 + FRAMING.pad;
    const xHi = bw >= st.width ? st.width / 2 : st.width - bw / 2 - FRAMING.pad;
    const yLo = st.top + FRAMING.pad + bh;
    const yHi = Math.max(yLo, st.bottom - FRAMING.pad);
    const at = (cx: number, bottomY: number) => {
      cx = Math.max(xLo, Math.min(xHi, cx));
      bottomY = Math.max(yLo, Math.min(yHi, bottomY));
      const p: Placement = {
        s,
        ox: cx - (e.x0 + bw0 / 2) * s,
        oy: bottomY - e.y1 * s,
      };
      // Touching a card is the hard rule; the margin around it, the middle,
      // the body low in its band (feet near the strip) and the largest size
      // are preferences.
      const cost =
        keepOutOverlap(e, p, st.keepOut, FRAMING.edge) * HARD +
        keepOutOverlap(e, p, st.keepOut, FRAMING.pad) * 0.01 +
        Math.abs(cx - st.width / 2) / st.width +
        (0.5 * Math.abs(yHi - bottomY)) / st.height +
        (rule.target - share) * 2 +
        (share < rule.min - 1e-9 ? 100 : 0);
      if (cost < best.cost) {
        best.p = p;
        best.cost = cost;
      }
      return cost;
    };
    // Coarse grid, then a finer look around the best cell.
    const N = 16;
    let bx = xLo;
    let by = yHi;
    let bc = Infinity;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const cx = xLo + ((xHi - xLo) * i) / N;
        const y = yLo + ((yHi - yLo) * j) / N;
        const c = at(cx, y);
        if (c < bc) [bc, bx, by] = [c, cx, y];
      }
    }
    const dx = (xHi - xLo) / N;
    const dy = (yHi - yLo) / N;
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) at(bx + (dx * i) / 8, by + (dy * j) / 8);
    if (best.cost < HARD * 0.5) break; // a free place at this size
  }
  return best.p!;
}

/** Placement → the zoom box of `frameTransform` (fit `contain`). */
export function placementBox(
  p: Placement,
  aspect: number,
  st: { width: number; height: number },
  mirrored = false
): Rect {
  // Display box (mirrored space when mirrored).
  const x0 = -p.ox / p.s / aspect;
  const y0 = -p.oy / p.s;
  const x1 = x0 + st.width / p.s / aspect;
  const y1 = y0 + st.height / p.s;
  return mirrored ? { x0: 1 - x1, y0, x1: 1 - x0, y1 } : { x0, y0, x1, y1 };
}

/**
 * Puts a pose on a floor line (setup guide, exercise cards): its lowest
 * point at `floorY`, centred on `cx`, scaled to `height` px (standing) or
 * `length` px (lying).
 */
export function placeOnFloor(
  e: Extent,
  o: { floorY: number; cx: number; height?: number; length?: number }
): Placement {
  const bw = Math.max(1e-6, e.x1 - e.x0);
  const bh = Math.max(1e-6, e.y1 - e.y0);
  const s = o.length !== undefined ? o.length / bw : (o.height ?? 100) / bh;
  return { s, ox: o.cx - (e.x0 + bw / 2) * s, oy: o.floorY - e.y1 * s };
}

export type FramerOptions = {
  /** History kept for the extent, ms of frame time. */
  windowMs?: number;
  /** Time constant of the camera move, ms. */
  tauMs?: number;
  /** Reduced motion: no glide, a cut only when the rules break. */
  reduced?: boolean;
  /** Relative change of the target that starts a move. */
  retarget?: number;
  /** Fixed posture (the exercise's), else from the extent. */
  posture?: Posture;
};

const stageKey = (st: Stage) =>
  [
    st.width,
    st.height,
    st.top,
    st.bottom,
    ...st.keepOut.flatMap((r) => [r.x0, r.y0, r.x1, r.y1]),
  ]
    .map((n) => Math.round(n / 8))
    .join(',');

/**
 * Follows the body. `update` takes this frame's extent (or null) and the
 * frame time; returns the placement to draw with (null before any body).
 */
export class Framer {
  private hist: { t: number; e: Extent }[] = [];
  private cur: Placement | null = null;
  private goal: Placement | null = null;
  private lastT: number | null = null;
  private key = '';
  private seed: Extent | null = null;
  private plan: { e: Extent; key: string; p: Placement } | null = null;
  readonly opts: Required<Omit<FramerOptions, 'posture'>> & {
    posture?: Posture;
  };

  constructor(o: FramerOptions = {}) {
    this.opts = {
      windowMs: o.windowMs ?? 2500,
      tauMs: o.tauMs ?? 450,
      reduced: o.reduced ?? false,
      retarget: o.retarget ?? 0.05,
      ...(o.posture ? { posture: o.posture } : {}),
    };
  }

  /** A typical extent known in advance (a whole preview clip). */
  setSeed(e: Extent | null): void {
    this.seed = e;
  }

  reset(): void {
    this.hist = [];
    this.cur = null;
    this.goal = null;
    this.lastT = null;
  }

  /** The union the framing works on (history, plus the seed early on). */
  extent(): Extent | null {
    const list = this.hist.map((h) => h.e);
    const span = this.hist.length
      ? this.hist[this.hist.length - 1]!.t - this.hist[0]!.t
      : 0;
    if (this.seed && span < this.opts.windowMs * 0.6) list.push(this.seed);
    return unionExtent(list);
  }

  posture(e: Extent): Posture {
    return this.opts.posture ?? postureOf(e);
  }

  update(e: Extent | null, t: number, st: Stage): Placement | null {
    const jump = this.lastT === null || t < this.lastT || t - this.lastT > 1000;
    if (jump) this.hist = [];
    if (e) this.hist.push({ t, e });
    while (this.hist.length && this.hist[0]!.t < t - this.opts.windowMs)
      this.hist.shift();
    const dt = this.lastT === null ? 0 : t - this.lastT;
    this.lastT = t;
    const u = this.extent();
    if (!u) return this.cur;
    const posture = this.posture(u);
    const key = stageKey(st);
    const target = this.target(u, st, posture, key);
    if (!this.cur || jump || (key !== this.key && this.opts.reduced)) {
      this.key = key;
      this.cur = target;
      this.goal = target;
      return this.cur;
    }
    if (key !== this.key) {
      // The layout changed (a card, a rotation): glide to the new place.
      this.key = key;
      this.goal = target;
    }
    if (this.opts.reduced) {
      // Cut only when the body is out of the rules under the current place.
      if (!this.fits(u, this.cur, st, posture, target)) {
        this.cur = target;
        this.goal = target;
      }
      return this.cur;
    }
    const g = this.goal!;
    const moved =
      Math.abs(target.s / g.s - 1) > this.opts.retarget ||
      Math.abs(target.ox - g.ox) > this.opts.retarget * st.width ||
      Math.abs(target.oy - g.oy) > this.opts.retarget * st.height;
    if (moved || !this.fits(u, g, st, posture, target)) this.goal = target;
    const k = 1 - Math.exp(-Math.max(0, dt) / this.opts.tauMs);
    const c = this.cur;
    const G = this.goal!;
    const next = {
      s: c.s + (G.s - c.s) * k,
      ox: c.ox + (G.ox - c.ox) * k,
      oy: c.oy + (G.oy - c.oy) * k,
    };
    // A glide never pushes the body under a card: if this step would and
    // the goal does not, go straight to the goal.
    this.cur =
      keepOutOverlap(u, next, st.keepOut, FRAMING.edge) >
      keepOutOverlap(u, G, st.keepOut, FRAMING.edge)
        ? G
        : next;
    return this.cur;
  }

  /**
   * Planning is the costly part: reuse the last plan while the extent moves
   * less than 1 % of its size (most frames once the window is full).
   */
  private target(e: Extent, st: Stage, posture: Posture, key: string) {
    const c = this.plan;
    if (c && c.key === key) {
      const size = Math.max(e.x1 - e.x0, e.y1 - e.y0);
      const d = Math.max(
        Math.abs(e.x0 - c.e.x0),
        Math.abs(e.x1 - c.e.x1),
        Math.abs(e.y0 - c.e.y0),
        Math.abs(e.y1 - c.e.y1)
      );
      if (d < 0.01 * size) return c.p;
    }
    const p = planFraming(e, st, posture);
    this.plan = { e, key, p };
    return p;
  }

  /**
   * The body under placement p keeps the size and keep-out rules (or, when
   * even the best placement `ref` cannot, stays near what `ref` achieves).
   */
  fits(
    e: Extent,
    p: Placement,
    st: Stage,
    posture: Posture,
    ref?: Placement
  ): boolean {
    const rule = posture === 'lying' ? FRAMING.lie : FRAMING.stand;
    const share = sizeShare(e, p, st, posture);
    const want = ref ? sizeShare(e, ref, st, posture) : rule.target;
    const lo = Math.min(rule.min, want * 0.95);
    const hi = Math.max(rule.max, want * 1.05);
    if (share < lo - 0.01 || share > hi + 0.01) return false;
    const top = e.y0 * p.s + p.oy;
    const bottom = e.y1 * p.s + p.oy;
    const left = e.x0 * p.s + p.ox;
    const right = e.x1 * p.s + p.ox;
    if (top < st.top - 1 || bottom > st.bottom + 1) return false;
    if (left < -1 || right > st.width + 1) return false;
    const refOv = ref ? keepOutOverlap(e, ref, st.keepOut, FRAMING.edge) : 0;
    return keepOutOverlap(e, p, st.keepOut, FRAMING.edge) <= refOv;
  }
}
