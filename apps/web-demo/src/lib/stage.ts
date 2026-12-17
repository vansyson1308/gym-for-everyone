/**
 * The workout stage (R14-web, MS-15): which exercises lie on the floor, and
 * the person's reduced-motion setting.
 */
import { useEffect, useState } from 'react';
import type { Posture } from '@gfe/avatar';

/** Exercises done lying on the floor (body along the floor line). */
const LYING = new Set([
  'pushup',
  'plank',
  'side-plank',
  'situp',
  'leg-raise',
  'glute-bridge',
  'v-up',
  'boat-pose',
]);

export function postureFor(exerciseId: string): Posture {
  return LYING.has(exerciseId) ? 'lying' : 'standing';
}

function reducedNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(reducedNow);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(q.matches);
    q.addEventListener?.('change', on);
    return () => q.removeEventListener?.('change', on);
  }, []);
  return reduced;
}
