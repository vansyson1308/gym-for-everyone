/**
 * A plank that is not held well (R23, first independent review): the
 * preview set's real joints, bent on purpose. They show what the app does
 * with such a pose, not how often people hold it.
 */
import { beforeAll, describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import {
  adviceAfter,
  adviceText,
  stoppedText,
  suggestionFor,
  toSaved,
} from '@gfe/session';
import { EXERCISES, GUIDANCE, SESSION_CONTENT } from '../lib/content';
import { GuidedRun, type GuidedEvent } from '../lib/guidedRun';
import { ReplaySource } from '../lib/sources';
import {
  cardPose,
  checkShareInput,
  clipWindow,
  countAt,
  frameAt,
  heldOf,
  type ShareStats,
} from '../lib/share/reel';
import { cardText } from '../lib/share/card';
import { frames } from './helpers';

const PLANK = EXERCISES.plank!;
type Bend = (lm: Array<{ x: number; y: number; v: number }>) => void;
const ASPECT = 640 / 360;

/** Hips lowered until shoulder-hip-ankle is bent by about `deg`. */
const sag =
  (deg: number): Bend =>
  (lm) => {
    for (const [s, h, k, a] of [
      [11, 23, 25, 27],
      [12, 24, 26, 28],
    ] as const) {
      const [S, H, K, A] = [lm[s]!, lm[h]!, lm[k]!, lm[a]!];
      const bent = () => {
        const u = [(S.x - H.x) * ASPECT, S.y - H.y];
        const w = [(A.x - H.x) * ASPECT, A.y - H.y];
        const cos =
          (u[0]! * w[0]! + u[1]! * w[1]!) /
          Math.hypot(u[0]!, u[1]!) /
          Math.hypot(w[0]!, w[1]!);
        return 180 - (Math.acos(Math.max(-1, cos)) * 180) / Math.PI;
      };
      const line = S.y + ((A.y - S.y) * (H.x - S.x)) / (A.x - S.x);
      let [lo, hi] = [0, 0.4];
      for (let i = 0; i < 30; i++) {
        H.y = line + (lo + hi) / 2;
        if (bent() > deg) hi = (lo + hi) / 2;
        else lo = (lo + hi) / 2;
      }
      K.y = H.y + ((A.y - H.y) * (K.x - H.x)) / (A.x - H.x);
    }
  };
/** The same body with the knees on the floor. */
const kneel: Bend = (lm) => {
  for (const [k, toe] of [
    [25, 31],
    [26, 32],
  ] as const)
    lm[k]!.y = Math.max(lm[toe]!.y, lm[13]!.y);
};
/** Every point near the floor. */
const lie: Bend = (lm) => {
  const floor = Math.max(lm[13]!.y, lm[31]!.y);
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 29, 30])
    lm[i]!.y = floor - 0.02;
};

/** The preview set there and back for as long as asked, bent in parts. */
function bent(parts: Array<[ms: number, bend?: Bend]>): PoseFrame[] {
  const src = frames('plank');
  const out: PoseFrame[] = [];
  let t = 0;
  for (const [ms, bend] of parts)
    for (const end = t + ms; t < end; t += 33) {
      const k = out.length % (2 * (src.length - 1));
      const f = src[k < src.length ? k : 2 * (src.length - 1) - k]!;
      const lm = f.lm.map((p) => ({ ...p }));
      bend?.(lm);
      out.push({ ...f, t, lm });
    }
  return out;
}

/** One set (or more) to the end; the source starts again with each set. */
function hold(parts: Array<[number, Bend?]>, holdSec: number, sets = 1) {
  const events: GuidedEvent[] = [];
  const seen: Array<{ t: number; card: string | null; hint: string | null }> =
    [];
  const run = new GuidedRun({
    def: PLANK,
    plan: { sets, holdSec, restSec: 15 },
    locale: 'vi',
    source: new ReplaySource(bent(parts)),
    onEvent: (e) => events.push(e),
  });
  run.begin(0);
  let t = 0;
  let start: number | null = null;
  for (; t < 300_000 && run.snapshot().workout.step !== 'summary'; t += 33) {
    run.tick(t);
    const s = run.snapshot();
    if (s.workout.step !== 'set' || !s.session) continue;
    start ??= t;
    seen.push({
      t: t - start,
      card: s.session.correction?.text ?? null,
      hint: s.session.hint?.kind ?? null,
    });
  }
  const s = run.snapshot();
  return {
    run,
    summary: s.workout.summary!,
    last: s.lastSet!.summary!,
    seen,
    said: events.flatMap((e) => (e.kind === 'line' ? [e.line] : [])),
  };
}
const share = (seen: Array<{ card: string | null }>) =>
  seen.filter((x) => x.card !== null).length / seen.length;
const plan = (holdSec: number) => ({
  sets: 1,
  reps: null,
  holdSec,
  restSec: 15,
});

