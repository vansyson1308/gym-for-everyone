/**
 * "Nhìn cơ" on the page (R20 MV-4, MV-5, ADR-0031): the published muscle
 * table of content/muscles turned into what the avatar and the map draw.
 * The numbers come from the table and packages/core; nothing is decided
 * here except how it is shown.
 */
import { useSyncExternalStore } from 'react';
import type {
  Bilingual,
  ExerciseMuscles,
  MuscleEntry,
  MuscleGroup,
  MuscleSource,
} from '@gfe/core';
import type { MusclePaint } from '@gfe/avatar';
import exercises from '../../../../content/muscles/exercises.json';
import groups from '../../../../content/muscles/groups.json';
import sources from '../../../../content/muscles/sources.json';

function entries<T>(json: object): Record<string, T> {
  return Object.fromEntries(
    Object.entries(json).filter(([k]) => !k.startsWith('$'))
  ) as Record<string, T>;
}
export const EXERCISE_MUSCLES = entries<ExerciseMuscles>(exercises);
export const MUSCLE_GROUPS = entries<MuscleGroup>(groups);
export const MUSCLE_SOURCES = entries<MuscleSource>(sources);

export function muscleName(id: string, locale: keyof Bilingual): string {
  return MUSCLE_GROUPS[id]?.name[locale] ?? id;
}

/** The muscles an exercise draws: level first, unmeasured ones last. */
export function drawnMuscles(exerciseId: string): MuscleEntry[] {
  const rank = (m: MuscleEntry) =>
    (m.level ?? 0) * 1000 + (m.mvic?.mean ?? (m.role === 'main' ? 1 : 0));
  return (EXERCISE_MUSCLES[exerciseId]?.muscles ?? [])
    .filter((m) => m.role !== 'idle')
    .sort((a, b) => rank(b) - rank(a));
}

export type Paint = Record<string, MusclePaint>;

/**
 * Colours at `drive` 0..1: at 1 every muscle has the colour of its level in
 * the legend; one without a measurement is dashed and has no level colour.
 */
export function musclePaint(exerciseId: string, drive = 1): Paint {
  const out: Paint = {};
  for (const m of drawnMuscles(exerciseId))
    out[m.group] =
      m.level === null || m.level === undefined
        ? { shade: drive, dashed: true }
        : { shade: m.level * drive };
  return out;
}

/** During a set. With reduced motion the colours keep still (MV-4f). */
export function livePaint(
  exerciseId: string,
  drive: number,
  reduced: boolean
): Paint {
  return musclePaint(exerciseId, reduced ? 1 : drive);
}

// ---- The switch: on by default, remembered on this device ----

const VIEW_KEY = 'gfe.muscleView.v1';
const listeners = new Set<() => void>();
let on: boolean | null = null;

function readView(): boolean {
  try {
    return localStorage.getItem(VIEW_KEY) !== 'off';
  } catch {
    return true;
  }
}

export const muscleView = {
  get: (): boolean => (on ??= readView()),
  set(next: boolean): void {
    on = next;
    try {
      localStorage.setItem(VIEW_KEY, next ? 'on' : 'off');
    } catch {
      // No storage (private window): the choice lasts for this visit.
    }
    for (const f of listeners) f();
  },
  subscribe(f: () => void): () => void {
    listeners.add(f);
    return () => listeners.delete(f);
  },
};

export function useMuscleView(): [boolean, (on: boolean) => void] {
  return [
    useSyncExternalStore(muscleView.subscribe, muscleView.get, muscleView.get),
    muscleView.set,
  ];
}
