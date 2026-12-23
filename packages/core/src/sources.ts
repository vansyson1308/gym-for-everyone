/**
 * Joints per pose source and what an exercise can measure on each (R09,
 * QC-R08 "Bổ sung" mục 5, MILESTONES MT-10). An exercise whose phases,
 * counter or posture gate need a joint the source never reports is blocked
 * with a reason the UI can show; a form rule that needs one is turned off and
 * recorded. A measurement may declare a fallback point (with the geometric
 * reason) that keeps it measurable. Never run silently wrong.
 */
import { APPLE_VISION_TO_MEDIAPIPE } from './appleVision';
import { bodyUnitJoints } from './bodyUnits';
import type { AngleDef, CameraView, ExerciseDef, FormRule } from './exercise';
import { ruleLine } from './formRules';
import {
  JOINT_INDEX,
  SIDED_JOINTS,
  HIGH_ANKLE,
  STANCE_ANKLE,
  type JointRef,
} from './joints';
import { LANDMARK_COUNT, type PoseSource } from './pose';

const ALL = new Set(Array.from({ length: LANDMARK_COUNT }, (_, i) => i));

/**
 * MediaPipe indices each source can report. MediaPipe Pose Landmarker and ML
 * Kit Pose Detection both give the same 33 points; Apple Vision gives 17 of
 * them (appleVision.ts: no hands, heels, toes, inner/outer eyes, mouth).
 */
export const SOURCE_JOINTS: Readonly<Record<PoseSource, ReadonlySet<number>>> =
  {
    'mediapipe': ALL,
    'mlkit': ALL,
    'apple-vision': new Set(Object.values(APPLE_VISION_TO_MEDIAPIPE)),
  };

export const POSE_SOURCES: readonly PoseSource[] = [
  'mediapipe',
  'mlkit',
  'apple-vision',
];

/** MediaPipe indices a joint ref needs (both sides for a sideless joint). */
export function refIndices(ref: JointRef): number[] {
  if (ref in JOINT_INDEX) return [JOINT_INDEX[ref]!];
  if (ref === STANCE_ANKLE || ref === HIGH_ANKLE) {
    return [JOINT_INDEX.left_ankle!, JOINT_INDEX.right_ankle!];
  }
  const base = ref.startsWith('mid_') ? ref.slice(4) : ref;
  if (SIDED_JOINTS.includes(base)) {
    return [JOINT_INDEX[`left_${base}`]!, JOINT_INDEX[`right_${base}`]!];
  }
  return [];
}

/** True when the source reports every index the ref needs. */
export function refAvailable(ref: JointRef, source: PoseSource): boolean {
  const have = SOURCE_JOINTS[source];
  const idx = refIndices(ref);
  return idx.length > 0 && idx.every((i) => have.has(i));
}

const missingOf = (refs: readonly JointRef[], source: PoseSource) =>
  [...new Set(refs.filter((r) => !refAvailable(r, source)))].sort();

/** Joint refs a form rule reads directly (not through an angle). */
export function ruleJoints(rule: FormRule): JointRef[] {
  switch (rule.type) {
    case 'lineDeviation':
      return [...ruleLine(rule)];
    case 'relativeOffset':
      return rule.measure === 'distanceRatio'
        ? [...rule.numerator, ...rule.denominator]
        : [rule.from, rule.to];
    case 'landmarkMissing':
      return [...rule.landmarks];
    default:
      return [];
  }
}

/** Angle id a form rule reads, if any. */
export function ruleAngle(rule: FormRule): string | undefined {
  return 'angle' in rule ? (rule as { angle: string }).angle : undefined;
}

export type Substitution = {
  angle: string;
  replace: Record<JointRef, JointRef>;
  offset: number;
  reason: string;
};

export type SourceSupport = {
  exercise: string;
  source: PoseSource;
  /**
   * ok: measured as written; degraded: measurable with fallbacks and/or
   * some rules off; blocked: cannot be counted on this source.
   */
  status: 'ok' | 'degraded' | 'blocked';
  /** The definition to run (fallbacks applied, rules off); null if blocked. */
  def: ExerciseDef | null;
  /** Joints the source lacks that the exercise needs (blocked) or used. */
  missing: string[];
  /** Why it is blocked: what needs the missing joints (English, for logs). */
  blockedBy: string[];
  disabledRules: Array<{ id: string; missing: string[] }>;
  substitutions: Substitution[];
  /** Counter signals or views dropped because a measure is missing. */
  droppedSignals: string[];
  droppedViews: CameraView[];
};

function substitute(a: AngleDef, replace: Record<string, string>): AngleDef {
  return {
    ...a,
    points: a.points.map((p) => replace[p] ?? p),
  } as AngleDef;
}

/**
 * What `def` can measure on `source`, and the definition to run there.
 * Pure; the engine calls it when it knows the source.
 */