describe('a plank with sagging hips (M1, M2)', () => {
  let all: ReturnType<typeof hold>;
  let late: ReturnType<typeof hold>;
  beforeAll(() => {
    all = hold([[40_000, sag(18)]], 20);
    late = hold([[9000], [40_000, sag(18)]], 20);
  });

  it('keeps the correction for as long as the hips sag', () => {
    // Also when they sagged before the "go".
    expect(share(all.seen)).toBeGreaterThan(0.9);
    const from = late.seen.find((x) => x.card !== null)!.t;
    expect(from).toBeGreaterThan(2000);
    expect(share(late.seen.filter((x) => x.t >= from))).toBe(1);
    expect(all.seen.find((x) => x.card)!.card).toMatch(
      /^Siết bụng, nâng hông lên thẳng hàng: 1\d°, nên ≤ 12°$/
    );
  });

  it('takes the correction away once the hips are up', () => {
    const r = hold([[9000], [6000, sag(18)], [40_000]], 20);
    const shown = r.seen.filter((x) => x.card !== null);
    expect(shown.at(-1)!.t - shown[0]!.t).toBeLessThan(7500);
    expect(r.last.mainCorrection).toMatch(/^Siết bụng/);
  });

  it('names it in the rest and in the summary, with the usual number', () => {
    for (const r of [all, late]) {
      expect(r.last.mainCorrection).toMatch(/^Siết bụng.*: 1[78]°/);
      expect(r.summary.correction).toBe(r.last.mainCorrection);
    }
    expect(hold([[40_000]], 10).summary.correction).toBeNull();
  });

  it('does not ask for more after it, now or on the next visit', () => {
    const easy = {
      ...all.summary,
      sets: all.summary.sets.map((x) => ({ ...x, effort: 'easy' as const })),
    };
    const at = Date.UTC(2026, 11, 23);
    const a = adviceAfter(plan(20), easy, [], PLANK, 'x', at);
    expect(a).toMatchObject({ kind: 'same', reasons: ['form'] });
    expect(adviceText(a, GUIDANCE.advice, 'vi').reasons[0]).not.toMatch(/lần/);
    const saved = toSaved(
      'x',
      new Date(at).toISOString(),
      'plank',
      plan(20),
      easy
    );
    expect(suggestionFor([saved], PLANK, at + 1000)!.advice).toEqual(a);
    // What a kept hold tells about the person (ADR-0035 point 2).
    expect(Object.keys(saved.sets[0]!.hold!).sort()).toEqual([
      'danger',
      'faultMs',
      'seen',
    ]);
  });

  it('one dangerous sag is said aloud, also when it began before the go', () => {
    const r = hold([[40_000, sag(30)]], 10);
    expect(r.said.filter((l) => l.priority === 'safety')).toHaveLength(1);
    expect(r.seen.at(-1)!.card).toMatch(/^Hông võng nhiều/);
    const some = hold([[8000], [5000, sag(30)], [60_000]], 15);
    expect(some.summary.sets[0]!.hold!.danger).toBe(true);
    expect(
      adviceAfter(
        plan(15),
        {
          ...some.summary,
          sets: some.summary.sets.map((x) => ({ ...x, effort: 'easy' })),
        },
        [],
        PLANK,
        'x',
        0
      )
    ).toMatchObject({ kind: 'same', reasons: ['form'] });
  });
});

describe('a clock that stands still says why (M3)', () => {
  it('a plank on the knees', () => {
    const r = hold([[30_000, kneel]], 10);
    expect(r.last.heldMs).toBe(0);
    const from = r.seen.find((x) => x.hint !== null)!;
    expect(from).toMatchObject({ hint: 'stopped' });
    expect(from.t).toBeLessThan(2000);
    expect(r.seen.at(-1)!.hint).toBe('stopped');
    expect(
      stoppedText(r.summary.sets, 'plank', SESSION_CONTENT.coverage, 'vi')
    ).toMatch(
      /^Có (29|30) giây đồng hồ không chạy vì chưa đúng tư thế: cần gối rời sàn và thân thẳng\.$/
    );
  });

  it('says nothing about it while the clock runs, nor for getting up', () => {
    const r = hold([[40_000]], 10);
    expect(r.seen.every((x) => x.hint === null)).toBe(true);
    expect(
      stoppedText(r.summary.sets, 'plank', SESSION_CONTENT.coverage, 'vi')
    ).toBeNull();
  });
});

describe('card and clip of a hold (M4)', () => {
  const STATS: ShareStats = {
    exercise: 'plank',
    name: 'Plank',
    counted: 0,
    goodForm: null,
    heldSec: 11,
    tempo: null,
    sets: 1,
    link: 'https://example.org/',
    challenge: null,
  };

  it('counts the time held, not the time since it began', () => {
    const r = hold([[10_000], [20_000, lie], [40_000]], 11);
    const reel = r.run.reels()[0]!;
    expect(() => checkShareInput({ reel, stats: STATS })).not.toThrow();
    // The set goes on for a moment after its target; the summary, too.
    const total = Math.floor(r.summary.heldMs! / 1000);
    expect(total).toBe(12);
    const win = clipWindow(reel)!;
    expect(countAt(reel, win.to)).toBe(total);
    expect(win.to - win.from).toBeGreaterThanOrEqual(5000);
    // The clock stands still while the person lies down.
    const counts = reel.frames.map((f) => countAt(reel, f.t));
    expect(Math.max(...counts)).toBe(total);
    expect(heldOf(reel)).toBe(r.summary.heldMs);
    // The picture is of the plank: shoulders well above the elbows.
    const lm = cardPose(reel)!.xyv;
    expect(lm[3 * 13 + 1]! - lm[3 * 11 + 1]!).toBeGreaterThan(0.05);
    const at = frameAt(reel, cardPose(reel)!.t + 500)!;
    expect(at.held).toBeGreaterThan(cardPose(reel)!.held!);
  });

  it('a card of several sets says that it adds them up', () => {
    expect(cardText(STATS, 'vi').bigLabel).toBe('giây giữ');
    expect(cardText({ ...STATS, sets: 3 }, 'vi').bigLabel).toBe(
      'giây giữ, cộng 3 hiệp'
    );
  });
});
