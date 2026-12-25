/**
 * Why the clock of a hold stands still (R23). The engine only says that it
 * does; the person must hear whether to move the body or the phone, so a
 * joint out of the picture is never taken for a wrong posture.
 */
import type { EngineSnapshot } from './engine';
import type { AngleDef, ExerciseDef } from './exercise';
import type { JointRef } from './joints';
import { missingAreas, type BodyArea } from './observe';
import type { Landmark } from './pose';
import { isPostureFamily } from './posture';

export type HoldStop = 'person' | 'view' | 'posture' | BodyArea;

const pick = (areas: readonly BodyArea[]): BodyArea | null =>
  areas.includes('feet') ? 'feet' : (areas[0] ?? null);

/** What an angle needs and this frame does not show. */
function unseenOf(
  def: AngleDef,
  lm: readonly Landmark[],
  minVis: number
): BodyArea[] {
  // A clearance rests on the elbow or the wrist, whichever is seen.
  const ways: JointRef[][] =
    def.kind === 'clearance'
      ? [1, 2].map((k) => def.points.filter((_, i) => i !== k))
      : [[...def.points]];
  return ways
    .map((points) => missingAreas({ points, bothSides: false }, lm, minVis))
    .reduce((a, b) => (b.length < a.length ? b : a));
}

function holdAngles(def: ExerciseDef) {
  const phase = def.phases.find((p) => p.id === 'hold');
  return (phase?.when ?? []).flatMap((when) => {
    const angle = def.angles.find((a) => a.id === when.angle);
    return angle ? [{ when, angle }] : [];
  });
}

/** A body part the clock of a hold needs and this frame does not show. */
export function clockUnseen(
  def: ExerciseDef,
  lm: readonly Landmark[]
): BodyArea | null {
  if (def.mode !== 'hold') return null;
  const min = def.postureGate.minVisibility;
  return pick([
    ...missingAreas(
      { points: def.postureGate.required ?? [], bothSides: false },
      lm,
      min
    ),
    ...holdAngles(def).flatMap(({ angle }) => unseenOf(angle, lm, min)),
  ]);
}

/**
 * A body part that counting repetitions needs and this frame does not show:
 * one of the posture, or of every signal the counter could read from here.
 * Null as well for a body that, as far as it can be told, is not in the
 * posture of the exercise at all: getting up, walking to the phone.
 */
export function countUnseen(
  def: ExerciseDef,
  lm: readonly Landmark[],
  snap: Pick<EngineSnapshot, 'angles' | 'view'>,
  aspect = 1
): BodyArea | null {
  if (def.mode !== 'rep') return null;
  // Hidden joints are still placed by the model: well enough for this.
  if (!isPostureFamily(lm, def.postureGate.family, -1, aspect)) return null;
  const min = def.postureGate.minVisibility;
  const unseen = missingAreas(
    { points: def.postureGate.required ?? [], bothSides: false },
    lm,
    min
  );
  const view = snap.view ?? def.camera.view;
  const ids = def.counter?.signals[view]?.map((s) => s.measure) ?? [];
  if (ids.length > 0 && ids.every((id) => !Number.isFinite(snap.angles[id]))) {
    const angle = def.angles.find((a) => a.id === ids[0]);
    if (angle) unseen.push(...unseenOf(angle, lm, min));
  }
  return pick(unseen);
}

/**
 * Asked for a frame in which the clock does not run; null when nothing in
 * it speaks against the hold (the engine is about to go on). `lm`: null when
 * nobody was found.
 */
export function holdStop(
  def: ExerciseDef,
  lm: readonly Landmark[] | null,
  snap: Pick<
    EngineSnapshot,
    'pose' | 'viewMismatch' | 'angles' | 'activeFaults'
  > & { bodyMoved?: boolean },
  aspect = 1
): HoldStop | null {
  if (!lm || snap.pose === 'lost') return 'person';
  // Points without one that is seen are nobody, also for a single frame.
  const min = def.postureGate.minVisibility;
  if (lm.every((p) => p.v < min)) return 'person';
  // Before the view: hips that sink look like a camera in front (R24), and
  // the body is what must move first.
  const danger = snap.activeFaults.some(
    (id) => def.formRules.find((r) => r.id === id)?.severity === 'danger'
  );
  if (danger) return 'posture';
  // The clock ran a moment ago, so the phone stands well: look at the body.
  if (snap.viewMismatch !== null && !snap.bodyMoved) return 'view';
  const unseen = missingAreas(
    { points: def.postureGate.required ?? [], bothSides: false },
    lm,
    min
  );
  for (const { when, angle } of holdAngles(def)) {
    const v = snap.angles[angle.id] ?? Number.NaN;
    const wrong =
      (when.min !== undefined && v < when.min) ||
      (when.max !== undefined && v > when.max);
    if (!wrong && !Number.isNaN(v)) continue;
    const areas = unseenOf(angle, lm, min);
    // One condition seen to be broken is enough: that is the posture.
    if (wrong && areas.length === 0) return 'posture';
    unseen.push(...areas);
  }
  const ok = isPostureFamily(lm, def.postureGate.family, min, aspect);
  if (!ok || unseen.length > 0) return pick(unseen) ?? 'posture';
  return snap.viewMismatch === null ? null : 'view';
}
