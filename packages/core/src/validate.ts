import { LANDMARK_COUNT, type PoseFrame } from './pose';

const SOURCES = new Set(['mlkit', 'apple-vision', 'mediapipe']);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Returns a list of human-readable problems with a candidate PoseFrame.
 * An empty list means the value satisfies the contract in docs/SPEC.md §5.
 */
export function validatePoseFrame(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null) {
    return ['frame must be an object'];
  }
  const f = value as Record<string, unknown>;

  if (!isFiniteNumber(f.t) || f.t < 0) errors.push('t must be a number >= 0');
  if (typeof f.src !== 'string' || !SOURCES.has(f.src)) {
    errors.push('src must be one of mlkit | apple-vision | mediapipe');
  }
  if (!isFiniteNumber(f.width) || f.width <= 0)
    errors.push('width must be > 0');
  if (!isFiniteNumber(f.height) || f.height <= 0) {
    errors.push('height must be > 0');
  }
  if (typeof f.mirrored !== 'boolean') errors.push('mirrored must be boolean');

  if (!Array.isArray(f.lm)) {
    errors.push('lm must be an array');
  } else {
    if (f.lm.length !== LANDMARK_COUNT) {
      errors.push(
        `lm must have ${LANDMARK_COUNT} entries (got ${f.lm.length})`
      );
    }
    f.lm.forEach((raw, i) => {
      const lm = raw as Record<string, unknown> | null;
      if (typeof lm !== 'object' || lm === null) {
        errors.push(`lm[${i}] must be an object`);
        return;
      }
      if (!isFiniteNumber(lm.x) || !isFiniteNumber(lm.y)) {
        errors.push(`lm[${i}] x/y must be finite numbers`);
      }
      if (lm.z !== undefined && !isFiniteNumber(lm.z)) {
        errors.push(`lm[${i}].z must be a finite number when present`);
      }
      if (!isFiniteNumber(lm.v) || lm.v < 0 || lm.v > 1) {
        errors.push(`lm[${i}].v must be within [0, 1]`);
      }
    });
  }

  if (f.world !== undefined) {
    if (!Array.isArray(f.world) || f.world.length !== LANDMARK_COUNT) {
      errors.push(`world must have ${LANDMARK_COUNT} entries when present`);
    }
  }
  return errors;
}

export function isPoseFrame(value: unknown): value is PoseFrame {
  return validatePoseFrame(value).length === 0;
}
