export {
  LANDMARK_COUNT,
  LM,
  DETAILED_FACE_LANDMARKS,
  type Landmark,
  type LandmarkName,
  type PoseFrame,
  type PoseSource,
  type DetectorLandmark,
  type DetectorPose,
  poseFrameFromDetector,
} from './pose';
export { validatePoseFrame, isPoseFrame } from './validate';
export {
  JOINT_INDEX,
  SIDED_JOINTS,
  HIGH_ANKLE,
  higherAnkle,
  isKnownJointRef,
  lowerAnkle,
  resolvePoint,
  STANCE_ANKLE,
  type JointRef,
  type Side,
} from './joints';
export { jointAngle, tiltAngle, lineDeviation, distance } from './geometry';
export {
  OneEuroFilter,
  LandmarkSmoother,
  DEFAULT_ONE_EURO,
  type OneEuroParams,
} from './smoothing';
export * from './exercise';
export { checkExerciseDef } from './checkExercise';
export { AngleMeter, estimateView, type AngleValues } from './measures';
export {
  isPostureFamily,
  POSTURE_V2,
  PostureGate,
  startMinRise,
  trunkRise,
  type GateState,
} from './posture';
export { classifyPhase, PhaseDebouncer } from './phases';
export {
  RuleEvaluator,
  FaultTracker,
  SIDE_FAULT_MIN_MS,
  isSideSpecific,
  faultMinDurationMs,
} from './formRules';
export {
  scoreRep,
  repOutcome,
  romPercent,
  summarize,
  SEVERITY_PENALTY,
  type RepRecord,
  type RepOutcome,
  type SetSummary,
  type HoldStats,
} from './metrics';
export {
  ExerciseEngine,
  HOLD_MIN_SIGHT,
  HOLD_SIGHT_MS,
  type EngineEvent,
  type EngineEventType,
  type EngineOptions,
  type EngineSnapshot,
} from './engine';
export {
  APPLE_VISION_JOINTS,
  APPLE_VISION_TO_MEDIAPIPE,
  APPLE_VISION_MISSING,
  type AppleVisionJoint,
} from './appleVision';
export { ViewMonitor, type ViewChange, type ViewMonitorOptions } from './view';
export {
  EVIDENCE,
  NOISE_K,
  NOISE_ROM_LIMIT,
  RepCounter,
  type BodyPosition,
  type CounterNoise,
  type CycleTrace,
  type PendingChange,
  type EvidenceParams,
} from './counter';
export {
  BodyUnits,
  BODY_UNITS,
  BODY_UNIT_MIN_SAMPLES,
  BODY_UNIT_MIN_SPAN_MS,
  BODY_UNIT_QUANTILE,
  BODY_UNIT_WINDOW_MS,
  bodyUnitJoints,
  type BodyUnit,
} from './bodyUnits';
export {
  NoiseFloor,
  MOVEMENT_QUAD_SHARE,
  NOISE_MIN_SAMPLES,
  NOISE_MIN_SPAN_MS,
  NOISE_SETTLE_MS,
  detrendedRange,
  quadraticRange,
} from './noise';
export {
  ExerciseBlockedError,
  POSE_SOURCES,
  refAvailable,
  SOURCE_JOINTS,
  sourceSupport,
  type SourceSupport,
  type Substitution,
} from './sources';
export {
  analyzeKneeSet,
  fppaDeg,
  FPPA_DEPTH_THIGH_MIN,
  FPPA_THIGH_GATE,
  FRONTAL_MAX_YAW_DEG,
  FRONTAL_MIN_REF_FRAMES,
  frontalCheck,
  KNEE_METRICS,
  KNEE_MDC_DEG,
  KNEE_MIN_VISIBILITY,
  KNEE_SMOOTH_HALF_MS,
  kneeFlexionDeg,
  KneeRecorder,
  kneeSeries,
  kneeStat,
  smoothSeries,
  THIGH_REF_QUANTILE,
  trunkLeanDeg,
  type FrontalCheck,
  type KneeFrameInput,
  type KneeMetric,
  type KneeNullReason,
  type KneeRepReason,
  type KneeRep,
  type KneeRepInput,
  type KneeSeries,
  type KneeSetReport,
  type KneeStat,
} from './knee';
export {
  decideStance,
  HighAnkleFilter,
  repStance,
  STANCE_MARGIN,
  STANCE_MIN_SEEN,
  STANCE_WINDOW_MS,
  StanceTracker,
  verticalRange,
} from './stance';
export {
  MVIC_BANDS,
  MIN_TINT_MVIC,
  mvicLevel,
  groupMvic,
  evidenceGrade,
  checkMuscleContent,
  type Bilingual,
  type MuscleRole,
  type EvidenceGrade,
  type MuscleLevel,
  type MuscleGroup,
  type MuscleSource,
  type MuscleMeasurement,
  type MuscleEntry,
  type ExerciseMuscles,
  type MuscleContent,
  type MuscleCheckOptions,
} from './muscles/evidence';
export {
  YIELD_FACTOR,
  MAX_SLEW_PER_S,
  UNCONFIRMED_FACTOR,
  UNMEASURED_WEIGHT,
  muscleWeights,
  progressRanges,
  romProgress,
  muscleDrive,
  MuscleTracker,
  type MuscleWeight,
  type RomRange,
  type MuscleMoment,
  type MuscleValues,
  type MuscleFrame,
} from './muscles/activation';
export { TOP_GROUPS, setMuscleShares, type MuscleShare } from './muscles/work';
export {
  bodyCentre,
  HEAD_MASS,
  handLoad,
  LOAD_MIN_VISIBILITY,
  loadBalance,
  LoadMeter,
  SEGMENT_TABLE,
  sidePose,
  squatLoad,
  type JointLoad,
  type PostureLoad,
  type SidePose,
} from './muscles/load';
export {
  centreOfMass,
  defaultStance,
  FRAME_SCALE,
  kneeFlexion,
  phaseAt,
  poseAt,
  project,
  solveAt,
  solvePose,
  trunkLean,
  type ReferenceMovement,
  type ReferencePhase,
  type ReviewStatus,
  type Skeleton3D,
  type Stance,
  type StanceWidth,
} from './reference/movement';
export {
  checkReference,
  measureReference,
  type ReferenceReport,
} from './reference/check';
export {
  areaOf,
  aspectsOf,
  capabilities,
  JUMP_TORSOS,
  LIVE_WINDOW_MS,
  MAX_FRAME_GAP_MS,
  missingAreas,
  ObservationTracker,
  SEEN_ENOUGH,
  SEEN_SOME,
  type Aspect,
  type AspectCapability,
  type AspectObservation,
  type BodyArea,
  type ObservationState,
  type RepObservation,
} from './observe';
export { clockUnseen, countUnseen, holdStop, type HoldStop } from './holdStop';
export {
  checkEvidence,
  type EvidenceClaim,
  type EvidenceReference,
  type EvidenceRegister,
} from './reference/evidence';
export { checkLesson, type Lesson } from './reference/lesson';
