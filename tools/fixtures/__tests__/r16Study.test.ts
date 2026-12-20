import * as path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { predictWithEngine } from '../evalLib';
import {
  DEFS,
  loadDev,
  perturb,
  personOf,
  readManifestPersons,
} from '../r16Study';

const frame = (t: number, x: number, y: number): PoseFrame => ({
  t,
  src: 'mediapipe',
  width: 200,
  height: 100,
  mirrored: false,
  lm: Array.from({ length: 33 }, () => ({ x, y, v: 0.9 })),
});

describe('r16Study perturbations', () => {
  it('scales about the image centre and keeps visibility', () => {
    const [f] = perturb([frame(0, 0.7, 0.4)], { name: 's', scale: 0.5 });
    expect(f!.lm[0]!.x).toBeCloseTo(0.6, 9);
    expect(f!.lm[0]!.y).toBeCloseTo(0.45, 9);
    expect(f!.lm[0]!.v).toBe(0.9);
  });

  it('mirrors x, shifts, and stretches time', () => {
    const [f] = perturb([frame(100, 0.7, 0.4)], {
      name: 'm',
      mirror: true,
      dx: 0.1,
      tempo: 1.5,
    });
    expect(f!.lm[0]!.x).toBeCloseTo(0.4, 9);
    expect(f!.t).toBe(150);
  });

  it('rolls in pixel space, so a level line stays as long', () => {
    const [f] = perturb([frame(0, 0.75, 0.5)], { name: 'r', rollDeg: 90 });
    // 50 px right of centre → 50 px below it: y 0.5 + 50 / 100.
    expect(f!.lm[0]!.x).toBeCloseTo(0.5, 9);
    expect(f!.lm[0]!.y).toBeCloseTo(1, 9);
  });
});

describe('r16Study persons', () => {
  it('reads the manifest person of every clip', () => {
    const persons = readManifestPersons(
      path.resolve(__dirname, '../manifest.yaml')
    );
    expect(persons.get('pushup-mendeley-s004-good-side')).toBe('mendeley-s004');
    expect(personOf('squat-mmfit-w05-s1')).toBe('mmfit-w05');
    expect(() => personOf('no-such-clip')).toThrow();
  });
});

describe('ADR-0024: push-up hipSag at 22.5°', () => {
  const def = DEFS.get('pushup')!;
  const sagOn = (id: string) => {
    const clip = loadDev().find((c) => c.id === id)!;
    return predictWithEngine(clip, def).faults.filter(
      (f) => f.ruleId === 'pushup.hipSag'
    ).length;
  };

  it('is the content threshold', () => {
    const rule = def.formRules.find((r) => r.id === 'pushup.hipSag');
    expect(rule).toMatchObject({ type: 'lineDeviation', maxDeg: 22.5 });
  });

  it('still cues the clear sag of the dev set', () => {
    expect(sagOn('pushup-mendeley-s002-bad-side')).toBeGreaterThan(0);
  });

  it('no longer cues the good clip whose usual line sits highest', () => {
    expect(sagOn('pushup-mendeley-s004-good-side')).toBe(0);
  });
});
