import { describe, expect, it } from '@jest/globals';
import type { PlannedClip } from '../../replayLib';
import { parityPlans, variantFile } from '../plan';
import { clipCoeffs } from '../web';
import { coeffs } from '../../colourRange';

const clip = (over: Partial<PlannedClip>): PlannedClip => ({
  id: 'x',
  clipId: 'x',
  exercise: 'squat',
  detector: 'mp-full',
  view: 'side',
  url: 'https://example.org/x.mp4',
  sha256: 'a',
  cut: null,
  offsetMs: 100,
  durationS: 10,
  file: 'x.mp4',
  shard: 0,
  ...over,
});

const dark = { profile: 'dark', vf: 'lutyuv=y=val*0.3' };

function plan(): PlannedClip[] {
  const ids = [
    'squat-mendeley-s001-good-side',
    'pushup-mmfit-w16-s1',
    'squat-mmfit-w20-s1',
    'neg-mmfit-w19-rest1',
    'plank-dvids-825280-a',
  ];
  return ids.flatMap((id) => {
    const exercise = id.startsWith('pushup')
      ? 'pushup'
      : id.startsWith('plank')
        ? 'plank'
        : 'squat';
    const base = clip({ id, clipId: id, exercise, file: `${id}.mp4` });
    return [
      base,
      { ...base, id: `${id}--g6-10`, g6: '10' },
      { ...base, id: `${id}--deg-dark`, file: `${id}.dark.mp4`, degrade: dark },
      {
        ...base,
        id: `${id}--deg-blur`,
        file: `${id}.blur.mp4`,
        degrade: { profile: 'blur', vf: 'tmix' },
      },
    ];
  });
}

describe('parity plans (C2 study)', () => {
  it('names a variant file by its mark', () => {
    expect(variantFile('a.mp4', 'base')).toBe('a.mp4');
    expect(variantFile('a.dark.mp4', 'cbl')).toBe('a.dark.cbl.mp4');
    expect(variantFile('a.mp4', 'wts')).toBe('a.wts.mp4');
  });

  it('keeps core clips only, clean and dark, every Android variant', () => {
    const p = parityPlans(plan(), 2);
    expect(p.core).toEqual([
      'pushup-mmfit-w16-s1',
      'squat-mendeley-s001-good-side',
      'squat-mmfit-w20-s1',
    ]);
    expect(p.clips.map((c) => c.file).sort()).toEqual([
      'pushup-mmfit-w16-s1.dark.mp4',
      'pushup-mmfit-w16-s1.mp4',
      'squat-mendeley-s001-good-side.dark.mp4',
      'squat-mendeley-s001-good-side.mp4',
      'squat-mmfit-w20-s1.dark.mp4',
      'squat-mmfit-w20-s1.mp4',
    ]);
    expect(p.android).toHaveLength(3 * 2 * 3);
    expect(new Set(p.android.map((r) => r.id)).size).toBe(p.android.length);
    const r = p.android.find(
      (x) => x.id === 'squat-mendeley-s001-good-side--dark--cbl'
    )!;
    expect(r.file).toBe('squat-mendeley-s001-good-side.dark.cbl.mp4');
    expect(r.offsetMs).toBe(100);
    // Every variant of a clip runs on one shard.
    for (const id of p.core) {
      expect(
        new Set(p.android.filter((x) => x.clipId === id).map((x) => x.shard))
          .size
      ).toBe(1);
    }
    // No run of the device-replay plan carries a variant mark.
    expect(plan().some((c) => /\.(cbl|wts)\./.test(c.file))).toBe(false);
  });

  it('runs the browser variants on Mendeley, the pixel comparison on MM-Fit w20', () => {
    const { web } = parityPlans(plan(), 2);
    const of = (id: string, profile: string) =>
      web
        .filter((r) => r.clipId === id && r.profile === profile)
        .map((r) => r.variant);
    expect(of('squat-mendeley-s001-good-side', 'clean')).toEqual([
      'video',
      'vcanvas',
      'nearest',
    ]);
    expect(of('squat-mendeley-s001-good-side', 'dark')).toEqual([
      'video',
      'vcanvas',
      'nearest',
      'bilinear',
    ]);
    expect(of('squat-mmfit-w20-s1', 'dark')).toEqual(['vcanvas']);
    expect(of('pushup-mmfit-w16-s1', 'dark')).toEqual([]);
  });

  it('takes the app coefficients from a declared range only', () => {
    expect(clipCoeffs({ range: 'pc', space: 'bt470bg' })).toEqual(
      coeffs(true, 'bt601')
    );
    expect(clipCoeffs({ range: 'tv', space: 'bt709' })).toEqual(
      coeffs(false, 'bt709')
    );
    expect(clipCoeffs({ range: null, space: null })).toBeNull();
  });
});
