/**
 * ExerciseDef: data-driven exercise description (docs/SPEC.md §5).
 * The JSON files in content/exercises follow content/schema/exercise.schema.json,
 * which mirrors these types; `checkExerciseDef` adds cross-reference checks.
 */
import type { BodyUnit } from './bodyUnits';
import type { JointRef } from './joints';

export type Severity = 'info' | 'warn' | 'danger';
export type ExerciseMode = 'rep' | 'hold';
export type CameraView = 'side' | 'front';
export type RepCountAt = 'cycleEnd' | 'peak';
/**
 * Which side sideless joints are measured on: the best visible side, a fixed
 * side, or both sides combined (mean, or the smaller/larger of the two angles,
 * e.g. `min` = the more bent knee in a lunge). The pooled `sym` choice of
 * R14 was measured and not adopted (ADR-0018); it is no longer in the core.
 */
export type SideChoice = 'best' | 'left' | 'right' | 'mean' | 'min' | 'max';

/** Every side choice, for validation. */
export const SIDE_CHOICES: readonly SideChoice[] = [
  'best',
  'left',
  'right',
  'mean',
  'min',
  'max',
];

export type PostureFamily =
  | 'standingUpright'
  | 'horizontalProne'
  | 'supine'
  | 'seated'
  | 'sidePlank'
  | 'inverted'
  | 'kneeling'
  | 'none';

export type LocalizedText = { vi: string; en: string };

/**
 * A measured value (ADR-0004 §1):
 * - `joint`: interior angle at points[1], degrees;
 * - `tilt`: angle of segment points[0]→points[1] to an axis, degrees;
 * - `tiltDiff`: tilt of points[0]→points[1] minus tilt of points[2]→points[3]
 *   (e.g. torso lean minus shin lean), degrees;
 * - `height`: vertical distance points[0].y − points[1].y (image units, > 0
 *   when points[1] is higher), e.g. ankle → hip;
 * - `clearance`: height of points[0] above the floor line from the lower of
 *   points[1]/points[2] (the support: elbow or wrist) to points[3] (the foot),
 *   divided by the length of that line.
 */
/**
 * A replacement point for sources that lack a joint (R09, sources.ts): when
 * the source does not report a replaced joint, the measure reads the other
 * one and adds `offset` so that thresholds keep their meaning. `reason` states
 * the geometry that makes the swap valid.
 */
export type AngleFallback = {
  replace: Record<JointRef, JointRef>;
  offset?: number;
  reason: string;
};

type AngleExtras = {
  fallback?: AngleFallback;
  /** Set by sourceSupport when a fallback is in use; not authored. */
  valueOffset?: number;
};

export type AngleDef = AngleExtras &
  (
    | {
        id: string;
        kind?: 'joint';
        points: [JointRef, JointRef, JointRef];
        side?: SideChoice;
      }
    | {
        id: string;
        kind: 'tilt';
        points: [JointRef, JointRef];
        reference: 'vertical' | 'horizontal';
        side?: SideChoice;
      }
    | {
        id: string;
        kind: 'tiltDiff';
        points: [JointRef, JointRef, JointRef, JointRef];
        reference: 'vertical' | 'horizontal';
        side?: SideChoice;
      }
    | {
        id: string;
        kind: 'height';
        points: [JointRef, JointRef];
        side?: SideChoice;
      }
    | {
        id: string;
        kind: 'clearance';
        points: [JointRef, JointRef, JointRef, JointRef];
        side?: SideChoice;
      }
  );

export type AngleKind = NonNullable<AngleDef['kind']>;

/**
 * One progress signal of the rep counter v2 (ADR-0004 §1–3). `direction` goes
 * from the rest pose to the peak of the movement.
 */
