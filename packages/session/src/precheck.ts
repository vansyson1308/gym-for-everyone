/**
 * Check before a set (MS-4, docs/DESIGN.md §4): whole body in frame,
 * distance, light, start pose. Warnings only: the screen never blocks the
 * start on them.
 */
import {
  aspectsOf,
  clockUnseen,
  JOINT_INDEX,
  missingAreas,
  type BodyArea,
  type EngineSnapshot,
  type ExerciseDef,
  type Landmark,
} from '@gfe/core';
import type { Localized } from './coach';
import { fillSlots, type Locale } from './format';

export type PrecheckId = 'inFrame' | 'distance' | 'light' | 'startPose';
export const PRECHECK_IDS: readonly PrecheckId[] = [
  'inFrame',
  'distance',
  'light',
  'startPose',
];

/** Texts of the check (content/coach/session/lines.json `precheck`). */
export type PrecheckContent = {
  labels: Record<PrecheckId, Localized>;
  fix: {
    inFrame: Localized;
    tooClose: Localized;
    tooFar: Localized;
    dark: Localized;
    startPose: Localized;
    noPerson: Localized;
    /** Somebody is there, but a body part the comments need is not. */
    part: Localized;
  };
};

/** Margin from the frame edge a joint must keep, fraction of the frame. */
export const EDGE_MARGIN = 0.02;
/**
 * Body extent (bounding box of the required joints along its longer side,
 * fraction of the frame): outside this the person is too far or too close.
 * Chosen for framing, not measured (docs/DESIGN.md §4).
 */
export const BODY_EXTENT_MIN = 0.35;
export const BODY_EXTENT_MAX = 0.9;

export type PrecheckInput = {
  def: ExerciseDef;
  landmarks: readonly Landmark[] | null;
  /** Mean frame luma 0..255 (BT.601 on RGB), null when not measured. */
  luma: number | null;
  /** Luma below which the room reads as dark (measured, R12). */
  lumaMin: number;
  snapshot: EngineSnapshot | null;
  /** Names of the body parts, to say which one is not seen (R21). */
  parts?: Readonly<Record<BodyArea, Localized>>;
};

export type PrecheckItem = {
  id: PrecheckId;
  /** null = cannot tell yet (no person, no frame). */
  ok: boolean | null;
  label: string;
  /** What to do, when not ok. */
  fix: string | null;
};

/** Mean luma (BT.601) of RGBA pixels, 0..255. */
export function meanLuma(rgba: ArrayLike<number>): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    sum += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
    n++;
  }
  return n === 0 ? 0 : sum / n;
}

/** Required joints on the side seen best, or null when none is seen. */
export function requiredJoints(
  def: ExerciseDef,
  lm: readonly Landmark[]
): Landmark[] | null {
  const names = def.postureGate.required ?? [
    'shoulder',
    'hip',
    'knee',
    'ankle',
  ];
  const minVis = def.postureGate.minVisibility;
  let best: Landmark[] | null = null;
  let bestVis = -1;
  for (const side of ['left', 'right']) {
    const pts = names.map((n) => {
      const i = JOINT_INDEX[`${side}_${n}`] ?? JOINT_INDEX[n];
      return i === undefined ? undefined : lm[i];
    });
    if (pts.some((p) => !p || p.v < minVis)) continue;
    const vis = pts.reduce((s, p) => s + p!.v, 0) / pts.length;
    if (vis > bestVis) {
      bestVis = vis;
      best = pts as Landmark[];
    }
  }
  return best;
}

/**
 * A body part that the comments on this exercise need from the asked view
 * and that this frame does not show (R21, scenario 06): the feet, usually.
 */
export function unseenPart(
  def: ExerciseDef,
  lm: readonly Landmark[]
): BodyArea | null {
  const view = def.camera.view === 'front' ? 'front' : 'side';
  for (const a of aspectsOf(def)) {
    if (a.view !== null && a.view !== view) continue;
    const missing = missingAreas(a, lm, def.postureGate.minVisibility);
    if (missing.length > 0)
      return missing.includes('feet') ? 'feet' : missing[0]!;
  }
  // R23: nor must the clock of a hold wait for a joint nobody asked for.
  return clockUnseen(def, lm);
}

export function precheck(
  input: PrecheckInput,
  content: PrecheckContent,
  locale: Locale
): PrecheckItem[] {
  const L = (x: Localized) => x[locale];
  const item = (
    id: PrecheckId,
    ok: boolean | null,
    fix: Localized | null
  ): PrecheckItem => ({
    id,
    ok,
    label: L(content.labels[id]),
    fix: ok === true || fix === null ? null : L(fix),
  });
  const lm = input.landmarks;
  const pts = lm ? requiredJoints(input.def, lm) : null;
  const items: PrecheckItem[] = [];
  if (!pts) {
    items.push(item('inFrame', false, content.fix.noPerson));
    items.push(item('distance', null, null));
  } else {
    const inside = pts.every(
      (p) =>
        p.x >= EDGE_MARGIN &&
        p.x <= 1 - EDGE_MARGIN &&
        p.y >= EDGE_MARGIN &&
        p.y <= 1 - EDGE_MARGIN
    );
    const part = inside && input.parts ? unseenPart(input.def, lm!) : null;
    const fix = part && {
      vi: fillSlots(content.fix.part.vi, { part: input.parts![part].vi }),
      en: fillSlots(content.fix.part.en, { part: input.parts![part].en }),
    };
    items.push(
      item('inFrame', inside && part === null, fix ?? content.fix.inFrame)
    );
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const extent = Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys)
    );
    if (extent < BODY_EXTENT_MIN)
      items.push(item('distance', false, content.fix.tooFar));
    else if (extent > BODY_EXTENT_MAX)
      items.push(item('distance', false, content.fix.tooClose));
    else items.push(item('distance', true, null));
  }
  items.push(
    item(
      'light',
      input.luma === null ? null : input.luma >= input.lumaMin,
      content.fix.dark
    )
  );
  const snap = input.snapshot;
  const pose =
    !snap || snap.pose !== 'ok'
      ? null
      : snap.posture === 'ok' && snap.viewMismatch === null;
  items.push(item('startPose', pose, content.fix.startPose));
  return items;
}
