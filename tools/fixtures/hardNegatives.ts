/**
 * Harder negatives (R18, ADR-0027), built only from the dev negative clips:
 *
 * - `perturbed`: the clip as filmed under another tempo, size, framing or
 *   mirrored;
 * - `spliced`: the clip's own bends and sits, cut out and joined, so that a
 *   person who bends or sits once does it again and again. Isolated stray
 *   movements never open a set (ADR-0010); repeated ones can.
 *
 * Which parts are bends or sits comes from one geometric rule on the
 * landmarks (`excursions`), never from a clip's name.
 */
import type { PoseFrame } from '@gfe/core';
import { predictWithEngine, type Clip } from './evalLib';
import { DEFS, negatives, perturb, type Perturb } from './r16Study';

/** Tempo, size, framing and mirror of the R18 brief. */
export const HARD_PERTURBATIONS: readonly Perturb[] = [
  { name: 'gốc' },
  { name: 'nhanh ×0,7', tempo: 0.7 },
  { name: 'nhanh ×0,85', tempo: 0.85 },
  { name: 'chậm ×1,25', tempo: 1.25 },
  { name: 'xa ×0,7', scale: 0.7 },
  { name: 'gần ×1,2', scale: 1.2 },
  { name: 'lệch trái 0,15', dx: -0.15 },
  { name: 'lệch phải 0,15', dx: 0.15 },
  { name: 'soi gương', mirror: true },
];

/** Repeats of one cut part; as many reps as a short set. */
export const SPLICE_REPEATS = 5;
/** Joints glide from the end of one part to the start of the next (ms). */
export const JOIN_MS = 300;
/** Standing frames kept before the first part (ms). */
export const LEAD_MS = 1500;
/** Kept around a cut part (ms). */
const PAD_MS = 200;
/** Longest and shortest part (ms): one bend or sit, not a whole rest. */
const PART_MIN_MS = 400;
const PART_MAX_MS = 8000;

export type Part = { from: number; to: number; source: 'signal' | 'shoulder' };

/** Mid-shoulder height over the lowest ankle, in torso lengths, per frame. */
function shoulderHeights(
  frames: readonly PoseFrame[]
): Array<{ t: number; h: number }> {
  const raw: Array<{ t: number; y: number; torso: number }> = [];
  for (const f of frames) {
    const p = (i: number) => f.lm[i]!;
    const seen = [11, 12, 23, 24].every((i) => p(i) && p(i).v > 0.3);
    if (!seen) continue;
    const a = f.width > 0 && f.height > 0 ? f.width / f.height : 1;
    const sx = ((p(11).x + p(12).x) / 2) * a;
    const sy = (p(11).y + p(12).y) / 2;
    const hx = ((p(23).x + p(24).x) / 2) * a;
    const hy = (p(23).y + p(24).y) / 2;
    raw.push({ t: f.t, y: sy, torso: Math.hypot(sx - hx, sy - hy) });
  }
  if (!raw.length) return [];
  const torso = raw.map((r) => r.torso).sort((x, y) => x - y)[
    Math.floor(0.9 * (raw.length - 1))
  ]!;
  return raw.map((r) => ({ t: r.t, h: -r.y / torso }));
}

/** Shoulders that go down by this many torso lengths and come back up. */
const SHOULDER_DROP = 0.3;

/** Down-and-up excursions of the shoulders (hysteresis, both halves). */
function shoulderExcursions(frames: readonly PoseFrame[]): Part[] {
  const hs = shoulderHeights(frames);
  const out: Part[] = [];
  let top = hs[0];
  let low: { t: number; h: number } | null = null;
  for (const s of hs) {
    if (!top) break;
    if (low === null) {
      if (s.h >= top.h - 0.05) top = s.h > top.h ? s : { t: s.t, h: top.h };
      if (top.h - s.h >= SHOULDER_DROP) low = s;
    } else {
      if (s.h < low.h) low = s;
      if (s.h - low.h >= 0.65 * (top.h - low.h)) {
        out.push({ from: top.t, to: s.t, source: 'shoulder' });
        top = s;
        low = null;
      }
    }
  }
  return out;
}

/**
 * The bends, sits and steps of a clip: every cycle of the squat signal the
 * counter completes with the start-pose checks off (`signal`), and every
 * time the shoulders go down ≥ 0.3 torso lengths and come back (`shoulder`).
 */
