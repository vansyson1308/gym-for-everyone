/**
 * ExerciseDef: data-driven exercise description (docs/SPEC.md §5).
 * The JSON files in content/exercises follow content/schema/exercise.schema.json,
 * which mirrors these types; `checkExerciseDef` adds cross-reference checks.
 */
import type { JointRef } from './joints';

export type Severity = 'info' | 'warn' | 'danger';
export type ExerciseMode = 'rep' | 'hold';
export type CameraView = 'side' | 'front';
export type RepCountAt = 'cycleEnd' | 'peak';
/**
 * Which side sideless joints are measured on: the best visible side, a fixed
 * side, or both sides combined (mean, or the smaller/larger of the two angles,
 * e.g. `min` = the more bent knee in a lunge).
 */
export type SideChoice = 'best' | 'left' | 'right' | 'mean' | 'min' | 'max';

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

/** A measured value: joint angle (3 points) or tilt of a segment (2 points). */
export type AngleDef =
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
  /** Only evaluated when the detected camera view matches. */
  view?: CameraView;
  /** Violation must last this long before it counts (default 200 ms). */
  minDurationMs?: number;
  /** Minimum time between two FORM_FAULT events of this rule (default 3000). */
  cooldownMs?: number;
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
};

export type RelativeOffsetRule = RuleBase & {
  type: 'relativeOffset';
  side?: SideChoice;
  min?: number;
  max?: number;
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

export type ExerciseDef = {
  id: string;
  name: LocalizedText;
  /** `v1` = in docs/EXERCISE_CATALOG.md; `hidden` = kept but not offered. */
  catalog: 'v1' | 'hidden';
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
  equipment: Array<'none' | 'chair' | 'wall' | 'bottle' | 'table' | 'bar'>;
  muscles: { primary: string[]; secondary: string[] };
  mode: ExerciseMode;
  camera: {
    view: CameraView;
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
  /** Where the definition came from (upstream config file, licence). */
  source?: { upstream?: string; license?: string; notes?: string };
};
