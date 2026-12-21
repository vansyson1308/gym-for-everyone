import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  APP_EXERCISES,
  BETA_EXERCISES,
  CUES,
  START_SAFETY,
  V1_EXERCISES,
  findExercise,
  startSafety,
} from '../exercises';
import { en } from '../../i18n/en';
import { vi } from '../../i18n/vi';

const DIR = path.resolve(__dirname, '../../../../content/exercises');

describe('bundled exercise content', () => {
  it('bundles exactly the v1 exercises, in catalog order', () => {
    const v1 = readdirSync(DIR)
      .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
      .map((f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8')))
      .filter((d) => d.catalog === 'v1')
      .map((d) => d.id as string);
    expect(V1_EXERCISES.map((e) => e.id).sort()).toEqual(v1.sort());
    expect(V1_EXERCISES).toHaveLength(22);
    expect(V1_EXERCISES[0]!.id).toBe('knee-raise');
    expect(V1_EXERCISES.every((e) => e.catalog === 'v1')).toBe(true);
  });

  it('bundles the beta exercises after v1, tagged experimental (ADR-0025)', () => {
    const beta = readdirSync(DIR)
      .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
      .map((f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8')))
      .filter((d) => d.catalog === 'beta')
      .map((d) => d.id as string);
    expect(BETA_EXERCISES.map((e) => e.id).sort()).toEqual(beta.sort());
    expect(beta.sort()).toEqual(['single-leg-squat', 'step-down']);
    expect(APP_EXERCISES.slice(0, 22)).toEqual([...V1_EXERCISES]);
    expect(APP_EXERCISES.slice(22).map((e) => e.id)).toEqual([
      'single-leg-squat',
      'step-down',
    ]);
    expect(findExercise('step-down')?.catalog).toBe('beta');
  });

  it('has a cue for every rule of every bundled exercise', () => {
    for (const e of APP_EXERCISES) {
      for (const r of e.formRules) expect(CUES[r.cueConcept]).toBeDefined();
    }
    expect(Object.keys(CUES).some((k) => k.startsWith('$'))).toBe(false);
    expect(findExercise('plank')?.mode).toBe('hold');
    expect(findExercise('bicep-curl')).toBeUndefined();
  });

  it('shows a pre-start safety line for both beta exercises, none for the others (R17)', () => {
    for (const e of BETA_EXERCISES) {
      const line = startSafety(e);
      expect(line).not.toBeNull();
      expect(line!.vi).toMatch(/tường hoặc ghế/);
      expect(line!.vi).toMatch(/[Gg]ối đau thì dừng lại/);
      expect(line!.en).toMatch(/Stop if your knee hurts/);
    }
    expect(startSafety(findExercise('step-down')!)!.vi).toMatch(/bục thấp/);
    for (const e of V1_EXERCISES) expect(startSafety(e)).toBeNull();
    expect(Object.keys(START_SAFETY).some((k) => k.startsWith('$'))).toBe(
      false
    );
    expect(vi['exercise.safetyTitle']).toBeTruthy();
    expect(en['exercise.safetyTitle']).toBeTruthy();
  });
});
