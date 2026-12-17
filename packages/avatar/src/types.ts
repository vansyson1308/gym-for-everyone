/** Types of the avatar draw list (ADR-0014). */

export type P = { x: number; y: number };

/** A pose landmark as the core uses it (normalised x, y; z optional). */
export type LandmarkLike = { x: number; y: number; z?: number; v: number };

export type Side = 'left' | 'right' | 'center';

export type PartName =
  | 'head'
  | 'neck'
  | 'torso'
  | 'upperArm'
  | 'forearm'
  | 'hand'
  | 'thigh'
  | 'shin'
  | 'foot';

/** `left:thigh`, `center:torso`… */
export type PartKey = `${Side}:${PartName}`;

/** What a part's colour means (docs/DESIGN.md §2, §6.3). */
export type Tone = 'body' | 'attention' | 'danger';

export type ShapeBase = {
  part: PartName;
  side: Side;
  key: PartKey;
  /** Larger = farther from the camera; the list is sorted far → near. */
  depth: number;
  tone: Tone;
  /** 1, or a lower opacity for a part seen with low visibility. */
  alpha: number;
  fill: string;
  stroke: string;
  /** Closed outline in output pixels, ready to fill (canvas or Skia). */
  path: P[];
};

/** A limb segment: two circles of radius ra, rb joined by their tangents. */
export type CapsuleShape = ShapeBase & {
  kind: 'capsule';
  a: P;
  b: P;
  ra: number;
  rb: number;
};

/** The trunk: a rounded quadrilateral shoulders → hips. */
export type TorsoShape = ShapeBase & { kind: 'torso'; corners: P[] };

/** The head: a plain ellipse (no face, rule 4). */
export type HeadShape = ShapeBase & {
  kind: 'head';
  c: P;
  rx: number;
  ry: number;
  /** Rotation of the ellipse's y axis from the image's y axis, radians. */
  angle: number;
};

export type Shape = CapsuleShape | TorsoShape | HeadShape;

export type Palette = {
  near: string;
  far: string;
  torso: string;
  head: string;
  stroke: string;
  attention: string;
  danger: string;
};

export type AvatarOptions = {
  /** Frame width / height. */
  aspect: number;
  /** Output size in pixels. */
  width: number;
  height: number;
  /**
   * `contain`: the whole frame (or `box`) fits; `cover`: fills the output
   * like a video with object-fit: cover (camera overlay).
   */
  fit?: 'contain' | 'cover';
  /** Zoom region in normalised frame coordinates. */
  box?: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Draw as a mirror (front camera). */
  mirrored?: boolean;
  /** The exercise's visibility threshold: below it a part is drawn faint. */
  minVis?: number;
  /** Below this visibility a part is not drawn at all. */
  hideVis?: number;
  /** Parts to colour by meaning (form fault, safety). */
  highlight?: Partial<Record<PartKey, Exclude<Tone, 'body'>>>;
  palette?: Partial<Palette>;
};

export type DrawList = {
  shapes: Shape[];
  /** Torso length in output pixels (0 when no body was found). */
  unit: number;
};
