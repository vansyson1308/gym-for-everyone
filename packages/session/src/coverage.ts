/**
 * Words for what the camera could and could not see (R21, ADR-0033): the
 * hint during a set, and the honest lines of a summary. The facts come from
 * packages/core (`ObservationTracker`); the texts from lines.json.
 */
import {
  capabilities,
  type BodyArea,
  type CameraView,
  type EngineSnapshot,
  type ExerciseDef,
  type HoldStop,
  type ObservationState,
  type RepObservation,
} from '@gfe/core';
import type { Localized } from './coach';
import { fillSlots, type Locale } from './format';

export type CoverageContent = {
  parts: Record<BodyArea, Localized>;
  /** Name of each thing the camera may comment on, by aspect id. */
  aspects: Record<string, Localized>;
  hint: {
    part: Localized;
    person: Localized;
    side: Localized;
    front: Localized;
    stopped: Localized;
    /** The clock of a hold stands still because {part} is not seen. */
    stoppedPart: Localized;
    /** Before the set: when the clock of a hold runs. */
    clock: Localized;
    settling: Localized;
    slow: Localized;
  };
  /**
   * Holds, by exercise id (`default` for the others): why the clock stands
   * still although the person is seen (R23).
   */
  stopped: Record<string, Localized>;
  summary: {
    counted: Localized;
    enough: Localized;
    part: Localized;
    lost: Localized;
    slow: Localized;
    view: Localized;
    clear: Localized;
    none: Localized;
    ungraded: Localized;
    hold: Localized;
    stopped: Localized;
    stoppedPart: Localized;
    stoppedPerson: Localized;
    stoppedView: Localized;
    stoppedSlow: Localized;
    /** Reps with a fault the app does not speak about, {aspect} its name. */
    unjudged: Localized;
    /** Reps: for how long the count could not be relied on, and why. */
    blindPart: Localized;
    blindPerson: Localized;
    blindView: Localized;
    blindSlow: Localized;
    blindNoisy: Localized;
    /** Added to the correction of a hold: for how long. */
    forTime: Localized;
  };
};

/**
 * Why a rep has no verdict: how it was seen, or a fault that the app only
 * measures on trial and does not speak about (`unjudged`, R23).
 */
export type MissedReason = ObservationState | 'unjudged';

/** Reps that could not be judged, grouped by why. */
export type Missed = {
  n: number;
  reason: MissedReason;
  part: BodyArea | null;
  /** `unjudged`: the rule. */
  aspect?: string;
};

/** A hint shows once the reason has lasted this long, ms. */
export const HINT_AFTER_MS = 800;
/** …and stays at least this long, to be read. */
export const HINT_MIN_MS = 3000;

export type CoverageHint = {
  /** What is wrong: a body part, or the kind of trouble. */
  kind: BodyArea | 'person' | 'view' | 'settling' | 'slow' | 'stopped';
  text: string;
  t: number;
};

export function hintKind(
  snap: Pick<EngineSnapshot, 'pose' | 'viewMismatch'>,
  live: RepObservation | null,
  /** Why the clock of a hold stands still, when it does. */
  stop: HoldStop | null = null,
  /** …as this one frame says; null: it has nothing against the hold. */
  now: HoldStop | null = stop
): CoverageHint['kind'] | null {
  if (snap.pose === 'lost') return 'person';
  // Seen to be wrong: no "one moment" for a picture lost before it (R24).
  if (now === 'posture') return 'stopped';
  if (snap.viewMismatch !== null) return 'view';
  if (live && !live.assessable)
    switch (live.reason) {
      case 'trackingLost':
        return 'person';
      case 'tooSlow':
        return 'slow';
      case 'recalibrating':
        return 'settling';
      case 'unsupportedView':
        return 'view';
      default:
        if (stop === null) return live.missing;
    }
  return stop === 'posture' ? 'stopped' : stop;
}

export function hintText(
  kind: CoverageHint['kind'],
  view: CameraView,
  c: CoverageContent,
  locale: Locale,
  exercise = '',
  /** The clock of a hold stands still for it. */
  stopped = false
): string {
  if (kind === 'stopped')
    return fillSlots(c.hint.stopped[locale], {
      how: holdPose(exercise, c, locale),
    });
  if (kind === 'person') return c.hint.person[locale];
  if (kind === 'settling') return c.hint.settling[locale];
  if (kind === 'slow') return c.hint.slow[locale];
  if (kind === 'view')
    return c.hint[view === 'front' ? 'front' : 'side'][locale];
  return fillSlots((stopped ? c.hint.stoppedPart : c.hint.part)[locale], {
    part: c.parts[kind][locale],
  });
}