export type CounterSignal = {
  /** Id of an entry in `angles`. */
  measure: string;
  direction: 'decrease' | 'increase';
  /**
   * `absolute`: amplitudes in the measure's own unit; `rest`: as a fraction of
   * the value at rest (for heights, independent of the distance to the phone).
   */
  scale?: 'absolute' | 'rest';
  /** Smallest rest→peak excursion that counts as a rep (same unit as scale). */
  minAmplitude: number;
  /**
   * Absolute target used to grade the rep (not to count it). With
   * `scale: rest` the values are fractions of the rest value (start = 1).
   */
  rom?: { start: number; target: number; minPct: number };
  /**
   * Start posture in body units (R11, ADR-0011): the signal's rest value
   * (its own unit, before `scale`) divided by the person's body unit, as
   * estimated in session (bodyUnits.ts), must lie in [min, max] for a cycle
   * to be held as evidence that a set starts. Only for `height` measures,
   * whose unit is the image length body units are measured in.
   */
  start?: StartPose;
  /**
   * The hips really go down (R19, ADR-0030): a cycle is a rep only if the
   * mid-hip travelled down, since the cycle left rest, at least `min` of
   * the person's body unit (bodyUnits.ts). Asked of every cycle, before and
   * after the set opens. A lifted foot shortens a hip-above-ankle height
   * like a squat does, with the hips where they were.
   */
  hipDrop?: HipDrop;
};

/** See CounterSignal.hipDrop. */
export type HipDrop = {
  unit: BodyUnit;
  /** Smallest hip drop of a rep, in body units. */
  min: number;
  /** The physics of the movement that the bound expresses. */
  reason: string;
  /** How the bound was chosen (rule, data, commit). */
  chosen?: string;
};

/** See CounterSignal.start. */
export type StartPose = {
  unit: BodyUnit;
  min?: number;
  max?: number;
  /** The physics of the start posture that the bounds express. */
  reason: string;
  /** How the bounds were chosen (rule, data, commit). */
  chosen?: string;
};

export type CounterDef = {
  /** Ordered signals per camera view; the first measurable one is used. */
  signals: Partial<Record<CameraView, CounterSignal[]>>;
  /**
   * Exercises done in place (R06): a cycle whose start and end hip positions
   * are more than this many torso lengths apart is a step, not a rep, and is
   * not counted (walking bends the knees like a shallow squat).
   */
  maxHipDrift?: number;
  /**
   * Bounds a rep never leaves (R06, ADR-0004 §8). A cycle that stays outside
   * one of them for the posture gate's `okAfterMs` is a different movement
   * and is dropped, e.g. squat torso tilt beyond 75°: bending over to pick
   * something up, not a squat.
   */
  peakLimits?: AngleCondition[];
};

/** Inclusive bounds on a measured angle (degrees). */
export type AngleCondition = { angle: string; min?: number; max?: number };

export type PhaseDef = { id: string; when: AngleCondition[] };

type RuleBase = {
  /** `<exercise>.<fault>`. */
  id: string;
  severity: Severity;
  /** Concept key for cues and Coach Brain (content/exercises/_cues.json). */
  cueConcept: string;
  /** Only evaluated in these phases (default: always while in posture). */
  phases?: string[];
  /**
   * With `phases`: require the frame's angles to be inside the phase zone,
   * not only the last accepted phase (which persists while moving between
   * zones). For checks that only make sense at a held position.
   */
  inZone?: boolean;
  /**
   * Only judged while these conditions hold; a measure that is not known
   * speaks for the rule. For a fault that means something only in part of
   * the position, e.g. a plank's hips while the knees are off the floor
   * (R23): a phase cannot say so, as its bounds also end a hold. A line
   * rule can say what to read instead while they are broken (`restsAt`).
   */
  when?: AngleCondition[];
  /** Only evaluated when the detected camera view matches. */
  view?: CameraView;
  /** Violation must last this long before it counts (default 200 ms). */
  minDurationMs?: number;
  /** Minimum time between two FORM_FAULT events of this rule (default 3000). */
  cooldownMs?: number;
  /**
   * False: recorded in the rep and the session log, never spoken or shown
   * (`announce` is always false). For faults docs/FAULT_TAXONOMY.md marks
   * as not measurable or not reliable enough with one 2D camera (R06).
   */
  speak?: boolean;
};

