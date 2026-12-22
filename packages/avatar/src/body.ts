/**
 * Landmarks → a depth-sorted list of flat body shapes (ADR-0014,
 * docs/DESIGN.md §6.3). Pure geometry: no React, no canvas.
 *
 * Thickness comes from the torso length measured on the landmarks themselves
 * (mid-shoulder to mid-hip), not from the shoulder width, so a person turned
 * side-on keeps believable proportions. No face: the head is a plain ellipse.
 */
import { PATCHES, patchPath, visibleSpan, type Host } from './muscles';
import type {
  AvatarOptions,
  CapsuleShape,
  DrawList,
  FootShape,
  HeadShape,
  LandmarkLike,
  MuscleShape,
  P,
  Palette,
  PartKey,
  PartName,
  Shape,
  Tone,
  TorsoShape,
} from './types';

/** MediaPipe Pose indices used by the avatar. */
export const IDX = {
  nose: 0,
  shoulder: { left: 11, right: 12 },
  elbow: { left: 13, right: 14 },
  wrist: { left: 15, right: 16 },
  pinky: { left: 17, right: 18 },
  index: { left: 19, right: 20 },
  hip: { left: 23, right: 24 },
  knee: { left: 25, right: 26 },
  ankle: { left: 27, right: 28 },
  heel: { left: 29, right: 30 },
  foot: { left: 31, right: 32 },
} as const;

/** Radii as a share of the torso length (adult proportions, rounded). */
export const RADII: Readonly<
  Record<Exclude<PartName, 'torso' | 'head'>, [number, number]>
> = {
  neck: [0.075, 0.075],
  upperArm: [0.085, 0.07],
  forearm: [0.07, 0.055],
  hand: [0.055, 0.045],
  thigh: [0.13, 0.095],
  shin: [0.095, 0.065],
  foot: [0.05, 0.04],
};
/** Minimum half-widths of the torso (side-on view), share of torso length. */
export const TORSO_MIN_HALF = { shoulder: 0.21, hip: 0.19 };
export const HEAD = { rx: 0.17, ry: 0.21, above: 0.42 };

export const DEFAULT_PALETTE: Palette = {
  near: '#E2E8F0',
  far: '#94A3B8',
  torso: '#CBD5E1',
  head: '#CBD5E1',
  stroke: '#0B1220',
  attention: '#F59E0B',
  danger: '#F87171',
  muscle: ['#B88BF6', '#9255E7', '#6322BF', '#37106E'],
};
/** Under this shade a muscle is not drawn. */
const MIN_SHADE = 0.05;
/** Grade C: how far the fill goes towards level 1. */
const DASHED_FILL = 0.35;