/** Before a hold: when its clock runs. */
export const clockText = (
  exercise: string,
  c: CoverageContent,
  locale: Locale
): string =>
  fillSlots(c.hint.clock[locale], { how: holdPose(exercise, c, locale) });

/** Shorter than this is getting up at the end, or a wobble, ms. */
export const STOPPED_NOTE_MS = 5000;

/** Time the clock of a hold stood still, by reason, ms. */
export type HoldStops = Partial<Record<HoldStop | 'slow', number>>;

/** Time the camera could not count or time, by reason, ms (R23). */
export type BlindTime = Partial<
  Record<Exclude<HoldStop, 'posture'> | 'slow' | 'noisy', number>
>;

export const totalMs = (x: HoldStops | BlindTime): number =>
  Object.values(x).reduce((sum, ms) => sum + ms, 0);

/** Standing up, turning round and reaching the phone, at most, ms. */
const WALK_MS = STOPPED_NOTE_MS;
/**
 * Seen time next to a gap in which a rep may be lost all the same, in reps:
 * the one that the gap cuts at either side, and one more that waits in the
 * counter for its second half when the gap begins.
 */
const EDGE_REPS = 3;

type Span = { from: number; to: number };

/**
 * Adds up the time the camera could not follow. The longest unbroken absence
 * after the last thing it counted is most often the person on the way to the
 * phone, also when they are seen again there: the walk is taken off (R24).
 * Hands or feet that are hidden while the person is there are no walk.
 */
export class BlindClock {
  private readonly spans: Array<Span & { why: keyof BlindTime; run: number }> =
    [];
  /** Counts the unbroken stretches. */
  private run = 0;

  /** `t`: the end of these `ms`. */
  add(why: keyof BlindTime, ms: number, t: number): void {
    if (ms <= 0) return;
    const last = this.spans.at(-1);
    if (last && last.why === why && last.run === this.run && last.to === t - ms)
      last.to = t;
    else this.spans.push({ from: t - ms, to: t, why, run: this.run });
  }

  /** A frame with nothing in the way. */
  seen(): void {
    if (this.spans.at(-1)?.run === this.run) this.run += 1;
  }

  /** What of the time after `since`, by stretch, is the way to the phone. */
  private walk(since: number): { run: number; ms: number } {
    const away = new Map<number, number>();
    for (const { from, to, why, run } of this.spans)
      if (why === 'person' || why === 'view')
        away.set(
          run,
          (away.get(run) ?? 0) + Math.max(0, to - Math.max(from, since))
        );
    const [run, ms] = [...away].reduce(
      (a, b) => (b[1] > a[1] ? b : a),
      [-1, 0]
    );
    return { run, ms: Math.min(ms, WALK_MS) };
  }

  /** By reason; `since`: the end of the last rep, or of the hold. */
  total(since: number): BlindTime {
    const out: BlindTime = {};
    const walk = this.walk(since);
    for (const { from, to, why, run } of this.spans) {
      let ms = to - from;
      if (run === walk.run && (why === 'person' || why === 'view')) {
        const off = Math.min(walk.ms, Math.max(0, to - Math.max(from, since)));
        walk.ms -= off;
        ms -= off;
      }
      if (ms > 0) out[why] = (out[why] ?? 0) + ms;
    }
    return out;
  }

  /** How much of the time between two moments was not followed, ms. */
  within({ from, to }: Span): number {
    return this.spans.reduce(
      (sum, x) =>
        sum + Math.max(0, Math.min(x.to, to) - Math.max(x.from, from)),
      0
    );
  }

  /**
   * How many reps may have gone uncounted because of it (R24): between two
   * counted ones, the time without sight and what is next to it, at the pace
   * of this set. Seen time further away is the person's.
   */
  mayMiss(reps: readonly RepSpan[], set: Span, pace: number): number {
    const last = reps.at(-1)?.endT ?? set.from;
    return [...reps, null].reduce((sum, rep, i) => {
      const part = {
        from: i > 0 ? reps[i - 1]!.endT : set.from,
        to: rep?.startT ?? set.to,
      };
      const blind = this.within(part);
      const lost = blind - (rep ? 0 : this.walk(last).ms);
      if (lost <= 0) return sum;
      const next = Math.min(part.to - part.from - blind, EDGE_REPS * pace);
      return sum + Math.round((lost + Math.max(0, next)) / pace);
    }, 0);
  }
}