export type AngleRangeRule = RuleBase & {
  type: 'angleRange';
  angle: string;
  min?: number;
  max?: number;
};

export type LineDeviationRule = RuleBase & {
  type: 'lineDeviation';
  /** [end, middle, end], e.g. shoulder–hip–ankle. */
  points: [JointRef, JointRef, JointRef];
  side?: SideChoice;
  maxDeg: number;
  /** Which side of the line counts: middle point below/above the line. */
  direction?: 'below' | 'above' | 'any';
  /**
   * A joint between the middle and the last point. The last point stands for
   * the limb only while the limb is straight: bent by more than `overDeg`
   * here (a push-up on the knees), the line ends at this joint instead. The
   * angle measured stays the same one, e.g. trunk against thigh. R23.
   */
  bentAt?: { joint: JointRef; overDeg: number };
  /**
   * A joint between the middle and the last point that can come to rest on
   * the floor (a plank's knee), which the rule's `when` being broken tells.
   * The rule is then not switched off (R23): a knee near the floor is also
   * what hips sunk to the floor look like. Straight from the first point to
   * this joint, within `straightDeg` on the rule's side, the person holds
   * the easier form on that joint and the fault is over. Bent more than
   * that, the middle has sunk although the joint is down: the rule's own
   * line stands, with its own value and limit, so a fault that began with
   * the joint up goes on and its time is not started anew. `phases`: asked
   * only in these (last accepted) phases; in any other one nobody can tell,
   * as a person lying down before the start looks the same, and the rule is
   * not measured.
   */
  restsAt?: { joint: JointRef; straightDeg: number; phases?: string[] };
};

export type RelativeOffsetRule = RuleBase & {
  type: 'relativeOffset';
  side?: SideChoice;
  min?: number;
  max?: number;
  /**
   * `rest`: compare with the value measured in the person's own rest pose
   * (counter at rest and still, ADR-0004 §5); the rule is off until that
   * baseline exists. Bounds then apply to (value − baseline).
   */
  baseline?: 'rest';
} & (
    | {
        measure?: 'offset';
        from: JointRef;
        to: JointRef;
        /** `forward` = x axis oriented in the direction the person faces. */
        axis: 'x' | 'y' | 'forward';
        normalizeBy?: 'torso' | 'shoulderWidth' | 'hipWidth' | 'none';
      }
    | {
        measure: 'distanceRatio';
        numerator: [JointRef, JointRef];
        denominator: [JointRef, JointRef];
      }
  );

export type SymmetryDiffRule = RuleBase & {
  type: 'symmetryDiff';
  /** A joint angle defined with sideless points; compared left vs right. */
  angle: string;
  maxDiffDeg: number;
};

export type VelocityRule = RuleBase & {
  type: 'velocity';
  angle: string;
  maxDegPerSec: number;
};

export type LandmarkMissingRule = RuleBase & {
  type: 'landmarkMissing';
  landmarks: JointRef[];
  minVisibility?: number;
  side?: SideChoice;
};

export type FormRule =
  | AngleRangeRule
  | LineDeviationRule
  | RelativeOffsetRule
  | SymmetryDiffRule
  | VelocityRule
  | LandmarkMissingRule;

export type FormRuleType = FormRule['type'];

export const FORM_RULE_TYPES: readonly FormRuleType[] = [
  'angleRange',
  'lineDeviation',
  'relativeOffset',
  'symmetryDiff',
  'velocity',
  'landmarkMissing',
];

export type PostureGateDef = {
  family: PostureFamily;
  /** Visibility needed for a joint to count as seen (0..1). */
  minVisibility: number;
  /** Joints that must be visible (sideless refs: on the best side). */
  required?: JointRef[];
  /** Posture must fail this long before POSTURE_LOST (default 1000 ms). */
  lostAfterMs?: number;
  /** Posture must pass this long before POSTURE_OK (default 300 ms). */
  okAfterMs?: number;
};

