/**
 * Push-ups that the camera could not follow, or not judge (R23, third
 * independent review): what it missed is said, and never held against the
 * person; what it only measures on trial is no praise either.
 */
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import {
  adviceAfter,
  adviceText,
  blindText,
  coverageLines,
  suggestionFor,
  toSaved,
  type Effort,
  type SessionState,
} from '@gfe/session';
import { EXERCISES, GUIDANCE, SESSION_CONTENT } from '../lib/content';
import { GuidedRun } from '../lib/guidedRun';
import { ReplaySource } from '../lib/sources';
import { clip } from './helpers';

const PUSHUP = EXERCISES.pushup!;
type Change = (f: PoseFrame, i: number) => PoseFrame | null;

const from0 = (src: PoseFrame[]) => {
  const t0 = src[0]!.t;
  return src.map((f) => ({ ...f, t: f.t - t0 }));
};
const hidden =
  (joints: readonly number[], from = 0, to = Infinity): Change =>
  (f) =>
    f.t < from || f.t > to
      ? f
      : {
          ...f,
          lm: f.lm.map((p, i) => (joints.includes(i) ? { ...p, v: 0.05 } : p)),
        };
const WRISTS = [15, 16, 17, 18, 19, 20, 21, 22];

/** Nobody in the picture for `ms` more once the clip is over. */
const gone = (src: PoseFrame[], ms: number): PoseFrame[] => {
  const last = src.at(-1)!;
  return Array.from({ length: Math.floor(ms / 33) }, (_, i) => ({
    ...last,
    t: last.t + 33 * (i + 1),
    lm: last.lm.map((p) => ({ ...p, v: 0 })),
  }));
};

function set(
  name: string,
  reps: number,
  effort: Effort,
  change?: Change,
  goneMs = 0,
  then: (t: number) => PoseFrame[] = () => []
) {
  const all = from0(clip('pushup', name));
  const until = [...all, ...gone(all, goneMs)];
  const src = [...until, ...then(until.at(-1)!.t)].flatMap((f, i) => {
    const out = change ? change(f, i) : f;
    return out ? [out] : [];
  });
  const plan = { sets: 1, reps, holdSec: null, restSec: 15 };
  const run = new GuidedRun({
    def: PUSHUP,
    plan,
    locale: 'vi',
    source: new ReplaySource(src),
  });
  run.begin(0);
  const seen: Array<{ t: number; s: SessionState }> = [];
  for (let t = 0; t < 200_000; t += 33) {
    const { step } = run.snapshot().workout;
    if (step === 'summary') break;
    run.tick(t);
    const s = run.snapshot();
    if (s.workout.step === 'set' && s.session) seen.push({ t, s: s.session });
  }
  run.rate(0, effort);
  const summary = run.snapshot().workout.summary!;
  const a = adviceAfter(plan, summary, [], PUSHUP, 'x', 0);
  const saved = toSaved(
    'x',
    new Date(0).toISOString(),
    'pushup',
    plan,
    summary
  );
  // The next visit reads the same from what is kept.
  expect(suggestionFor([saved], PUSHUP, 1000)!.advice).toEqual(a);
  return { run, seen, summary, a, plan };
}
const blind = (r: ReturnType<typeof set>) =>
  blindText(r.summary.sets, SESSION_CONTENT.coverage, 'vi');