const hexCache = new Map<string, readonly number[]>();
function rgbOf(hex: string): readonly number[] {
  let c = hexCache.get(hex);
  if (!c) {
    c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    hexCache.set(hex, c);
  }
  return c;
}
function mixHex(a: string, b: string, k: number): string {
  const y = rgbOf(b);
  const mixed = rgbOf(a).map((x, i) => Math.round(x + (y[i]! - x) * k));
  return `#${mixed
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/** Colour of a muscle at `shade` 0..4 on a part coloured `base`. */
export function muscleFill(
  shade: number,
  base: string,
  ramp: Palette['muscle'] = DEFAULT_PALETTE.muscle
): string {
  const x = Math.max(0, Math.min(4, shade));
  const i = Math.min(3, Math.floor(x));
  return mixHex(i === 0 ? base : ramp[i - 1]!, ramp[i]!, x - i);
}

/** Opacity of a part seen below the exercise's visibility threshold. */
export const FAINT_ALPHA = 0.35;
export const DEFAULT_HIDE_VIS = 0.15;
const DEFAULT_MIN_VIS = 0.5;

/** Depths when the landmarks carry no z (larger = farther). */
const FALLBACK_DEPTH = {
  side: { far: 0.3, torso: 0, head: -0.05, near: -0.3 },
  front: { torso: 0.2, legs: 0.05, arms: 0, head: -0.1 },
};
/** Mean visibility difference that marks a side-on view. */
const SIDE_VIS_GAP = 0.1;
/**
 * Shoulders and hips narrower than this share of the torso length are seen
 * from the side. Without it a body turned halfway swapped its near and far
 * legs 25 times in one 21 s preview set (R21).
 */
const SIDE_WIDTH = 0.35;
/**
 * Seen from the side, the drawn far leg is at most a little shorter than the
 * near one: feet 0.4 m apart in depth at 2.5 m give 2.5 / 2.9 = 0.86. Much
 * shorter means the covered leg was not found; it fades to "uncertain"
 * between these two ratios. The points stay as tracked (R21, SQ-1).
 */
const FAR_LEG = { sure: 0.86, unsure: 0.78 };
/** Draw order among equal depths (a stable tie-break). */
const ORDER: readonly PartName[] = [
  'torso',
  'thigh',
  'shin',
  'foot',
  'neck',
  'head',
  'upperArm',
  'forearm',
  'hand',
];

type Pt = { p: P; v: number; z: number | null };

const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n);
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const len = (a: P) => Math.hypot(a.x, a.y);
const mix = (a: P, b: P, k: number): P => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
});
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;

/** Pixel transform of normalised frame coordinates. */
export function frameTransform(
  opts: AvatarOptions
): (x: number, y: number) => P {
  const { aspect, width, height } = opts;
  const mirrored = opts.mirrored ?? false;
  const b = opts.box ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  const box = mirrored ? { ...b, x0: 1 - b.x1, x1: 1 - b.x0 } : b;
  const bw = Math.max(1e-6, (box.x1 - box.x0) * aspect);
  const bh = Math.max(1e-6, box.y1 - box.y0);
  const scale =
    (opts.fit ?? 'contain') === 'cover'
      ? Math.max(width / bw, height / bh)
      : Math.min(width / bw, height / bh);
  const ox = (width - bw * scale) / 2 - box.x0 * aspect * scale;
  const oy = (height - bh * scale) / 2 - box.y0 * scale;
  return (x, y) => ({
    x: ox + (mirrored ? 1 - x : x) * aspect * scale,
    y: oy + y * scale,
  });
}

/** Outline of two circles joined by their outer tangents. */
export function capsulePath(
  a: P,
  b: P,
  ra: number,
  rb: number,
  steps = 8
): P[] {
  const d = len(sub(b, a));
  const out: P[] = [];
  if (d < 1e-6) {
    const r = Math.max(ra, rb);
    for (let i = 0; i < steps * 2; i++) {
      const t = (i / (steps * 2)) * Math.PI * 2;
      out.push({ x: a.x + r * Math.cos(t), y: a.y + r * Math.sin(t) });
    }
    return out;
  }
  const th = Math.atan2(b.y - a.y, b.x - a.x);
  const s = Math.max(-1, Math.min(1, (ra - rb) / d));
  // Angle between the axis and each tangent point's normal.
  const al = Math.acos(s);
  for (let i = 0; i <= steps; i++) {
    const t = th - al + (2 * al * i) / steps;
    out.push({ x: b.x + rb * Math.cos(t), y: b.y + rb * Math.sin(t) });
  }
  for (let i = 0; i <= steps; i++) {
    const t = th + al + ((2 * Math.PI - 2 * al) * i) / steps;
    out.push({ x: a.x + ra * Math.cos(t), y: a.y + ra * Math.sin(t) });
  }
  return out;
}

/** A polygon with each corner replaced by a short curve of radius r. */
export function roundedPath(corners: readonly P[], r: number): P[] {
  const out: P[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const p = corners[i]!;
    const prev = corners[(i + n - 1) % n]!;
    const next = corners[(i + 1) % n]!;
    const dp = len(sub(prev, p));
    const dn = len(sub(next, p));
    const k1 = dp < 1e-9 ? 0 : Math.min(r, dp / 2) / dp;
    const k2 = dn < 1e-9 ? 0 : Math.min(r, dn / 2) / dn;
    const q1 = mix(p, prev, k1);
    const q2 = mix(p, next, k2);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      // Quadratic Bézier q1 → (p) → q2.
      const a = mix(q1, p, t);
      const b = mix(p, q2, t);
      out.push(mix(a, b, t));
    }
  }
  return out;
}

export function ellipsePath(
  c: P,
  rx: number,
  ry: number,
  angle: number,
  steps = 24
): P[] {
  const out: P[] = [];
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    out.push({ x: c.x + x * ca - y * sa, y: c.y + x * sa + y * ca });
  }
  return out;
}

/** Convex outline around circles (a foot: ankle, heel, toe). */
export function hullPath(
  circles: readonly { c: P; r: number }[],
  steps = 14
): P[] {
  const pts = circles
    .flatMap(({ c, r }) =>
      Array.from({ length: steps }, (_, i) => {
        const t = (i / steps) * Math.PI * 2;
        return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
      })
    )
    .sort((p, q) => p.x - q.x || p.y - q.y);
  const half = (list: readonly P[]) => {
    const out: P[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const a = out[out.length - 2]!;
        const b = out[out.length - 1]!;
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

const SIDES: readonly ('left' | 'right')[] = ['left', 'right'];

/**
 * Builds the avatar for one frame. Returns no shapes when the trunk cannot
 * be placed (shoulders and hips unseen): nothing is guessed.
 */
export function buildAvatar(
  landmarks: readonly LandmarkLike[] | null | undefined,
  opts: AvatarOptions
): DrawList {
  if (!landmarks || landmarks.length < 33) return { shapes: [], unit: 0 };
  const pal: Palette = { ...DEFAULT_PALETTE, ...opts.palette };
  const minVis = opts.minVis ?? DEFAULT_MIN_VIS;
  const hideVis = opts.hideVis ?? DEFAULT_HIDE_VIS;
  const toPx = frameTransform(opts);

  const pt = (i: number): Pt => {
    const l = landmarks[i];
    if (!l || !finite(l.x) || !finite(l.y)) {
      return { p: { x: 0, y: 0 }, v: 0, z: null };
    }
    return {
      p: toPx(l.x, l.y),
      v: finite(l.v) ? Math.max(0, Math.min(1, l.v)) : 0,
      z: finite(l.z) ? l.z : null,
    };
  };
  const seen = (q: Pt) => q.v >= hideVis;
  /** Mean of the seen points of a pair (one side may be hidden). */
  const pair = (a: Pt, b: Pt): Pt | null => {
    if (seen(a) && seen(b)) {
      return {
        p: mix(a.p, b.p, 0.5),
        v: Math.min(a.v, b.v),
        z: a.z !== null && b.z !== null ? (a.z + b.z) / 2 : null,
      };
    }
    if (seen(a)) return a;
    if (seen(b)) return b;
    return null;
  };

  const sh = { left: pt(IDX.shoulder.left), right: pt(IDX.shoulder.right) };
  const hp = { left: pt(IDX.hip.left), right: pt(IDX.hip.right) };
  const midS = pair(sh.left, sh.right);
  const midH = pair(hp.left, hp.right);
  if (!midS || !midH) return { shapes: [], unit: 0 };
  const axis = sub(midS.p, midH.p);
  const T = len(axis);
  if (!(T > 1e-6)) return { shapes: [], unit: 0 };
  const u = mul(axis, 1 / T);
  const n: P = { x: -u.y, y: u.x };

  // Depth model: the landmarks' own z when present, else visibility.
  const body = [];
  for (let i = 11; i < 33; i++) body.push(landmarks[i]);
  const withZ = body.filter((l) => l && finite(l.z)).length;
  const useZ = withZ >= body.length * 0.8;
  const sideVis = (s: 'left' | 'right') => {
    const ids = [
      IDX.shoulder[s],
      IDX.elbow[s],
      IDX.wrist[s],
      IDX.hip[s],
      IDX.knee[s],
      IDX.ankle[s],
    ];
    return ids.reduce((a, i) => a + pt(i).v, 0) / ids.length;
  };
  const vL = sideVis('left');
  const vR = sideVis('right');
  const across =
    (Math.abs(dot(sub(sh.left.p, sh.right.p), n)) +
      Math.abs(dot(sub(hp.left.p, hp.right.p), n))) /
    (2 * T);
  const sideOn = Math.abs(vL - vR) > SIDE_VIS_GAP && across < SIDE_WIDTH;
  const nearSide: 'left' | 'right' = useZ
    ? meanZ(landmarks, 'left') <= meanZ(landmarks, 'right')
      ? 'left'
      : 'right'
    : vL >= vR
      ? 'left'
      : 'right';

  const legLength = (s: 'left' | 'right'): number | null => {
    const [h, k, a] = [IDX.hip[s], IDX.knee[s], IDX.ankle[s]].map(pt);
    if (!seen(h!) || !seen(k!) || !seen(a!)) return null;
    return len(sub(h!.p, k!.p)) + len(sub(k!.p, a!.p));
  };
  /** How far the drawing of a leg can be believed, 0..1. */
  const legTrust = (s: 'left' | 'right'): number => {
    if (!sideOn || s === nearSide) return 1;
    const far = legLength(s);
    const near = legLength(nearSide);
    if (far === null || near === null || near < 1e-6) return 1;
    const k = (far / near - FAR_LEG.unsure) / (FAR_LEG.sure - FAR_LEG.unsure);
    return Math.max(0, Math.min(1, k));
  };

  const toneOf = (key: PartKey): Tone => opts.highlight?.[key] ?? 'body';
  const alphaOf = (v: number) => (v >= minVis ? 1 : FAINT_ALPHA);
  const fillOf = (tone: Tone, base: string) =>
    tone === 'attention'
      ? pal.attention
      : tone === 'danger'
        ? pal.danger
        : base;

  const shapes: Shape[] = [];

  const limb = (
    part: Exclude<PartName, 'torso' | 'head'>,
    side: 'left' | 'right' | 'center',
    a: Pt,
    b: Pt,
    fallbackDepth: number,
    trust = 1
  ) => {
    if (!seen(a) || !seen(b)) return;
    const [ka, kb] = RADII[part];
    const key = `${side}:${part}` as PartKey;
    const tone = toneOf(key);
    const depth =
      useZ && a.z !== null && b.z !== null ? (a.z + b.z) / 2 : fallbackDepth;
    const isNear = side === 'center' || side === nearSide || !sideOn;
    const base = {
      part,
      side,
      key,
      a: a.p,
      b: b.p,
      depth,
      tone,
      alpha: Math.min(
        alphaOf(Math.min(a.v, b.v)),
        FAINT_ALPHA + (1 - FAINT_ALPHA) * trust
      ),
      fill: fillOf(tone, isNear ? pal.near : pal.far),
      stroke: pal.stroke,
    };
    const ankle = part === 'foot' && side !== 'center' && pt(IDX.ankle[side]);
    if (ankle && seen(ankle)) {
      const foot: FootShape = {
        ...base,
        kind: 'foot',
        ankle: ankle.p,
        path: hullPath([
          { c: ankle.p, r: RADII.shin[1] * T },
          { c: a.p, r: ka * T },
          { c: b.p, r: kb * T },
        ]),
      };
      shapes.push(foot);
      return;
    }
    const shape: CapsuleShape = {
      ...base,
      kind: 'capsule',
      ra: ka * T,
      rb: kb * T,
      path: capsulePath(a.p, b.p, ka * T, kb * T),
    };
    shapes.push(shape);
  };

  const limbDepth = (s: 'left' | 'right', arm: boolean) => {
    if (sideOn) {
      return s === nearSide
        ? FALLBACK_DEPTH.side.near
        : FALLBACK_DEPTH.side.far;
    }
    return arm ? FALLBACK_DEPTH.front.arms : FALLBACK_DEPTH.front.legs;
  };

  // Trunk.
  const halfS = Math.max(
    Math.abs(dot(sub(sh.left.p, sh.right.p), n)) / 2,
    TORSO_MIN_HALF.shoulder * T
  );
  const halfH = Math.max(
    Math.abs(dot(sub(hp.left.p, hp.right.p), n)) / 2,
    TORSO_MIN_HALF.hip * T
  );
  const top = add(midS.p, mul(u, 0.04 * T));
  const corners = [
    add(top, mul(n, halfS)),
    add(top, mul(n, -halfS)),
    add(midH.p, mul(n, -halfH)),
    add(midH.p, mul(n, halfH)),
  ];
  const torsoTone = toneOf('center:torso');
  const torsoDepth =
    useZ && midS.z !== null && midH.z !== null
      ? (midS.z + midH.z) / 2
      : sideOn
        ? FALLBACK_DEPTH.side.torso
        : FALLBACK_DEPTH.front.torso;
  const torso: TorsoShape = {
    kind: 'torso',
    part: 'torso',
    side: 'center',
    key: 'center:torso',
    corners,
    depth: torsoDepth,
    tone: torsoTone,
    alpha: alphaOf(Math.min(midS.v, midH.v)),
    fill: fillOf(torsoTone, pal.torso),
    stroke: pal.stroke,
    path: roundedPath(corners, 0.12 * T),
  };
  shapes.push(torso);

  // Head: a plain ellipse above the shoulders, leaning toward the nose.
  const nose = pt(IDX.nose);
  const above = add(midS.p, mul(u, HEAD.above * T));
  const headC = seen(nose) ? mix(above, nose.p, 0.45) : above;
  const neckDir = sub(headC, midS.p);
  const nd = len(neckDir) > 1e-6 ? mul(neckDir, 1 / len(neckDir)) : u;
  const headAngle = Math.atan2(nd.y, nd.x) + Math.PI / 2;
  const headZ =
    useZ && nose.z !== null
      ? nose.z
      : sideOn
        ? FALLBACK_DEPTH.side.head
        : FALLBACK_DEPTH.front.head;
  const neckBase: Pt = {
    p: add(midS.p, mul(u, 0.02 * T)),
    v: midS.v,
    z: midS.z,
  };
  const headPt: Pt = { p: headC, v: midS.v, z: headZ };
  // The neck sits between trunk and head in depth. It ends inside the head,
  // so it always goes under it: seen from behind the head is the farther one.
  const neckDepth =
    headZ > torsoDepth ? headZ + 1e-6 : (torsoDepth + headZ) / 2;
  limb('neck', 'center', { ...neckBase, z: null }, headPt, neckDepth);
  const headTone = toneOf('center:head');
  const rx = HEAD.rx * T;
  const ry = HEAD.ry * T;
  const head: HeadShape = {
    kind: 'head',
    part: 'head',
    side: 'center',
    key: 'center:head',
    c: headC,
    rx,
    ry,
    angle: headAngle,
    depth: headZ,
    tone: headTone,
    alpha: alphaOf(midS.v),
    fill: fillOf(headTone, pal.head),
    stroke: pal.stroke,
    path: ellipsePath(headC, rx, ry, headAngle),
  };
  shapes.push(head);

  for (const s of SIDES) {
    const S = pt(IDX.shoulder[s]);
    const E = pt(IDX.elbow[s]);
    const W = pt(IDX.wrist[s]);
    const I = pt(IDX.index[s]);
    const K = pt(IDX.pinky[s]);
    const H = pt(IDX.hip[s]);
    const N = pt(IDX.knee[s]);
    const A = pt(IDX.ankle[s]);
    const He = pt(IDX.heel[s]);
    const F = pt(IDX.foot[s]);
    limb('upperArm', s, S, E, limbDepth(s, true));
    limb('forearm', s, E, W, limbDepth(s, true));
    const hand = pair(I, K);
    if (hand) {
      // Hand points are noisy: keep the hand short.
      const dir = sub(hand.p, W.p);
      const maxLen = 0.28 * T;
      const l = len(dir);
      const tip = l > maxLen ? add(W.p, mul(dir, maxLen / l)) : hand.p;
      limb('hand', s, W, { ...hand, p: tip }, limbDepth(s, true));
    }
    const trust = legTrust(s);
    limb('thigh', s, H, N, limbDepth(s, false), trust);
    limb('shin', s, N, A, limbDepth(s, false), trust);
    limb('foot', s, seen(He) ? He : A, F, limbDepth(s, false), trust);
  }

  /**
   * The body's turn about its long axis, 0 facing the camera, π facing away,
   * positive turned towards the person's left. Across the image from the
   * shoulder and hip lines; in depth from z when there is one, else from
   * where the nose and the toes point.
   */
  const bodyYaw = (): number => {
    const m = opts.mirrored ? -1 : 1;
    const across =
      (m *
        (dot(sub(sh.left.p, sh.right.p), n) +
          dot(sub(hp.left.p, hp.right.p), n))) /
      T;
    const zs = [sh.left, sh.right, hp.left, hp.right].map((q) => q.z);
    if (useZ && zs.every((z) => z !== null)) {
      // z has the scale of x: 1 is the width of the frame.
      const w = Math.abs(toPx(1, 0).x - toPx(0, 0).x);
      const deep = ((zs[0]! - zs[1]! + zs[2]! - zs[3]!) * w) / T;
      if (Math.hypot(across, deep) > 0.05) return Math.atan2(deep, across);
    }
    const tip = pt(IDX.nose);
    let ahead = seen(tip) ? dot(sub(tip.p, midS.p), n) / T : 0;
    for (const s of SIDES) {
      const heel = pt(IDX.heel[s]);
      const toe = pt(IDX.foot[s]);
      if (!seen(heel) || !seen(toe)) continue;
      ahead += dot(sub(toe.p, heel.p), n) / T;
    }
    const deep = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(across)) ** 2));
    return Math.atan2(m * ahead >= 0 ? deep : -deep, across);
  };

  const rank = (p: PartName) => ORDER.indexOf(p);
  shapes.sort((x, y) => y.depth - x.depth || rank(x.part) - rank(y.part));
  if (!opts.muscles) return { shapes, unit: T };
  const withMuscles = addMuscles(shapes, opts.muscles, pal, {
    yaw: bodyYaw(),
    mirrored: opts.mirrored ?? false,
    torso: { a: top, b: midH.p, ra: halfS, rb: halfH },
  });
  return { shapes: withMuscles, unit: T };
}

/** Inserts each visible patch right after the part it lies on. */
function addMuscles(
  shapes: readonly Shape[],
  muscles: NonNullable<AvatarOptions['muscles']>,
  pal: Palette,
  at: { yaw: number; mirrored: boolean; torso: Host }
): Shape[] {
  const byKey = new Map(shapes.map((s) => [s.key, s]));
  const after = new Map<PartKey, MuscleShape[]>();
  for (const patch of PATCHES) {
    const paint = muscles[patch.group];
    if (!paint || paint.shade < MIN_SHADE) continue;
    for (const side of SIDES) {
      const host = byKey.get(
        patch.part === 'torso' || patch.part === 'neck'
          ? `center:${patch.part}`
          : `${side}:${patch.part}`
      );
      const top = patch.over ? byKey.get(`${side}:${patch.over}`) : undefined;
      // Fault colours win on every part the patch would touch.
      if (!host || host.tone !== 'body' || (top && top.tone !== 'body'))
        continue;
      const seenAt = visibleSpan(patch.phi, at.yaw, side === 'left' ? 1 : -1);
      if (!seenAt) continue;
      const wide = 1 + (patch.spread ?? 0) * Math.abs(Math.cos(at.yaw));
      const span: [number, number] = [seenAt[0] * wide, seenAt[1] * wide];
      const body = host.kind === 'capsule' ? host : at.torso;
      const dashed = paint.dashed ?? false;
      // The far side of the trunk goes under the trunk's near limbs.
      const under = top && top.depth <= host.depth ? top : host;
      const shape: MuscleShape = {
        kind: 'muscle',
        part: patch.part,
        side: host.side,
        key: host.key,
        depth: under.depth,
        tone: 'body',
        alpha: host.alpha,
        group: patch.group,
        shade: paint.shade,
        dashed,
        fill: dashed
          ? mixHex(
              host.fill,
              pal.muscle[0],
              DASHED_FILL * Math.min(1, paint.shade)
            )
          : muscleFill(paint.shade, host.fill, pal.muscle),
        stroke: dashed ? pal.muscle[2] : pal.stroke,
        path: patchPath(body, patch.t, span, at.mirrored),
      };
      const list = after.get(under.key) ?? [];
      list.push(shape);
      after.set(under.key, list);
    }
  }
  const out = shapes.flatMap((s) => [s, ...(after.get(s.key) ?? [])]);
  return shapes.some((s) => s.tone !== 'body') ? clearFaults(out) : out;
}

function contains(poly: readonly P[], p: P): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      hit = !hit;
  }
  return hit;
}

/**
 * Drops a patch whose edge would lie on a neighbouring part in a fault
 * colour (the buttocks reach from the trunk onto the thigh, say).
 */
function clearFaults(shapes: readonly Shape[]): Shape[] {
  return shapes.filter((s, i) => {
    if (s.kind !== 'muscle') return true;
    return !s.path.some((p) => {
      for (let j = i - 1; j >= 0; j--) {
        const q = shapes[j]!;
        if (q.kind !== 'muscle' && contains(q.path, p))
          return q.tone !== 'body';
      }
      return false;
    });
  });
}

function meanZ(lm: readonly LandmarkLike[], s: 'left' | 'right'): number {
  const ids = [IDX.shoulder[s], IDX.hip[s], IDX.knee[s], IDX.ankle[s]];
  const zs = ids.map((i) => lm[i]?.z).filter(finite);
  return zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : 0;
}
