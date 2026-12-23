/**
 * What a result card and an avatar clip are made from (R14-web, MS-16).
 * Pure TypeScript, no DOM: tested in Node.
 *
 * Privacy by type: a `Reel` holds joint coordinates as plain numbers and
 * rep times, nothing else. `ReelRecorder.push` copies x, y, visibility out
 * of a pose frame; it never keeps the frame, an image, a video element or a
 * camera track. `checkShareInput` re-checks this at run time before any
 * drawing (tests feed it a video-like object and expect a refusal).
 */
import { LANDMARK_COUNT, type PoseFrame, type RepRecord } from '@gfe/core';

/** One frame: time (ms) and 33 × (x, y, visibility), numbers only. */
export type JointFrame = {
  readonly t: number;
  readonly xyv: readonly number[];
  /** Hold exercises: time on the clock at this frame, ms (R23). */
  readonly held?: number;
};

export type ReelRep = {
  /** When it was counted, and the movement's start and end, ms. */
  countT: number;
  startT: number;
  endT: number;
  /** Engine score 0..100. */
  score: number;
  /** Middle of the bottom phase, ms (the R14 card pose; kept as data). */
  bottomT: number;
};

export type Reel = {
  exercise: string;
  mode: 'rep' | 'hold';
  /** Frame width / height. */
  aspect: number;
  /** Drawn as a mirror (front camera). */
  mirrored: boolean;
  frames: JointFrame[];
  reps: ReelRep[];
};

/** The numbers on a card. No body measures, no name, no place (rule 5). */
export type ShareStats = {
  exercise: string;
  name: string;
  counted: number;
  /** null when form is not judged. */
  goodForm: number | null;
  heldSec: number | null;
  tempo: { downMs: number; upMs: number } | null;
  sets: number;
  /** The link printed on the card (the demo, or the challenge link). */
  link: string;
  /** "Thử thách 20 squat" when the session was a challenge. */
  challenge: string | null;
};

export type ShareInput = { reel: Reel; stats: ShareStats };

const STATS_KEYS = new Set([
  'exercise',
  'name',
  'counted',
  'goodForm',
  'heldSec',
  'tempo',
  'sets',
  'link',
  'challenge',
]);

/** Keeps the last `maxMs` of a set's joints (≈ 2 MB at 30 fps) and its reps. */
export class ReelRecorder {
  private frames: JointFrame[] = [];
  private reps: RepRecord[] = [];
  private aspect = 9 / 16;
  private mirrored = false;

  constructor(
    private readonly exercise: string,
    private readonly mode: 'rep' | 'hold',
    private readonly maxMs = 90_000
  ) {}

  /** `heldMs`: the clock of a hold at this frame. */
  push(f: PoseFrame, heldMs = 0): void {
    const xyv: number[] = new Array(LANDMARK_COUNT * 3);
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const p = f.lm[i];
      xyv[3 * i] = p ? +p.x : NaN;
      xyv[3 * i + 1] = p ? +p.y : NaN;
      xyv[3 * i + 2] = p ? +p.v : 0;
    }
    this.aspect = f.width / f.height;
    this.mirrored = f.mirrored === true;
    this.frames.push({
      t: +f.t,
      xyv,
      ...(this.mode === 'hold' ? { held: +heldMs } : {}),
    });
    const cut = f.t - this.maxMs;
    while (this.frames.length && this.frames[0]!.t < cut) this.frames.shift();
  }

  /**
   * A counted rep. Kept by reference until `finish`: with `countAt: peak`
   * the engine completes the record (tempo, score) after counting it.
   */
  rep(r: RepRecord): void {
    if (!this.reps.includes(r)) this.reps.push(r);
  }

  finish(): Reel {
    return {
      exercise: this.exercise,
      mode: this.mode,
      aspect: this.aspect,
      mirrored: this.mirrored,
      frames: [...this.frames],
      reps: this.reps.map(toReelRep),
    };
  }
}

function toReelRep(r: RepRecord): ReelRep {
  const tempo = r.tempo;
  const bottomT = tempo
    ? r.startT + tempo.downMs + tempo.bottomMs / 2
    : (r.startT + r.endT) / 2;
  return {
    countT: +r.countT,
    startT: +r.startT,
    endT: +r.endT,
    score: +r.formScore,
    bottomT: +bottomT,
  };
}

/** The frame closest to time t (frames sorted by time). */
export function frameAt(reel: Reel, t: number): JointFrame | null {
  const f = reel.frames;
  if (!f.length) return null;
  let lo = 0;
  let hi = f.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f[mid]!.t < t) lo = mid + 1;
    else hi = mid;
  }
  const a = f[Math.max(0, lo - 1)]!;
  const b = f[lo]!;
  return Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b;
}

/**
 * The best rep still in the recording: highest score, the latest one on
 * a tie.
 */