describe('what the camera missed is not the person (M8)', () => {
  it('no wrists: nothing is counted, and the summary says which part', () => {
    const r = set('pushup-mmfit-w16-s1', 10, 'hard', hidden(WRISTS, 1200));
    expect(r.summary.counted).toBe(0);
    expect(blind(r)).toMatch(
      /^Có \d+ giây camera chưa thấy rõ tay, số đếm có thể thiếu\.$/
    );
    expect(r.a.reasons).toEqual(['hard', 'cameraShort']);
    expect(r.a.plan!.reps).toBe(10);
  });

  it('wrists gone for a while: short, but not less for next time', () => {
    const r = set(
      'pushup-mmfit-w16-s1',
      10,
      'hard',
      hidden(WRISTS, 8000, 20_000)
    );
    expect(r.summary.counted).toBeGreaterThan(0);
    expect(r.summary.counted).toBeLessThan(10);
    expect(blind(r)).toMatch(/chưa thấy rõ tay/);
    expect(r.a.plan!.reps).toBe(10);
    expect(adviceText(r.a, GUIDANCE.advice, 'vi').reasons.join(' ')).toMatch(
      /camera chưa thấy rõ bạn/
    );
  });

  it.each([5000, 6000, 7000, 8000])(
    'gone for %i ms after 10 of 14 reps: it did not miss the other four (R24)',
    (ms) => {
      for (const name of ['pushup-mmfit-w16-s1', 'pushup-mmfit-w19-s1']) {
        const r = set(name, 14, 'hard', undefined, ms);
        expect(r.summary.counted).toBe(10);
        expect(r.a).toMatchObject({
          kind: 'less',
          reasons: ['hard', 'missedTarget'],
        });
        expect(r.a.plan!.reps).toBe(12);
      }
    }
  );

  it.each([200, 1000, 3000])(
    '…also when seen again for %i ms on the way to the phone (F10)',
    (ms) => {
      const stands = from0(clip('_negative', 'neg-mmfit-w16-up-stretch'));
      const r = set('pushup-mmfit-w16-s1', 14, 'hard', undefined, 7000, (t) =>
        stands.filter((f) => f.t < ms).map((f) => ({ ...f, t: t + 33 + f.t }))
      );
      expect(r.summary.counted).toBe(10);
      expect(r.a.reasons).toEqual(['hard', 'missedTarget']);
    }
  );

  it.each([
    ['pushup-mmfit-w16-s2', 8000, 20_000],
    ['pushup-mmfit-w16-s3', 8000, 16_000],
    ['pushup-mendeley-s001-good-side', 5000, 11_000],
    ['pushup-mendeley-s016-good-side', 5000, 17_000],
  ])(
    '%s without wrists from %i to %i ms: all done, none held against them (F1)',
    (name, from, to) => {
      const { counted } = set(name, 20, 'hard').summary;
      const r = set(name, counted, 'hard', hidden(WRISTS, from, to));
      expect(r.summary.counted).toBeLessThan(counted - 2);
      expect(r.a.reasons).toEqual(['hard', 'cameraShort']);
      expect(r.a.plan!.reps).toBe(counted);
      // Five more were never done.
      const more = set(name, counted + 5, 'hard', hidden(WRISTS, from, to));
      expect(more.a.reasons).toEqual(['hard', 'missedTarget']);
    }
  );

  it('out of the picture for long enough to have missed them (R24)', () => {
    const r = set('pushup-mmfit-w16-s1', 14, 'hard', undefined, 20_000);
    expect(r.a.reasons).toEqual(['hard', 'cameraShort']);
  });

  it('only as many reps as fit into the time without sight (R24)', () => {
    // Six of ten were hidden: that explains ten, not twenty.
    const at = (reps: number) =>
      set('pushup-mmfit-w16-s1', reps, 'hard', hidden(WRISTS, 8000, 20_000));
    const r = at(10);
    expect(r.summary.counted).toBe(4);
    const { repMs, blindMs } = r.summary.sets[0]!;
    // The whole set seen: ten reps in 12.7 s.
    expect(repMs).toBeGreaterThan(1000);
    expect(repMs).toBeLessThan(1600);
    expect(blindMs).toBeGreaterThan(8000);
    expect(r.a.reasons).toEqual(['hard', 'cameraShort']);
    expect(at(20).a.reasons).toEqual(['hard', 'missedTarget']);
  });

  it('all of it seen: a short and hard set is still a reason for less', () => {
    const r = set('pushup-mmfit-w16-s1', 14, 'hard');
    expect(r.summary.counted).toBe(10);
    expect(blind(r)).toBeNull();
    expect(r.a).toMatchObject({
      kind: 'less',
      reasons: ['hard', 'missedTarget'],
    });
  });
});

describe('a moment of too few pictures (M6)', () => {
  // Five pictures a second for six seconds in the middle.
  let next = 0;
  const slow: Change = (f) => {
    if (f.t < 8000 || f.t > 14_000) return f;
    if (f.t < next) return null;
    next = f.t + 200;
    return f;
  };

  it('ends when the pictures are back, and is told of', () => {
    next = 0;
    const r = set('pushup-mmfit-w16-s1', 10, 'easy', slow);
    const timed = r.seen.filter((x) => x.s.support.timerMode);
    expect(timed.length).toBeGreaterThan(60);
    for (const { s } of timed)
      expect(s.support.message).toMatch(/xử lý [4-7],\d khung\/s, dưới 7,5/);
    expect(r.seen.at(-1)!.s.support.timerMode).toBe(false);
    // No number is read out while the screen shows no count.
    const t0 = timed[0]!.s.t;
    const t1 = timed.at(-1)!.s.t;
    const said = r.seen.at(-1)!.s.transcript;
    expect(said.some((l) => l.rep !== null && l.t! < t0)).toBe(true);
    expect(
      said.filter((l) => l.rep !== null && l.t! >= t0 && l.t! <= t1)
    ).toEqual([]);
    expect(blind(r)).toMatch(
      /^Có \d+ giây máy đọc quá ít hình, số đếm có thể thiếu\.$/
    );
  });
});

describe('a fault the app only measures on trial (M9)', () => {
  it('is neither praised nor corrected, and does not add reps', () => {
    const r = set('pushup-mmfit-w19-s2', 10, 'easy');
    const { counted, assessed, goodForm, missed } = r.summary;
    const trial = missed.find((m) => m.aspect === 'pushup.hipPike')!;
    expect(trial).toMatchObject({ reason: 'unjudged', part: null });
    expect(trial.n).toBeGreaterThan(2);
    expect(assessed).toBe(counted - trial.n);
    expect(goodForm).toBeLessThanOrEqual(assessed);
    expect(
      coverageLines(r.summary, true, SESSION_CONTENT.coverage, 'vi').at(-1)
    ).toBe(
      `${trial.n} lần có điều app mới đo thử, chưa đủ chắc để nhận xét: hông nhô cao.`
    );
  });

  it('every rule on trial has a name to say', () => {
    for (const def of Object.values(EXERCISES))
      for (const r of def.formRules)
        if (r.speak === false)
          expect({
            id: r.id,
            name: SESSION_CONTENT.coverage.aspects[r.id]?.vi,
          }).toEqual({ id: r.id, name: expect.any(String) });
  });
});
