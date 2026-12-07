import { describe, expect, it } from '@jest/globals';
import * as path from 'node:path';
import { ExerciseEngine } from '@gfe/core';
import {
  APP_DETECTOR,
  isHardNegative,
  isOnSetup,
  loadClips,
  loadDefs,
  readManifestViews,
} from '../evalLib';
import {
  jitter,
  measureNoise,
  MIN_AMPLITUDE_EXCEPTIONS,
  MIN_NOISE_FRAMES,
  NOISE_FACTOR,
  percentile,
  probeDef,
  PROBE_FRAC,
  recommendedMinAmplitude,
  stillRanges,
  windowRanges,
} from '../noise';

const ROOT = path.resolve(__dirname, '../../..');

/** 30 fps series of `f(t)` for `ms`. */
function series(f: (t: number) => number, ms: number) {
  const t: number[] = [];
  for (let x = 0; x <= ms; x += 1000 / 30) t.push(x);
  return { t, v: t.map(f) };
}

describe('noise floor helpers', () => {
  it('percentile picks the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 0.99)).toBe(5);
    expect(percentile([], 0.5)).toBeNaN();
  });

  it('jitter removes slow movement and keeps fast alternation', () => {
    // A slow 4 s sine (a rep) plus ±1 alternating every frame (jitter).
    const s = series(
      (t) =>
        40 * Math.sin((2 * Math.PI * t) / 4000) +
        (Math.round(t / 33.33) % 2 ? 1 : -1),
      8000
    );
    const j = jitter(s);
    const inner = j.v.slice(30, -30);
    expect(Math.max(...inner.map(Math.abs))).toBeLessThan(2.5);
  });

  it('windowRanges gives the peak-to-peak range of every 1 s window', () => {
    const s = series((t) => (t >= 1500 && t < 1600 ? 6 : 0), 4000);
    const r = windowRanges(s);
    expect(Math.max(...r)).toBe(6);
    expect(Math.min(...r)).toBe(0);
  });

  it('stillRanges keeps only windows where the person is still', () => {
    // Still with ±1 jitter for 3 s, then a 60° rep over 2 s.
    const s = series(
      (t) =>
        (Math.round(t / 33.33) % 2 ? 1 : -1) +
        (t > 3000
          ? 60 * Math.sin((Math.PI * Math.min(t - 3000, 2000)) / 2000)
          : 0),
      6000
    );
    const all = stillRanges(s, 0);
    const still = stillRanges(s, 6);
    expect(still.length).toBeLessThan(all.length);
    // ±1 alternation minus a running median of an even or odd number of
    // samples spans at most 4; the rep never leaks into a still window.
    expect(Math.max(...still)).toBeLessThanOrEqual(4);
    expect(Math.max(...all)).toBeGreaterThan(4);
  });

  it('rounds the recommendation up to whole degrees or hundredths', () => {
    const row = {
      exercise: 'x',
      view: 'side',
      measure: 'm',
      clips: 1,
      frames: 1,
      floor: 0,
    };
    expect(
      recommendedMinAmplitude({ ...row, scale: 'absolute', minAmplitude: 19.6 })
    ).toBe(20);
    expect(
      recommendedMinAmplitude({ ...row, scale: 'absolute', minAmplitude: 20 })
    ).toBe(20);
    expect(
      recommendedMinAmplitude({ ...row, scale: 'rest', minAmplitude: 0.101 })
    ).toBe(0.11);
  });

  it('probe definition counts only reps of half the ROM span', () => {
    const squat = loadDefs(path.join(ROOT, 'content/exercises')).get('squat')!;
    const p = probeDef(squat);
    expect(p.counter!.signals.side![0]!.minAmplitude).toBe(PROBE_FRAC * 85);
    // The original is untouched.
    expect(squat.counter!.signals.side![0]!.minAmplitude).toBe(22);
  });
});

