export * from './types';
export {
  buildAvatar,
  frameTransform,
  capsulePath,
  roundedPath,
  ellipsePath,
  IDX,
  RADII,
  HEAD,
  TORSO_MIN_HALF,
  DEFAULT_PALETTE,
  FAINT_ALPHA,
  DEFAULT_HIDE_VIS,
} from './body';
export {
  partsForRule,
  highlightFor,
  pathEdges,
  type RuleSource,
} from './parts';
export { AvatarSmoother, type SmootherOptions } from './smooth';
export {
  bodyExtent,
  unionExtent,
  postureOf,
  planFraming,
  placementBox,
  placeOnFloor,
  placedRows,
  keepOutOverlap,
  sizeShare,
  Framer,
  FRAMING,
  SLICES,
  type Extent,
  type Posture,
  type Placement,
  type Rect,
  type Stage,
  type FramerOptions,
} from './frame';