export type RomDef = {
  angle: string;
  /** Angle at the start/top of the movement. */
  start: number;
  /** Angle at full range. */
  target: number;
  /** Below this percentage the rep counts as partial (insufficient ROM). */
  minPct: number;
};

export type TempoDef = {
  /** Faster reps are ignored as noise. */
  minRepMs: number;
  /** Slower reps are still counted but flagged. */
  maxRepMs?: number;
  /** Phase must be stable this long before it is accepted (default 100). */
  minPhaseMs?: number;
};

export type HoldDef = {
  /** Out-of-position shorter than this does not break the hold (default 700). */
  graceMs?: number;
};

export type Reference = { title: string; url: string; org?: string };

/**
 * How the stance leg of a knee report is found (ADR-0025): `stillest` (the
 * default, R16 second pass) is the leg whose ankle moves least; `higherAnkle`
 * (R16 third pass) is, in each frame, the hip–knee–ankle chain of the higher
 * ankle, matched by position, for tasks whose free foot never rises above the
 * stance foot (step-down).
 */
export type KneeStanceRule = 'stillest' | 'higherAnkle';

export type KneeReportDef = {
  /** Single-leg task: FPPA is measured from a front view. */
  fppa: boolean;
  /** Stance-leg rule; `stillest` when absent. */
  stance?: KneeStanceRule;
};

export type ExerciseDef = {
  id: string;
  name: LocalizedText;
  /**
   * `v1` = in docs/EXERCISE_CATALOG.md; `beta` = offered as "Thử nghiệm"
   * (experimental, with a measurement note; ADR-0025); `hidden` = kept but
   * not offered.
   */
  catalog: 'v1' | 'beta' | 'hidden';
  category:
    | 'warmup'
    | 'cardio'
    | 'lower'
    | 'upper'
    | 'core'
    | 'posture'
    | 'stretch'
    | 'yoga';
  level: 'beginner' | 'intermediate' | 'advanced';
  equipment: Array<
    'none' | 'chair' | 'wall' | 'bottle' | 'table' | 'bar' | 'step'
  >;
  muscles: { primary: string[]; secondary: string[] };
  mode: ExerciseMode;
  camera: {
    view: CameraView;
    /** Other views that also work (no VIEW_MISMATCH), e.g. squat from front. */
    altViews?: CameraView[];
    distanceM: number;
    phoneHeight: 'floor' | 'waist';
    orientation: 'portrait' | 'landscape';
  };
  postureGate: PostureGateDef;
  angles: AngleDef[];
  phases: PhaseDef[];
  /** Phase ids that make one rep, e.g. ["up","down","up"]. Empty for holds. */
  repSequence: string[];
  /**
   * When REP_DONE fires (default `cycleEnd`): at the end of the cycle, or when
   * the peak phase (`repSequence[1]`) is reached, e.g. shoulder press counted
   * at lockout. With `peak` the next rep still needs the way back.
   */
  countAt?: RepCountAt;
  /**
   * Rep counter v2 (ADR-0004). Without it the R03 counter is used (absolute
   * phases + repSequence). With it, `repSequence[0]`/`[1]` name the rest and
   * peak phases for rules, and `rom` is replaced by each signal's `rom`.
   */
  counter?: CounterDef;
  formRules: FormRule[];
  rom?: RomDef;
  tempo: TempoDef;
  hold?: HoldDef;
  defaults: { sets: number; reps?: number; holdSec?: number; restSec: number };
  progressions: { easier: string[]; harder: string[] };
  avoidIf: string[];
  references: Reference[];
  demoClip: string | null;
  requiresLandmarks: JointRef[];
  /**
   * Per-rep knee measurements in the set summary (ADR-0025, knee.ts):
   * knee flexion from a side view, and with `fppa` the frontal plane
   * projection angle from a front view (single-leg tasks only). Absent: no
   * knee report.
   */
  kneeReport?: KneeReportDef;
  /** Where the definition came from (upstream config file, licence). */
  source?: { upstream?: string; license?: string; notes?: string };
};