export function sourceSupport(
  def: ExerciseDef,
  source: PoseSource
): SourceSupport {
  const substitutions: Substitution[] = [];
  const unmeasurable = new Map<string, string[]>();
  const angles: AngleDef[] = [];
  for (const a of def.angles) {
    const miss = missingOf(a.points, source);
    if (!miss.length) {
      angles.push(a);
      continue;
    }
    const fb = a.fallback;
    if (fb) {
      const next = substitute(a, fb.replace);
      if (!missingOf(next.points, source).length) {
        angles.push({ ...next, valueOffset: fb.offset ?? 0 });
        substitutions.push({
          angle: a.id,
          replace: fb.replace,
          offset: fb.offset ?? 0,
          reason: fb.reason,
        });
        continue;
      }
    }
    unmeasurable.set(a.id, miss);
  }
  const blockedBy: string[] = [];
  const missing = new Set<string>();
  const need = (what: string, miss: readonly string[]) => {
    if (!miss.length) return;
    blockedBy.push(what);
    miss.forEach((m) => missing.add(m));
  };
  const angleMiss = (id: string) => unmeasurable.get(id) ?? [];

  for (const p of def.phases) {
    for (const c of p.when)
      need(`phase ${p.id} (${c.angle})`, angleMiss(c.angle));
  }
  need(
    'postureGate.required',
    missingOf(def.postureGate.required ?? [], source)
  );
  if (def.rom) need(`rom (${def.rom.angle})`, angleMiss(def.rom.angle));

  // Counter: drop signals on unmeasurable measures; a view with none left is
  // dropped; the main view with none left blocks the exercise.
  const droppedSignals: string[] = [];
  const droppedViews: CameraView[] = [];
  let counter = def.counter;
  if (counter) {
    const signals: typeof counter.signals = {};
    for (const [view, list] of Object.entries(counter.signals) as Array<
      [CameraView, NonNullable<(typeof counter.signals)[CameraView]>]
    >) {
      const keep = list.filter((s) => {
        // R11 (ADR-0011): a start posture in body units needs the unit's
        // joints too; without them the signal would count from any rest
        // (lying down), so it is dropped like an unmeasurable one.
        const unitMiss = s.start
          ? missingOf(bodyUnitJoints(s.start.unit), source)
          : [];
        // R19 (ADR-0030): so does a hip drop in body units, and the hips.
        const dropMiss = s.hipDrop
          ? missingOf([...bodyUnitJoints(s.hipDrop.unit), 'hip'], source)
          : [];
        const miss = [...angleMiss(s.measure), ...unitMiss, ...dropMiss];
        if (miss.length) {
          droppedSignals.push(
            unitMiss.length
              ? `${view}:${s.measure} (start ${s.start!.unit})`
              : dropMiss.length
                ? `${view}:${s.measure} (hipDrop ${s.hipDrop!.unit})`
                : `${view}:${s.measure}`
          );
          miss.forEach((m) => missing.add(m));
        }
        return !miss.length;
      });
      if (keep.length) signals[view] = keep;
      else droppedViews.push(view);
    }
    if (!signals[def.camera.view]) {
      blockedBy.push(`counter.signals.${def.camera.view}`);
    }
    const peakLimits = counter.peakLimits?.filter(
      (c) => !angleMiss(c.angle).length
    );
    counter = { ...counter, signals, peakLimits };
  }

  const disabledRules: SourceSupport['disabledRules'] = [];
  const formRules = def.formRules.filter((r) => {
    const id = ruleAngle(r);
    const miss = [
      ...(id ? angleMiss(id) : []),
      ...missingOf(ruleJoints(r), source),
    ];
    if (miss.length) {
      disabledRules.push({ id: r.id, missing: [...new Set(miss)].sort() });
      return false;
    }
    return true;
  });

  // requiresLandmarks: a missing joint still read by what remains blocks.
  const stillRead = new Set<string>([
    ...angles.flatMap((a) => a.points),
    ...formRules.flatMap(ruleJoints),
    ...(def.postureGate.required ?? []),
  ]);
  for (const r of missingOf(def.requiresLandmarks, source)) {
    if (stillRead.has(r)) need(`requiresLandmarks (${r})`, [r]);
  }

  const blocked = blockedBy.length > 0;
  const changed =
    substitutions.length > 0 ||
    disabledRules.length > 0 ||
    droppedSignals.length > 0;
  const altViews = def.camera.altViews?.filter(
    (v) => !droppedViews.includes(v)
  );
  return {
    exercise: def.id,
    source,
    status: blocked ? 'blocked' : changed ? 'degraded' : 'ok',
    def: blocked
      ? null
      : {
          ...def,
          angles,
          formRules,
          counter,
          camera: { ...def.camera, altViews },
        },
    missing: [...missing].sort(),
    blockedBy,
    disabledRules,
    substitutions,
    droppedSignals,
    droppedViews,
  };
}

/** Thrown by the engine when an exercise cannot run on the source. */
export class ExerciseBlockedError extends Error {
  constructor(readonly support: SourceSupport) {
    super(
      `${support.exercise} cannot run on ${support.source}: missing ${support.missing.join(', ')} (${support.blockedBy.join('; ')})`
    );
    this.name = 'ExerciseBlockedError';
  }
}
