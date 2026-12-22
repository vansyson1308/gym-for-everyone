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

/**
 * The foot: heel, toe and ankle in one outline, so it always joins the shin
 * (R21). The ankle sits above the sole; a bar from heel to toe misses it.
 */
export type FootShape = ShapeBase & {
  kind: 'foot';
  /** Heel, or the ankle when the heel is not seen. */
  a: P;
  /** Toe. */
  b: P;
  ankle: P;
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

/** A muscle patch on its body part (MV-4, ADR-0031). */
export type MuscleShape = ShapeBase & {
  kind: 'muscle';
  /** Id of content/muscles/groups.json. */
  group: string;
  /** Shown strength on the scale of the levels, 0..4. */
  shade: number;
  /** No measurement (grade C): dashed outline, no level colour. */
  dashed: boolean;
};

export type Shape =
  CapsuleShape | FootShape | TorsoShape | HeadShape | MuscleShape;

export type MusclePaint = {
  /** 0 (as the body) to 4 (level 4). */
  shade: number;
  /** Grade C: no level is claimed. */
  dashed?: boolean;
};

export type Palette = {
  near: string;
  far: string;
  torso: string;
  head: string;
  stroke: string;
  attention: string;
  danger: string;
  /** Muscle levels 1–4, light to dark (docs/DESIGN.md §2). */
  muscle: readonly [string, string, string, string];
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
  /**
   * Muscle groups to colour, by id. A part with a fault colour gets none:
   * danger > attention > muscle.
   */
  muscles?: Readonly<Record<string, MusclePaint>> | null;
  palette?: Partial<Palette>;
};

export type DrawList = {
  shapes: Shape[];
  /** Torso length in output pixels (0 when no body was found). */
  unit: number;
};