export function bestRep(reel: Reel): ReelRep | null {
  const first = reel.frames[0]?.t ?? Infinity;
  let best: ReelRep | null = null;
  for (const r of reel.reps)
    if (r.startT >= first - 500 && (!best || r.score >= best.score)) best = r;
  return best;
}

/** The card looks at the best rep and this long around it, ms. */
export const CARD_TOP_BEFORE_MS = 200;
export const CARD_TOP_AFTER_MS = 400;
/**
 * How far up the card pose is: the share of the way from the bottom of the
 * rep back to its top that the shoulders have regained (R15-web). At 0.8 a
 * squat reads as a squat on its way up (knees still a little bent), not as
 * a person standing, and not as the cramped bottom of the R14 card.
 */
export const CARD_RISE = 0.8;
/** Shoulder points (MediaPipe 11, 12) and the visibility they need. */
const SHOULDERS = [11, 12] as const;
const SHOULDER_MIN_VIS = 0.25;
/** Below this shoulder travel (image heights) a rep has no top or bottom. */
const MIN_TRAVEL = 0.01;

/** Mean image height of the visible shoulders (smaller = higher), or null. */
function shoulderY(f: JointFrame): number | null {
  let sum = 0;
  let n = 0;
  for (const i of SHOULDERS) {
    const y = f.xyv[3 * i + 1]!;
    if (f.xyv[3 * i + 2]! >= SHOULDER_MIN_VIS && Number.isFinite(y)) {
      sum += y;
      n++;
    }
  }
  return n ? sum / n : null;
}

/**
 * The pose near the top of a rep, on the way up: the first frame after the
 * bottom where the shoulders have regained CARD_RISE of the way to their
 * highest point (rising out of a squat, arms almost straight in a push-up).
 * Heights are averaged with the neighbouring frames so one jittery frame
 * is not picked. Null when the shoulders are not visible or do not move.
 */
export function topOfRep(reel: Reel, r: ReelRep): JointFrame | null {
  const from = r.startT - CARD_TOP_BEFORE_MS;
  const to = r.endT + CARD_TOP_AFTER_MS;
  const fs = reel.frames;
  const pts: Array<{ f: JointFrame; y: number }> = [];
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i]!;
    if (f.t < from || f.t > to || shoulderY(f) === null) continue;
    let sum = 0;
    let n = 0;
    for (const g of [fs[i - 1], f, fs[i + 1]]) {
      const y = g ? shoulderY(g) : null;
      if (y !== null) {
        sum += y;
        n++;
      }
    }
    pts.push({ f, y: sum / n });
  }
  if (!pts.length) return null;
  // Bottom: the lowest shoulders inside the rep itself.
  let bottom = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (p.f.t < r.startT || p.f.t > r.endT) continue;
    if (bottom < 0 || p.y > pts[bottom]!.y) bottom = i;
  }
  if (bottom < 0) return null;
  // Top: the highest shoulders after the bottom.
  let top = bottom;
  for (let i = bottom; i < pts.length; i++)
    if (pts[i]!.y < pts[top]!.y) top = i;
  const travel = pts[bottom]!.y - pts[top]!.y;
  if (travel < MIN_TRAVEL) return null;
  const want = pts[bottom]!.y - CARD_RISE * travel;
  for (let i = bottom; i <= top; i++) if (pts[i]!.y <= want) return pts[i]!.f;
  return pts[top]!.f;
}

/**
 * The pose for the card (R15-web, ADR-0020): near the top of the best rep,
 * on the way up. The R14 card froze the bottom of the rep, which reads as
 * a cramped figure for a squat (QC-R14). Holds: the middle of the longest
 * stretch held; else the last frame.
 */
export function cardPose(reel: Reel): JointFrame | null {
  const b = bestRep(reel);
  if (b) return topOfRep(reel, b) ?? frameAt(reel, b.endT);
  const f = reel.frames;
  if (!f.length) return null;
  const h = longestHold(reel);
  return h ? frameAt(reel, (h.from + h.to) / 2) : f[f.length - 1]!;
}

/** Time held up to frame `i` (its clock; 0 for reps). */
const heldAt = (reel: Reel, i: number) => reel.frames[i]?.held ?? 0;

/** The longest stretch in which the clock of the hold ran without a stop. */
function longestHold(reel: Reel): { from: number; to: number } | null {
  let best: { from: number; to: number } | null = null;
  let cur: { from: number; to: number } | null = null;
  reel.frames.forEach((f, i) => {
    if (i === 0 || heldAt(reel, i) <= heldAt(reel, i - 1)) {
      cur = null;
      return;
    }
    cur = { from: cur?.from ?? reel.frames[i - 1]!.t, to: f.t };
    if (!best || cur.to - cur.from >= best.to - best.from) best = cur;
  });
  return best;
}

/** Time held in the whole recording, ms. */
export const heldOf = (reel: Reel): number =>
  heldAt(reel, reel.frames.length - 1);

