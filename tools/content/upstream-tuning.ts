/**
 * Hand-tuned movement data for the 22 v1 exercises. The upstream configs used
 * one hard-coded side, angle bounds in distorted normalized coordinates and
 * several rules that could not detect the fault they named; v1 exercises are
 * rewritten here with the TS core rule types. Hidden exercises are converted
 * mechanically (convert-upstream.ts) and are not offered in the app.
 */
import type { ExerciseDef, FormRule } from '@gfe/core';

export type Tuning = Pick<
  ExerciseDef,
  'angles' | 'phases' | 'repSequence' | 'formRules'
> &
  Partial<Pick<ExerciseDef, 'rom' | 'tempo' | 'hold'>> & {
    defaults: ExerciseDef['defaults'];
    /** Joints the posture gate needs (default: joints of the angles). */
    required?: string[];
    minVisibility?: number;
    /** What changed compared with the upstream config. */
    changes: string;
  };

const torsoTilt = {
  id: 'torsoTilt',
  kind: 'tilt' as const,
  points: ['mid_hip', 'mid_shoulder'] as [string, string],
  reference: 'vertical' as const,
};

const sideTorsoTilt = {
  id: 'torsoTilt',
  kind: 'tilt' as const,
  points: ['hip', 'shoulder'] as [string, string],
  reference: 'vertical' as const,
};

const rule = <T extends FormRule>(r: T): T => r;