type RepSpan = { startT: number; endT: number };

/** Adds up the reasons of the sets that have enough to be worth a word. */
function worthAWord<K extends string>(
  sets: ReadonlyArray<{ nothing: boolean; by: Partial<Record<K, number>> }>
): Array<[K, string]> {
  const sum = new Map<K, number>();
  for (const { nothing, by } of sets) {
    const all = Object.entries(by) as Array<[K, number]>;
    const least = nothing ? 1000 : STOPPED_NOTE_MS;
    if (all.reduce((a, [, ms]) => a + ms, 0) < least) continue;
    for (const [why, ms] of all) sum.set(why, (sum.get(why) ?? 0) + ms);
  }
  return [...sum]
    .sort((a, b) => b[1] - a[1])
    .filter(([, ms], i) => i === 0 || ms >= 1000)
    .map(([why, ms]) => [why, String(Math.max(1, Math.round(ms / 1000)))]);
}

/**
 * After one or more sets of reps: how long the count could not be relied on,
 * and why; null when there is nothing worth a word (R23).
 */
export function blindText(
  sets: ReadonlyArray<{ counted: number; blind: BlindTime }>,
  c: CoverageContent,
  locale: Locale
): string | null {
  const x = c.summary;
  const said = worthAWord(
    sets.map((s) => ({ nothing: s.counted === 0, by: s.blind }))
  ).map(([why, n]) => {
    switch (why) {
      case 'person':
        return fillSlots(x.blindPerson[locale], { n });
      case 'view':
        return fillSlots(x.blindView[locale], { n });
      case 'slow':
        return fillSlots(x.blindSlow[locale], { n });
      case 'noisy':
        return fillSlots(x.blindNoisy[locale], { n });
      default:
        return fillSlots(x.blindPart[locale], {
          n,
          part: c.parts[why][locale],
        });
    }
  });
  return said.length ? said.join(' ') : null;
}

/**
 * After one or more sets of a hold: how long the clock stood still, and why;
 * null when no set has a stop worth a word.
 */
export function stoppedText(
  sets: ReadonlyArray<{
    heldMs: number | null;
    hold: { stops: HoldStops } | null;
  }>,
  exercise: string,
  c: CoverageContent,
  locale: Locale
): string | null {
  const x = c.summary;
  const said = worthAWord(
    sets.map((s) => ({
      nothing: (s.heldMs ?? 0) < 1000,
      by: s.hold?.stops ?? {},
    }))
  ).map(([why, n]) => {
    switch (why) {
      case 'posture':
        return fillSlots(x.stopped[locale], {
          n,
          how: holdPose(exercise, c, locale),
        });
      case 'person':
        return fillSlots(x.stoppedPerson[locale], { n });
      case 'view':
        return fillSlots(x.stoppedView[locale], { n });
      case 'slow':
        return fillSlots(x.stoppedSlow[locale], { n });
      default:
        return fillSlots(x.stoppedPart[locale], {
          n,
          part: c.parts[why][locale],
        });
    }
  });
  return said.length ? said.join(' ') : null;
}

/** "Siết bụng…: 18°, nên ≤ 12°, trong 17 giây": the correction of a hold. */
export const withTime = (
  text: string,
  sec: number | null,
  c: CoverageContent,
  locale: Locale
): string =>
  sec === null
    ? text
    : text + fillSlots(c.summary.forTime[locale], { n: String(sec) });

/** The position in which the clock of a hold runs, in words. */
export const holdPose = (
  exercise: string,
  c: CoverageContent,
  locale: Locale
): string => (c.stopped[exercise] ?? c.stopped.default!)[locale];

