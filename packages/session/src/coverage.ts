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
    settling: Localized;
  };
  summary: {
    counted: Localized;
    enough: Localized;
    part: Localized;
    lost: Localized;
    view: Localized;
    clear: Localized;
    none: Localized;
    ungraded: Localized;
    hold: Localized;
  };
};

/** Reps that could not be judged, grouped by why. */
export type Missed = {
  n: number;
  reason: ObservationState;
  part: BodyArea | null;
};

/** A hint shows once the reason has lasted this long, ms. */
export const HINT_AFTER_MS = 800;
/** …and stays at least this long, to be read. */
export const HINT_MIN_MS = 3000;

export type CoverageHint = {
  /** What is wrong: a body part, or the kind of trouble. */
  kind: BodyArea | 'person' | 'view' | 'settling';
  text: string;
  t: number;
};

export function hintKind(
  snap: Pick<EngineSnapshot, 'pose' | 'viewMismatch'>,
  live: RepObservation | null
): CoverageHint['kind'] | null {
  if (snap.pose === 'lost') return 'person';
  if (snap.viewMismatch !== null) return 'view';
  if (!live || live.assessable) return null;
  switch (live.reason) {
    case 'trackingLost':
      return 'person';
    case 'recalibrating':
      return 'settling';
    case 'unsupportedView':
      return 'view';
    default:
      return live.missing;
  }
}

export function hintText(
  kind: CoverageHint['kind'],
  view: CameraView,
  c: CoverageContent,
  locale: Locale
): string {
  if (kind === 'person') return c.hint.person[locale];
  if (kind === 'settling') return c.hint.settling[locale];
  if (kind === 'view')
    return c.hint[view === 'front' ? 'front' : 'side'][locale];
  return fillSlots(c.hint.part[locale], { part: c.parts[kind][locale] });
}

/** Groups the reps that could not be judged, the largest group first. */
export function groupMissed(
  reps: ReadonlyArray<{
    assessed: boolean;
    reason: ObservationState;
    missing: BodyArea | null;
  }>
): Missed[] {
  const by = new Map<string, Missed>();
  for (const r of reps) {
    if (r.assessed) continue;
    const reason = r.missing ? 'partial' : r.reason;
    const key = r.missing ?? reason;
    const cur = by.get(key);
    by.set(key, { n: (cur?.n ?? 0) + 1, reason, part: r.missing });
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** Adds up the groups of several sets. */
export function mergeMissed(sets: ReadonlyArray<readonly Missed[]>): Missed[] {
  const by = new Map<string, Missed>();
  for (const m of sets.flat()) {
    const key = m.part ?? m.reason;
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
      m.part
        ? n(x.part, m.n, m.part)
        : n(m.reason === 'unsupportedView' ? x.view : x.lost, m.n)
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
    ...Object.entries(c.summary),
  ];
  for (const [k, v] of all)
    if (!v?.vi || !v.en) e.push(`coverage ${k}: needs vi and en`);
  for (const [k, v] of Object.entries(c.summary)) {
    const slots = ['none', 'ungraded'].includes(k) ? [] : ['{n}'];
    if (k === 'part') slots.push('{part}');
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