describe('minAmplitude = 3 × noise floor of mp-full on dev (R06, R07, R09)', () => {
  const rows = measureNoise(NOISE_FACTOR, APP_DETECTOR);
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));

  it('measures every counter signal of the six exercises with dev clips', () => {
    const keys = rows.map((r) => `${r.exercise}/${r.view}/${r.measure}`);
    expect(keys).toEqual(
      expect.arrayContaining([
        'squat/side/knee',
        'squat/front/hipHeight',
        'pushup/side/shoulderLift',
        'lunge/side/knee',
        'situp/side/headHip',
        'lateral-raise/front/armRaise',
      ])
    );
    // Every core signal rests on enough frames; only lateral-raise is thin.
    const thin = rows
      .filter((r) => r.frames < MIN_NOISE_FRAMES)
      .map((r) => `${r.exercise}/${r.view}/${r.measure}`);
    expect(thin).toEqual(['lateral-raise/front/armRaise']);
  });

  it('content uses the recommended value for every measured signal', () => {
    for (const r of rows.filter((x) => x.frames >= MIN_NOISE_FRAMES)) {
      const sig = defs
        .get(r.exercise)!
        .counter!.signals[r.view as 'side']!.find(
          (s) => s.measure === r.measure
        )!;
      const key = `${r.exercise}/${r.view}/${r.measure}`;
      const exception = MIN_AMPLITUDE_EXCEPTIONS[key];
      expect({ key, v: sig.minAmplitude }).toEqual({
        key,
        v: exception?.value ?? recommendedMinAmplitude(r),
      });
      // An exception is only for a value below the rule, with a reason.
      if (exception) {
        expect(exception.value).toBeLessThan(recommendedMinAmplitude(r));
        expect(exception.reason.length).toBeGreaterThan(20);
      }
    }
  });

  it('lists exceptions only for measured signals', () => {
    const keys = new Set(
      rows.map((r) => `${r.exercise}/${r.view}/${r.measure}`)
    );
    for (const k of Object.keys(MIN_AMPLITUDE_EXCEPTIONS)) {
      expect(keys.has(k)).toBe(true);
    }
  });
});

describe('rest clips of the noise floor (R10)', () => {
  const clips = loadClips(path.join(ROOT, 'fixtures')).filter(
    (c) => c.labels.split === 'dev'
  );

  it('leaves out exactly the 16 R10 hard negatives (activity, not rest)', () => {
    const hard = clips.filter((c) => isHardNegative(c.labels));
    expect(hard).toHaveLength(16);
    for (const c of hard) {
      expect(c.id).toMatch(/^neg-mmfit-w(05|16|19|20)-/);
      expect(c.id).not.toMatch(/-rest\d$/);
      expect(c.labels.evaluate.every((e) => e.kind === 'negative')).toBe(true);
    }
  });

  it('keeps every rest clip and every rep clip', () => {
    for (const id of [
      'neg-mmfit-w05-rest1',
      'neg-mmfit-w16-rest2',
      'neg-mmfit-w19-rest1',
      'neg-mmfit-w20-rest2',
    ]) {
      const c = clips.find((x) => x.id === id)!;
      expect(isHardNegative(c.labels)).toBe(false);
    }
    const reps = clips.filter((c) =>
      c.labels.evaluate.some((e) => e.kind !== 'negative')
    );
    expect(reps.length).toBeGreaterThan(0);
    expect(reps.some((c) => isHardNegative(c.labels))).toBe(false);
  });
});

describe.each([undefined, APP_DETECTOR])(
  'real rest clips of the dev set are never counted (R06; detector %s)',
  (detector) => {
    const defs = loadDefs(path.join(ROOT, 'content/exercises'));
    const views = readManifestViews(
      path.join(ROOT, 'tools/fixtures/manifest.yaml')
    );
    const clips = loadClips(path.join(ROOT, 'fixtures'), detector).filter(
      (c) => c.labels.split === 'dev'
    );
    const negatives = clips.flatMap((c) =>
      c.labels.evaluate
        .filter((e) => e.kind === 'negative')
        .map((e) => ({ clip: c, ex: e.exercise }))
    );

    it('has rest clips, among them the MM-Fit w05/w20 rests', () => {
      expect(negatives.length).toBeGreaterThanOrEqual(20);
      const ids = new Set(negatives.map((n) => n.clip.id));
      for (const id of ['neg-mmfit-w05-rest1', 'neg-mmfit-w20-rest1']) {
        expect(ids.has(id)).toBe(true);
      }
    });

    it('counts no rep and holds nothing on any of them, any camera view', () => {
      for (const { clip, ex } of negatives) {
        const def = defs.get(ex)!;
        const e = new ExerciseEngine(def);
        for (const f of clip.frames) e.process(f);
        const s = e.summary();
        expect({
          clip: clip.id,
          ex,
          onSetup: isOnSetup(def, views.get(clip.id) ?? null),
          reps: s.reps.total,
          held: s.hold?.heldMs ?? 0,
        }).toEqual({
          clip: clip.id,
          ex,
          onSetup: isOnSetup(def, views.get(clip.id) ?? null),
          reps: 0,
          held: 0,
        });
      }
    });
  }
);