export const TUNING: Record<string, Tuning> = {
  'knee-raise': {
    angles: [
      { id: 'hip', points: ['shoulder', 'hip', 'knee'], side: 'min' },
      sideTorsoTilt,
    ],
    phases: [
      { id: 'down', when: [{ angle: 'hip', min: 155 }] },
      { id: 'up', when: [{ angle: 'hip', max: 115 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'knee-raise.torsoLean',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 20,
        severity: 'warn',
        cueConcept: 'torso-upright',
      }),
    ],
    rom: { angle: 'hip', start: 175, target: 90, minPct: 75 },
    tempo: { minRepMs: 600 },
    defaults: { sets: 2, reps: 12, restSec: 30 },
    changes:
      'Hip angle uses the more bent side (legs alternate); lean measured as torso tilt instead of shoulder-hip-ankle.',
  },
  'hip-abduction': {
    angles: [
      {
        id: 'legTilt',
        kind: 'tilt',
        points: ['hip', 'knee'],
        reference: 'vertical',
        side: 'max',
      },
      torsoTilt,
    ],
    phases: [
      { id: 'down', when: [{ angle: 'legTilt', max: 12 }] },
      { id: 'up', when: [{ angle: 'legTilt', min: 25 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'hip-abduction.torsoTilt',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 15,
        severity: 'warn',
        cueConcept: 'torso-upright',
        phases: ['up'],
      }),
    ],
    rom: { angle: 'legTilt', start: 3, target: 35, minPct: 70 },
    tempo: { minRepMs: 600 },
    defaults: { sets: 2, reps: 12, restSec: 30 },
    changes:
      'Upstream knee-hip-hip angle could not reach its own phase bounds; leg abduction is now the thigh tilt from vertical (larger side). Standing-knee rule replaced by a torso tilt rule.',
  },
  'overarm-reach': {
    angles: [
      { id: 'armRaise', points: ['hip', 'shoulder', 'wrist'], side: 'mean' },
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'], side: 'mean' },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'armRaise', max: 40 }] },
      { id: 'up', when: [{ angle: 'armRaise', min: 150 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'overarm-reach.elbowsBending',
        type: 'angleRange',
        angle: 'elbow',
        min: 150,
        severity: 'info',
        cueConcept: 'arms-long',
        phases: ['up'],
      }),
    ],
    rom: { angle: 'armRaise', start: 15, target: 170, minPct: 80 },
    tempo: { minRepMs: 700 },
    defaults: { sets: 2, reps: 10, restSec: 30 },
    changes:
      'Both arms averaged; bent-elbow rule only at the top and lowered to info.',
  },
  'squat': {
    angles: [
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
      { id: 'hip', points: ['shoulder', 'hip', 'knee'] },
      sideTorsoTilt,
    ],
    phases: [
      { id: 'up', when: [{ angle: 'knee', min: 155 }] },
      { id: 'down', when: [{ angle: 'knee', max: 120 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'squat.torsoLean',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 50,
        severity: 'warn',
        cueConcept: 'chest-up',
        phases: ['down'],
      }),
      rule({
        id: 'squat.kneesCaving',
        type: 'relativeOffset',
        measure: 'distanceRatio',
        numerator: ['left_knee', 'right_knee'],
        denominator: ['left_ankle', 'right_ankle'],
        min: 0.8,
        view: 'front',
        phases: ['down'],
        severity: 'warn',
        cueConcept: 'knees-out',
      }),
      rule({
        id: 'squat.heelsLifting',
        type: 'relativeOffset',
        from: 'foot_index',
        to: 'heel',
        axis: 'y',
        normalizeBy: 'torso',
        min: -0.08,
        view: 'side',
        severity: 'info',
        cueConcept: 'heels-down',
      }),
    ],
    rom: { angle: 'knee', start: 175, target: 90, minPct: 80 },
    tempo: { minRepMs: 800 },
    defaults: { sets: 3, reps: 10, restSec: 60 },
    changes:
      'Side view first (depth is measured in the knee plane); best visible side; "kneesCaving" is now a knee/ankle width ratio checked when facing the camera; forward lean is torso tilt at the bottom; added heel lift (info). Shallow reps (knee 105-120) count as partial range of motion.',
  },
  'sumo-squat': {
    angles: [
      { id: 'knee', points: ['hip', 'knee', 'ankle'], side: 'mean' },
      torsoTilt,
    ],
    phases: [
      { id: 'up', when: [{ angle: 'knee', min: 155 }] },
      { id: 'down', when: [{ angle: 'knee', max: 120 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'sumo-squat.kneesCaving',
        type: 'relativeOffset',
        measure: 'distanceRatio',
        numerator: ['left_knee', 'right_knee'],
        denominator: ['left_ankle', 'right_ankle'],
        min: 0.85,
        view: 'front',
        phases: ['down'],
        severity: 'warn',
        cueConcept: 'knees-out',
      }),
      rule({
        id: 'sumo-squat.torsoLean',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 20,
        severity: 'warn',
        cueConcept: 'torso-upright',
      }),
    ],
    rom: { angle: 'knee', start: 175, target: 95, minPct: 80 },
    tempo: { minRepMs: 800 },
    defaults: { sets: 3, reps: 10, restSec: 60 },
    changes:
      'Both knees averaged; knee tracking checked as knee/ankle width ratio; hip-angle lean replaced by torso tilt (front view shows sideways lean).',
  },
  'lunge': {
    angles: [
      { id: 'knee', points: ['hip', 'knee', 'ankle'], side: 'min' },
      sideTorsoTilt,
    ],
    phases: [
      { id: 'up', when: [{ angle: 'knee', min: 155 }] },
      { id: 'down', when: [{ angle: 'knee', max: 115 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'lunge.torsoLean',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 25,
        severity: 'warn',
        cueConcept: 'torso-upright',
      }),
    ],
    rom: { angle: 'knee', start: 175, target: 90, minPct: 80 },
    tempo: { minRepMs: 900 },
    defaults: { sets: 3, reps: 8, restSec: 60 },
    changes:
      'Legs alternate, so the more bent knee drives the phases; "kneeOverToe" removed (not a fault in current guidance, see catalog); lean measured as torso tilt.',
  },
  'side-lunge': {
    angles: [
      { id: 'bentKnee', points: ['hip', 'knee', 'ankle'], side: 'min' },
      { id: 'straightKnee', points: ['hip', 'knee', 'ankle'], side: 'max' },
    ],
    phases: [
      { id: 'up', when: [{ angle: 'bentKnee', min: 155 }] },
      { id: 'down', when: [{ angle: 'bentKnee', max: 120 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'side-lunge.straightLegBending',
        type: 'angleRange',
        angle: 'straightKnee',
        min: 150,
        severity: 'warn',
        cueConcept: 'straight-leg',
        phases: ['down'],
      }),
    ],
    rom: { angle: 'bentKnee', start: 175, target: 95, minPct: 80 },
    tempo: { minRepMs: 900 },
    defaults: { sets: 3, reps: 8, restSec: 60 },
    changes:
      'Bent and straight leg found per frame (either side); forward-lean rule removed (a hip hinge is part of the movement and the front view cannot measure it).',
  },
  'glute-bridge': {
    angles: [{ id: 'hip', points: ['shoulder', 'hip', 'knee'] }],
    phases: [
      { id: 'down', when: [{ angle: 'hip', max: 135 }] },
      { id: 'up', when: [{ angle: 'hip', min: 155 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [],
    rom: { angle: 'hip', start: 115, target: 170, minPct: 75 },
    tempo: { minRepMs: 900 },
    defaults: { sets: 3, reps: 12, restSec: 45 },
    changes:
      'Upstream "hipsNotHigh" repeated the top phase threshold (now range of motion) and "kneesTooWide" measured knee flexion, so both were removed.',
  },
  'calf-raise': {
    angles: [
      { id: 'ankle', points: ['knee', 'ankle', 'foot_index'] },
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'ankle', max: 100 }] },
      { id: 'up', when: [{ angle: 'ankle', min: 112 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'calf-raise.kneesBending',
        type: 'angleRange',
        angle: 'knee',
        min: 160,
        severity: 'info',
        cueConcept: 'legs-straight',
      }),
      rule({
        id: 'calf-raise.bouncing',
        type: 'velocity',
        angle: 'ankle',
        maxDegPerSec: 250,
        severity: 'info',
        cueConcept: 'slow-down',
      }),
    ],
    rom: { angle: 'ankle', start: 90, target: 125, minPct: 70 },
    tempo: { minRepMs: 700 },
    defaults: { sets: 3, reps: 15, restSec: 45 },
    changes:
      'Side view; added a speed rule for bouncing; bent knees lowered to info.',
  },
  'wall-sit': {
    angles: [{ id: 'knee', points: ['hip', 'knee', 'ankle'] }, sideTorsoTilt],
    phases: [{ id: 'hold', when: [{ angle: 'knee', min: 70, max: 125 }] }],
    repSequence: [],
    formRules: [
      rule({
        id: 'wall-sit.tooHigh',
        type: 'angleRange',
        angle: 'knee',
        max: 110,
        severity: 'info',
        cueConcept: 'sit-lower',
        minDurationMs: 1000,
      }),
      rule({
        id: 'wall-sit.leaningForward',
        type: 'angleRange',
        angle: 'torsoTilt',
        max: 25,
        severity: 'warn',
        cueConcept: 'back-to-wall',
      }),
    ],
    hold: { graceMs: 1000 },
    defaults: { sets: 3, holdSec: 30, restSec: 45 },
    changes:
      'Hold window widened (beginners); "tooHigh" is a separate info cue; hip-angle lean replaced by torso tilt.',
  },
  'pushup': {
    angles: [{ id: 'elbow', points: ['shoulder', 'elbow', 'wrist'] }],
    phases: [
      { id: 'up', when: [{ angle: 'elbow', min: 150 }] },
      { id: 'down', when: [{ angle: 'elbow', max: 110 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'pushup.hipSag',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 15,
        direction: 'below',
        severity: 'warn',
        cueConcept: 'hips-up',
      }),
      rule({
        id: 'pushup.hipPike',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 20,
        direction: 'above',
        severity: 'warn',
        cueConcept: 'hips-down',
      }),
    ],
    rom: { angle: 'elbow', start: 170, target: 80, minPct: 75 },
    tempo: { minRepMs: 800 },
    defaults: { sets: 3, reps: 8, restSec: 60 },
    required: ['shoulder', 'elbow', 'wrist', 'hip', 'ankle'],
    changes:
      'Side view with the phone on the floor; visibility 0.3 instead of 0.1; added sagging and piking hip rules (upstream had none).',
  },
  'tricep-dip': {
    angles: [{ id: 'elbow', points: ['shoulder', 'elbow', 'wrist'] }],
    phases: [
      { id: 'up', when: [{ angle: 'elbow', min: 150 }] },
      { id: 'down', when: [{ angle: 'elbow', max: 105 }] },
    ],
    repSequence: ['up', 'down', 'up'],
    formRules: [
      rule({
        id: 'tricep-dip.goingTooDeep',
        type: 'angleRange',
        angle: 'elbow',
        min: 60,
        severity: 'warn',
        cueConcept: 'not-too-deep',
      }),
    ],
    rom: { angle: 'elbow', start: 170, target: 90, minPct: 80 },
    tempo: { minRepMs: 800 },
    defaults: { sets: 3, reps: 8, restSec: 60 },
    changes: 'Upstream "error" severity mapped to warn.',
  },
  'lateral-raise': {
    angles: [
      { id: 'armRaise', points: ['hip', 'shoulder', 'wrist'], side: 'mean' },
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'], side: 'mean' },
      { id: 'armRaiseSides', points: ['hip', 'shoulder', 'wrist'] },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'armRaise', max: 35 }] },
      { id: 'up', when: [{ angle: 'armRaise', min: 70 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'lateral-raise.tooHigh',
        type: 'angleRange',
        angle: 'armRaise',
        max: 115,
        severity: 'info',
        cueConcept: 'shoulder-height',
      }),
      rule({
        id: 'lateral-raise.elbowBending',
        type: 'angleRange',
        angle: 'elbow',
        min: 140,
        severity: 'info',
        cueConcept: 'arms-long',
      }),
      rule({
        id: 'lateral-raise.uneven',
        type: 'symmetryDiff',
        angle: 'armRaiseSides',
        maxDiffDeg: 20,
        severity: 'warn',
        cueConcept: 'even-arms',
        phases: ['up'],
      }),
    ],
    rom: { angle: 'armRaise', start: 15, target: 90, minPct: 80 },
    tempo: { minRepMs: 900 },
    defaults: { sets: 3, reps: 12, restSec: 45 },
    changes:
      'Both arms averaged; added a left/right symmetry rule; bent elbows lowered to info.',
  },
  'shoulder-press': {
    angles: [
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'], side: 'mean' },
      { id: 'elbowSides', points: ['shoulder', 'elbow', 'wrist'] },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'elbow', max: 105 }] },
      { id: 'up', when: [{ angle: 'elbow', min: 150 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'shoulder-press.uneven',
        type: 'symmetryDiff',
        angle: 'elbowSides',
        maxDiffDeg: 25,
        severity: 'warn',
        cueConcept: 'even-arms',
      }),
    ],
    rom: { angle: 'elbow', start: 90, target: 170, minPct: 80 },
    tempo: { minRepMs: 900 },
    defaults: { sets: 3, reps: 10, restSec: 45 },
    changes:
      'Upstream rep sequence had no "down" start in its phases order; "backArch" removed (a front view cannot see it); added symmetry.',
  },
  'plank': {
    angles: [{ id: 'body', points: ['shoulder', 'hip', 'ankle'] }],
    phases: [{ id: 'hold', when: [{ angle: 'body', min: 145 }] }],
    repSequence: [],
    formRules: [
      rule({
        id: 'plank.hipSag',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 12,
        direction: 'below',
        severity: 'warn',
        cueConcept: 'hips-up',
      }),
      rule({
        id: 'plank.hipSagSevere',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 25,
        direction: 'below',
        severity: 'danger',
        cueConcept: 'hips-up-now',
        minDurationMs: 2000,
      }),
      rule({
        id: 'plank.hipPike',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 20,
        direction: 'above',
        severity: 'warn',
        cueConcept: 'hips-down',
      }),
    ],
    hold: { graceMs: 700 },
    defaults: { sets: 3, holdSec: 30, restSec: 45 },
    required: ['shoulder', 'hip', 'ankle'],
    changes:
      'Upstream hipSag and hipPike had identical ranges (could not tell them apart); now signed line deviation; a long, deep sag is a danger fault (catalog).',
  },
  'side-plank': {
    angles: [{ id: 'body', points: ['shoulder', 'hip', 'ankle'] }],
    phases: [{ id: 'hold', when: [{ angle: 'body', min: 145 }] }],
    repSequence: [],
    formRules: [
      rule({
        id: 'side-plank.hipSag',
        type: 'lineDeviation',
        points: ['shoulder', 'hip', 'ankle'],
        maxDeg: 15,
        direction: 'below',
        severity: 'warn',
        cueConcept: 'hips-up',
      }),
    ],
    hold: { graceMs: 700 },
    defaults: { sets: 2, holdSec: 20, restSec: 45 },
    changes:
      'Upstream "hipDrop" duplicated the hold phase; now a line deviation rule.',
  },
  'situp': {
    angles: [{ id: 'hip', points: ['shoulder', 'hip', 'knee'] }],
    phases: [
      { id: 'down', when: [{ angle: 'hip', min: 125 }] },
      { id: 'up', when: [{ angle: 'hip', max: 90 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'situp.jerking',
        type: 'velocity',
        angle: 'hip',
        maxDegPerSec: 300,
        severity: 'info',
        cueConcept: 'slow-down',
      }),
    ],
    rom: { angle: 'hip', start: 140, target: 70, minPct: 70 },
    tempo: { minRepMs: 1000 },
    defaults: { sets: 3, reps: 10, restSec: 45 },
    changes:
      '"neckStrain" measured the hip angle and was removed; jerking up is approximated by a speed rule (info).',
  },
  'leg-raise': {
    angles: [
      { id: 'hip', points: ['shoulder', 'hip', 'ankle'] },
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'hip', min: 150 }] },
      { id: 'up', when: [{ angle: 'hip', max: 115 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'leg-raise.kneesBending',
        type: 'angleRange',
        angle: 'knee',
        min: 145,
        severity: 'info',
        cueConcept: 'legs-straight',
      }),
      rule({
        id: 'leg-raise.dropping',
        type: 'velocity',
        angle: 'hip',
        maxDegPerSec: 250,
        severity: 'warn',
        cueConcept: 'lower-slowly',
      }),
    ],
    rom: { angle: 'hip', start: 175, target: 95, minPct: 75 },
    tempo: { minRepMs: 1200 },
    defaults: { sets: 3, reps: 10, restSec: 45 },
    changes:
      '"lowerBackLifting" measured the hip angle and was removed; swinging is a speed rule.',
  },
  'v-up': {
    angles: [
      { id: 'fold', points: ['wrist', 'hip', 'ankle'] },
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ],
    phases: [
      { id: 'down', when: [{ angle: 'fold', min: 145 }] },
      { id: 'up', when: [{ angle: 'fold', max: 85 }] },
    ],
    repSequence: ['down', 'up', 'down'],
    formRules: [
      rule({
        id: 'v-up.kneesBending',
        type: 'angleRange',
        angle: 'knee',
        min: 145,
        severity: 'info',
        cueConcept: 'legs-straight',
      }),
      rule({
        id: 'v-up.dropping',
        type: 'velocity',
        angle: 'fold',
        maxDegPerSec: 300,
        severity: 'warn',
        cueConcept: 'lower-slowly',
      }),
    ],
    rom: { angle: 'fold', start: 170, target: 60, minPct: 70 },
    tempo: { minRepMs: 1200 },
    defaults: { sets: 3, reps: 8, restSec: 60 },
    changes:
      'Best visible side; dropping the legs hard is a speed rule (catalog).',
  },
  'cobra-pose': {
    angles: [
      { id: 'hip', points: ['shoulder', 'hip', 'knee'] },
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ],
    phases: [{ id: 'hold', when: [{ angle: 'hip', min: 115, max: 175 }] }],
    repSequence: [],
    formRules: [
      rule({
        id: 'cobra-pose.legsBending',
        type: 'angleRange',
        angle: 'knee',
        min: 155,
        severity: 'info',
        cueConcept: 'legs-long',
      }),
    ],
    hold: { graceMs: 1000 },
    defaults: { sets: 2, holdSec: 20, restSec: 20 },
    changes:
      '"shouldersTensed" measured elbow bend (a low cobra is fine) and was removed; bent legs lowered to info.',
  },
  'childs-pose': {
    angles: [{ id: 'hip', points: ['shoulder', 'hip', 'knee'] }],
    phases: [{ id: 'hold', when: [{ angle: 'hip', max: 85 }] }],
    repSequence: [],
    formRules: [],
    hold: { graceMs: 1500 },
    defaults: { sets: 1, holdSec: 30, restSec: 15 },
    changes:
      'Time-only stretch (catalog); "notRelaxing" duplicated the hold phase.',
  },
  'downward-dog': {
    angles: [
      { id: 'hip', points: ['shoulder', 'hip', 'ankle'] },
      { id: 'elbow', points: ['shoulder', 'elbow', 'wrist'] },
      { id: 'knee', points: ['hip', 'knee', 'ankle'] },
    ],
    phases: [{ id: 'hold', when: [{ angle: 'hip', min: 50, max: 105 }] }],
    repSequence: [],
    formRules: [
      rule({
        id: 'downward-dog.armsBent',
        type: 'angleRange',
        angle: 'elbow',
        min: 150,
        severity: 'info',
        cueConcept: 'arms-long',
      }),
    ],
    hold: { graceMs: 1000 },
    defaults: { sets: 2, holdSec: 30, restSec: 20 },
    changes:
      '"hipsTooLow" duplicated the hold phase; bent knees are allowed for beginners (rule removed); bent arms lowered to info.',
  },
};
