/** Drawing muscles on every exercise and on real dev frames (MV-4a, e). */
import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import {
  buildAvatar,
  highlightFor,
  MAP_ASPECT,
  MAP_BOX,
  mapFigure,
  type MusclePaint,
  MUSCLE_GROUPS,
  type P,
  type Shape,
} from '@gfe/avatar';
import { loadMuscles } from '../../content/validateContent';

const ROOT = path.resolve(__dirname, '../../..');
const DIR = path.join(ROOT, 'content/exercises');
const defs = readdirSync(DIR)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8')))
  .filter((d): d is ExerciseDef => Array.isArray(d.formRules));
const table = loadMuscles();

function paintOf(id: string): Record<string, MusclePaint> {
  return Object.fromEntries(
    table.exercises[id]!.muscles.filter((m) => m.role !== 'idle').map((m) => [
      m.group,
      { shade: m.level ?? 1, dashed: typeof m.level !== 'number' },
    ])
  );
}

function inside(p: P, poly: readonly P[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      hit = !hit;
  }
  return hit;
}

/** Points of muscle colour lying on a part drawn in a fault colour. */
function spills(shapes: readonly Shape[]): number {
  let n = 0;
  shapes.forEach((s, i) => {
    if (s.kind !== 'muscle') return;
    for (const p of s.path) {
      const under = shapes
        .slice(0, i)
        .reverse()
        .find((q) => q.kind !== 'muscle' && inside(p, q.path));
      if (under && under.tone !== 'body') n++;
    }
  });
  return n;
}

describe('muscle map (MV-4a)', () => {
  it('has the same groups as the content', () => {
    expect([...MUSCLE_GROUPS].sort()).toEqual(Object.keys(table.groups).sort());
  });

  it.each(defs.map((d) => d.id))('%s: every muscle is on the map', (id) => {
    const muscles = paintOf(id);
    expect(Object.keys(muscles).length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const face of ['front', 'back'] as const) {
      const { shapes } = buildAvatar(mapFigure(face), {
        aspect: MAP_ASPECT,
        width: 200,
        height: 400,
        box: MAP_BOX,
        muscles,
      });
      for (const s of shapes) {
        for (const p of s.path)
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
        if (s.kind !== 'muscle') continue;
        seen.add(s.group);
        expect(s.dashed).toBe(muscles[s.group]!.dashed);
      }
    }
    expect([...seen].sort()).toEqual(Object.keys(muscles).sort());
  });
});

const CLIPS = [
  'squat/squat-mendeley-s001-good-side',
  'squat/squat-mendeley-s002-good-front',
  'pushup/pushup-mendeley-s001-good-side',
  'situp/situp-mmfit-w05-s1',
  'lunge/lunge-mmfit-w19-s1',
];

describe('fault colours win over muscles (MV-4e)', () => {
  it.each(CLIPS)('%s: no faulted part has muscle colour', (clip) => {
    const id = clip.split('/')[0]!;
    const def = defs.find((d) => d.id === id)!;
    const { frames } = JSON.parse(
      gunzipSync(
        readFileSync(
          path.join(ROOT, 'fixtures', `${clip}.mp-full.landmarks.json.gz`)
        )
      ).toString()
    ) as { frames: PoseFrame[] };
    const all = Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, { shade: 4 }]));
    // Every rule of the exercise, then each part at fault alone.
    const faults: Array<ReturnType<typeof highlightFor>> = [
      ...def.formRules.map((r) =>
        highlightFor(def, [{ ruleId: r.id, severity: r.severity }])
      ),
      { 'center:torso': 'danger' },
      { 'left:thigh': 'attention', 'right:thigh': 'attention' },
      { 'left:upperArm': 'danger', 'right:shin': 'attention' },
    ];
    let checked = 0;
    let bad = 0;
    let drawn = 0;
    frames.forEach((f, i) => {
      if (i % 5) return;
      for (const highlight of faults) {
        const { shapes } = buildAvatar(f.lm, {
          aspect: f.width / f.height,
          width: 360,
          height: 640,
          muscles: all,
          highlight,
        });
        if (!shapes.some((s) => s.tone !== 'body')) continue;
        checked++;
        drawn += shapes.filter((s) => s.kind === 'muscle').length;
        const faulty = new Set(
          shapes.filter((s) => s.tone !== 'body').map((s) => s.key)
        );
        if (shapes.some((s) => s.kind === 'muscle' && faulty.has(s.key))) bad++;
        else if (spills(shapes)) bad++;
      }
    });
    expect(checked).toBeGreaterThan(10);
    expect(drawn).toBeGreaterThan(0);
    expect(bad).toBe(0);
  });
});