export const CLIP_MIN_MS = 5000;
export const CLIP_MAX_MS = 8000;

/**
 * The clip's time window: the last three reps (or the best rep when the
 * last three are longer than 8 s), stretched to at least 5 s, never past
 * the recorded frames. Holds: the last 6 s to where the clock last ran (not
 * the getting up after it).
 */
export function clipWindow(reel: Reel): { from: number; to: number } | null {
  const f = reel.frames;
  if (f.length < 2) return null;
  const first = f[0]!.t;
  const last = f[f.length - 1]!.t;
  let from: number;
  let to: number;
  const reps = reel.reps;
  if (reel.mode === 'rep' && reps.length) {
    const tail = reps.slice(-3);
    from = tail[0]!.startT - 300;
    to = tail[tail.length - 1]!.endT + 600;
    if (to - from > CLIP_MAX_MS) {
      const b = bestRep(reel)!;
      from = b.startT - 400;
      to = b.endT + 600;
    }
  } else {
    const total = heldOf(reel);
    const end = f.find((_, i) => heldAt(reel, i) === total);
    to = total > 0 && end ? Math.max(end.t, first + CLIP_MIN_MS) : last;
    from = to - 6000;
  }
  to = Math.min(to, last);
  if (to - from > CLIP_MAX_MS) from = to - CLIP_MAX_MS;
  if (to - from < CLIP_MIN_MS) {
    const need = CLIP_MIN_MS - (to - from);
    // Before first, then after (still inside the recording).
    const back = Math.min(need, from - first);
    from -= Math.max(0, back);
    to = Math.min(last, to + (need - Math.max(0, back)));
  }
  from = Math.max(first, from);
  return to > from ? { from, to } : null;
}

/** The number shown at time t of the clip: reps counted so far, or seconds held. */
export function countAt(reel: Reel, t: number): number {
  if (reel.mode === 'hold') {
    return Math.floor((frameAt(reel, t)?.held ?? 0) / 1000);
  }
  let n = 0;
  for (const r of reel.reps) if (r.countT <= t) n++;
  return n;
}

/** Points of a joint frame as landmarks (for the avatar). */
export function toLandmarks(
  f: JointFrame
): { x: number; y: number; v: number }[] {
  const out = [];
  for (let i = 0; i < LANDMARK_COUNT; i++)
    out.push({ x: f.xyv[3 * i]!, y: f.xyv[3 * i + 1]!, v: f.xyv[3 * i + 2]! });
  return out;
}

const plainNumber = (n: unknown) => typeof n === 'number';

/**
 * Run-time check that a share input is only numbers and text (MS-16 d):
 * throws on anything else (an element, a stream, an image, a canvas, an
 * unexpected field such as a weight).
 */
export function checkShareInput(x: unknown): ShareInput {
  const fail = (why: string): never => {
    throw new Error(`share input refused: ${why}`);
  };
  if (!x || typeof x !== 'object') fail('not an object');
  const { reel, stats } = x as { reel?: unknown; stats?: unknown };
  const keys = Object.keys(x as object);
  if (keys.some((k) => k !== 'reel' && k !== 'stats'))
    fail(`unexpected field ${keys.join(',')}`);
  if (
    !reel ||
    typeof reel !== 'object' ||
    Object.getPrototypeOf(reel) !== Object.prototype
  )
    fail('reel is not a plain object');
  const r = reel as Reel;
  if (!Array.isArray(r.frames) || !Array.isArray(r.reps)) fail('reel shape');
  for (const f of r.frames) {
    if (Object.getPrototypeOf(f) !== Object.prototype) fail('frame type');
    if (!plainNumber(f.t) || !Array.isArray(f.xyv)) fail('frame fields');
    if (f.xyv.length !== LANDMARK_COUNT * 3 || !f.xyv.every(plainNumber))
      fail('frame values');
    const more = Object.keys(f).filter((k) => k !== 't' && k !== 'xyv');
    if (more.some((k) => k !== 'held' || !plainNumber(f.held)))
      fail('frame extra fields');
  }
  for (const k of Object.keys(r))
    if (
      !['exercise', 'mode', 'aspect', 'mirrored', 'frames', 'reps'].includes(k)
    )
      fail(`reel field ${k}`);
  if (!stats || typeof stats !== 'object') fail('stats');
  for (const k of Object.keys(stats as object))
    if (!STATS_KEYS.has(k)) fail(`stats field ${k}`);
  for (const v of Object.values(stats as object)) {
    if (v === null) continue;
    if (typeof v === 'object') {
      if (Object.getPrototypeOf(v) !== Object.prototype) fail('stats value');
      if (!Object.values(v).every(plainNumber)) fail('stats value');
    } else if (typeof v !== 'string' && typeof v !== 'number')
      fail('stats value');
  }
  return x as ShareInput;
}