export function excursions(clip: Clip): Part[] {
  const squat = DEFS.get('squat')!;
  const open = {
    ...squat,
    counter: {
      ...squat.counter!,
      signals: Object.fromEntries(
        Object.entries(squat.counter!.signals).map(([view, sigs]) => [
          view,
          sigs!.map((s) => ({ ...s, start: undefined })),
        ])
      ),
    },
  } as typeof squat;
  const parts: Part[] = [];
  predictWithEngine(clip, open, {
    startMinRise: null,
    hipDescent: null,
    onCycle: (c) =>
      parts.push({ from: c.startT, to: c.endT, source: 'signal' }),
  });
  parts.push(...shoulderExcursions(clip.frames));
  return parts
    .filter((p) => p.to - p.from >= PART_MIN_MS && p.to - p.from <= PART_MAX_MS)
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Joints between frames `a` and `b`, `n` steps, `step` ms apart. */
function glide(a: PoseFrame, b: PoseFrame, step: number): PoseFrame[] {
  const n = Math.max(1, Math.round(JOIN_MS / step));
  return Array.from({ length: n - 1 }, (_, k) => {
    const u = (k + 1) / n;
    return {
      ...a,
      world: undefined,
      t: a.t + (k + 1) * step,
      lm: a.lm.map((p, i) => {
        const q = b.lm[i]!;
        return p.v <= 0 || q.v <= 0
          ? p.v <= 0
            ? p
            : { ...p }
          : {
              ...p,
              x: p.x + u * (q.x - p.x),
              y: p.y + u * (q.y - p.y),
              v: Math.min(p.v, q.v),
            };
      }),
    };
  });
}

/** Joins parts of a clip, in order, after a lead from before the first. */
export function splice(
  frames: readonly PoseFrame[],
  parts: readonly Pick<Part, 'from' | 'to'>[]
): PoseFrame[] {
  if (!parts.length || !frames.length) return [];
  const step = Math.max(
    1,
    (frames[frames.length - 1]!.t - frames[0]!.t) / (frames.length - 1)
  );
  const out: PoseFrame[] = [];
  parts.forEach((p, k) => {
    const from = p.from - (k === 0 ? LEAD_MS : PAD_MS);
    const cut = frames.filter((f) => f.t >= from && f.t <= p.to + PAD_MS);
    if (!cut.length) return;
    const last = out[out.length - 1];
    let shift = -cut[0]!.t;
    if (last) {
      out.push(...glide(last, cut[0]!, step));
      shift += out[out.length - 1]!.t + step;
    }
    for (const f of cut) out.push({ ...f, t: f.t + shift });
  });
  return out;
}

export type HardClip = {
  /** Dev negative clip it was made from. */
  source: string;
  family: 'perturbed' | 'spliced';
  name: string;
  frames: PoseFrame[];
};

/**
 * Every hard negative of the given clips. Parts are found on `reference`
 * (the clean landmarks of the same clips) when given, so a degraded profile
 * is cut at the same times.
 */
export function hardNegatives(
  clips: readonly Clip[],
  reference: readonly Clip[] = clips
): HardClip[] {
  const out: HardClip[] = [];
  const refs = new Map(reference.map((c) => [c.id, c]));
  for (const c of negatives(clips)) {
    for (const p of HARD_PERTURBATIONS) {
      out.push({
        source: c.id,
        family: 'perturbed',
        name: p.name,
        frames: perturb(c.frames, p),
      });
    }
    const parts = excursions(refs.get(c.id) ?? c);
    parts.forEach((part, i) => {
      out.push({
        source: c.id,
        family: 'spliced',
        name: `đoạn ${i + 1} (${(part.from / 1000).toFixed(1)}–${(part.to / 1000).toFixed(1)} s, ${part.source}) ×${SPLICE_REPEATS}`,
        frames: splice(c.frames, Array(SPLICE_REPEATS).fill(part)),
      });
    });
    if (parts.length > 1) {
      out.push({
        source: c.id,
        family: 'spliced',
        name: `${parts.length} đoạn ×2`,
        frames: splice(c.frames, [...parts, ...parts]),
      });
    }
  }
  return out;
}
