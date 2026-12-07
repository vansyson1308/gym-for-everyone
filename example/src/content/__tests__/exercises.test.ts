import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { CUES, V1_EXERCISES, findExercise } from '../exercises';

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

  it('has a cue for every rule of every bundled exercise', () => {
    for (const e of V1_EXERCISES) {
      for (const r of e.formRules) expect(CUES[r.cueConcept]).toBeDefined();
    }
    expect(Object.keys(CUES).some((k) => k.startsWith('$'))).toBe(false);
    expect(findExercise('plank')?.mode).toBe('hold');
    expect(findExercise('bicep-curl')).toBeUndefined();
  });
});