/** Groups the reps that could not be judged, the largest group first. */
export function groupMissed(
  reps: ReadonlyArray<{
    assessed: boolean;
    reason: MissedReason;
    missing: BodyArea | null;
    unjudged?: string | null;
  }>
): Missed[] {
  const by = new Map<string, Missed>();
  for (const r of reps) {
    if (r.assessed) continue;
    const rule = r.reason === 'unjudged' ? r.unjudged : null;
    const part = rule ? null : r.missing;
    const reason = part ? 'partial' : r.reason;
    const key = rule ?? part ?? reason;
    const n = (by.get(key)?.n ?? 0) + 1;
    by.set(key, { n, reason, part, ...(rule ? { aspect: rule } : {}) });
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** Adds up the groups of several sets. */
export function mergeMissed(sets: ReadonlyArray<readonly Missed[]>): Missed[] {
  const by = new Map<string, Missed>();
  for (const m of sets.flat()) {
    const key = m.aspect ?? m.part ?? m.reason;
    by.set(key, { ...m, n: m.n + (by.get(key)?.n ?? 0) });
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** Whether the app comments on form at all for this exercise. */
export const isGraded = (def: ExerciseDef): boolean =>
  capabilities(def).some((c) => c.spoken);

/**
 * "Đếm được 12 lần. Quan sát đủ để nhận xét 8 lần. 4 lần chưa rõ bàn chân."
 */
export function coverageLines(
  s: { counted: number; assessed: number; missed: readonly Missed[] },
  graded: boolean,
  c: CoverageContent,
  locale: Locale
): string[] {
  const x = c.summary;
  const n = (l: Localized, v: number, part?: BodyArea | null) =>
    fillSlots(l[locale], {
      n: String(v),
      ...(part ? { part: c.parts[part][locale] } : {}),
    });
  const out = [n(x.counted, s.counted)];
  if (s.counted === 0) return out;
  if (!graded) return [...out, x.ungraded[locale]];
  out.push(n(x.enough, s.assessed));
  for (const m of s.missed)
    out.push(
      m.aspect
        ? fillSlots(x.unjudged[locale], {
            n: String(m.n),
            aspect: c.aspects[m.aspect]?.[locale] ?? m.aspect,
          })
        : m.part
          ? n(x.part, m.n, m.part)
          : n(
              m.reason === 'unsupportedView'
                ? x.view
                : m.reason === 'tooSlow'
                  ? x.slow
                  : x.lost,
              m.n
            )
    );
  return out;
}

/** With no correction to give: what that does and does not mean. */
export function noCorrectionText(
  s: { assessed: number },
  graded: boolean,
  c: CoverageContent,
  locale: Locale
): string {
  if (!graded) return c.summary.ungraded[locale];
  return s.assessed === 0
    ? c.summary.none[locale]
    : fillSlots(c.summary.clear[locale], { n: String(s.assessed) });
}

export type CommentScope = {
  /** What the coach comments on from this view, by name. */
  comments: string[];
  /** Measured but on trial: shown nowhere as a verdict. */
  trial: string[];
  /** Needs another camera view. */
  otherView: Array<{ name: string; views: readonly CameraView[] }>;
};

/** What the camera can judge, by name, for the screens that say so. */
export function commentScope(
  def: ExerciseDef,
  view: CameraView,
  c: CoverageContent,
  locale: Locale
): CommentScope {
  const out: CommentScope = { comments: [], trial: [], otherView: [] };
  for (const a of capabilities(def)) {
    const name = c.aspects[a.id]?.[locale] ?? a.id;
    if (!a.views.includes(view)) out.otherView.push({ name, views: a.views });
    else if (a.spoken) out.comments.push(name);
    else out.trial.push(name);
  }
  return out;
}

export function checkCoverageContent(c: CoverageContent): string[] {
  const e: string[] = [];
  const all = [
    ...Object.entries(c.parts),
    ...Object.entries(c.aspects),
    ...Object.entries(c.hint),
    ...Object.entries(c.stopped),
    ...Object.entries(c.summary),
  ];
  if (!c.stopped.default) e.push('coverage stopped: needs default');
  for (const l of [c.hint.stopped, c.hint.clock, c.summary.stopped])
    for (const text of [l.vi, l.en])
      if (!text.includes('{how}')) e.push('coverage stopped: needs {how}');
  for (const [k, v] of all)
    if (!v?.vi || !v.en) e.push(`coverage ${k}: needs vi and en`);
  for (const [k, v] of Object.entries(c.summary)) {
    const slots = ['none', 'ungraded'].includes(k) ? [] : ['{n}'];
    if (k === 'part' || k === 'stoppedPart') slots.push('{part}');
    for (const s of slots)
      for (const text of [v.vi, v.en])
        if (!text.includes(s)) e.push(`coverage summary ${k}: needs ${s}`);
  }
  return e;
}

/**
 * Good-form reps for a place that shows one ratio of the whole workout (the
 * card to share): null unless every counted rep was seen well enough.
 */
export const goodFormOfAll = (s: {
  graded: boolean;
  counted: number;
  assessed: number;
  goodForm: number;
}): number | null =>
  s.graded && s.counted > 0 && s.assessed === s.counted ? s.goodForm : null;
