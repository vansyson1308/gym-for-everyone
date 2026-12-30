/**
 * A plank that is not held well (R23, first independent review): the
 * preview set's real joints, bent on purpose. They show what the app does
 * with such a pose, not how often people hold it.
 */
import { beforeAll, describe, expect, it } from '@jest/globals';
import type { PoseFrame } from '@gfe/core';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  adviceAfter,
  adviceText,
  stoppedText,
  suggestionFor,
  toSaved,
  withTime,
} from '@gfe/session';
import { EXERCISES, GUIDANCE, SESSION_CONTENT } from '../lib/content';
import { GuidedRun, type GuidedEvent } from '../lib/guidedRun';
import { cardOf } from '../lib/messages';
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
import { clip, frames } from './helpers';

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
/** Down on the knees, straight from the shoulders to them, shins back. */
const onKnees: Bend = (lm) => {
  const floor = Math.max(lm[13]!.y, lm[31]!.y);
  for (const [s, h, k, a] of [
    [11, 23, 25, 27],
    [12, 24, 26, 28],
  ] as const) {
    const [S, H, K, A] = [lm[s]!, lm[h]!, lm[k]!, lm[a]!];
    K.y = floor - 0.01;
    H.y = S.y + ((K.y - S.y) * (H.x - S.x)) / (K.x - S.x);
    A.y = floor - 0.02;
  }
};
/** Every point near the floor. */
const lie: Bend = (lm) => {
  const floor = Math.max(lm[13]!.y, lm[31]!.y);
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 29, 30])
    lm[i]!.y = floor - 0.02;
};

/** These joints out of the picture, as a detector guesses them then. */
const below =
  (joints: readonly number[]): Bend =>
  (lm) => {
    for (const i of joints) Object.assign(lm[i]!, { y: 1.04, v: 0.05 });
  };
const FEET = [27, 28, 29, 30, 31, 32];
const FOREARMS = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
/** Nobody in the picture. */
const nobody: Bend = (lm) => {
  for (const p of lm) p.v = 0;
};

type Setup = { sets?: number; src?: PoseFrame[]; stepMs?: number };

/** The preview set there and back for as long as asked, bent in parts. */
function bent(
  parts: Array<[ms: number, bend?: Bend]>,
  { src = frames('plank'), stepMs = 33 }: Setup
): PoseFrame[] {
  const out: PoseFrame[] = [];
  let t = 0;
  for (const [ms, bend] of parts)
    for (const end = t + ms; t < end; t += stepMs) {
      const k = out.length % (2 * (src.length - 1));
      const f = src[k < src.length ? k : 2 * (src.length - 1) - k]!;
      const lm = f.lm.map((p) => ({ ...p }));
      bend?.(lm);
      out.push({ ...f, t, lm });
    }
  return out;
}

type Seen = {
  t: number;
  card: string | null;
  hint: string | null;
  say: string | null;
  coach: string | null;
  stopped: boolean;
  about: string | null;
};
/** Frames in which the clock stands still and the card does not say why. */
const silent = (seen: readonly Seen[]) =>
  seen.filter(
    (x) => x.stopped && !['safety', 'timer', 'stopped'].includes(x.about ?? '')
  );

/** One set (or more) to the end; the source starts again with each set. */
function hold(
  parts: Array<[number, Bend?]>,
  holdSec: number,
  setup: Setup = {}
) {
  const { sets = 1 } = setup;
  const events: GuidedEvent[] = [];
  const seen: Seen[] = [];
  const run = new GuidedRun({
    def: PLANK,
    plan: { sets, holdSec, restSec: 15 },
    locale: 'vi',
    source: new ReplaySource(bent(parts, setup)),
    onEvent: (e) => events.push(e),
  });
  run.begin(0);
  let t = 0;
  let start: number | null = null;
  for (; t < 300_000 && run.snapshot().workout.step !== 'summary'; t += 33) {
    run.tick(t);
    const s = run.snapshot();
    // The preparation is not content with this: skipped, as anyone may.
    if (s.workout.step === 'precheck' && t > 6000) run.skip(t);
    if (s.workout.step !== 'set' || !s.session) continue;
    start ??= t;
    seen.push({
      t: t - start,
      card: s.session.correction?.text ?? null,
      hint: s.session.hint?.kind ?? null,
      say: s.session.hint?.text ?? null,
      coach: s.session.coach?.text ?? null,
      stopped: s.session.hold!.stopped,
      about: cardOf(s.session)?.about ?? null,
    });
  }
  // R24 (QC-R23 M4), in every scenario of this file.
  expect(silent(seen)).toEqual([]);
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
const why = (r: ReturnType<typeof hold>) =>
  stoppedText(r.summary.sets, 'plank', SESSION_CONTENT.coverage, 'vi');
const nextAfter = (
  r: ReturnType<typeof hold>,
  holdSec: number,
  effort: 'easy' | 'hard' = 'easy'
) =>
  adviceAfter(
    plan(holdSec),
    {
      ...r.summary,
      sets: r.summary.sets.map((x) => ({ ...x, effort })),
    },
    [],
    PLANK,
    'x',
    0
  );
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
      'outMs',
      'seen',
    ]);
  });

  it('one dangerous sag is said aloud, also when it began before the go', () => {
    const r = hold([[40_000, sag(30)]], 10);
    expect(r.said.filter((l) => l.priority === 'safety')).toHaveLength(1);
    expect(r.seen.at(-1)!.card).toMatch(/^Hông võng nhiều/);
    const some = hold([[8000], [5000, sag(30)], [60_000]], 15);
    expect(some.summary.sets[0]!.hold!.danger).toBe(true);
    expect(nextAfter(some, 15)).toMatchObject({
      kind: 'same',
      reasons: ['form'],
    });
  });

  it('says for how long, in the rest and over all the sets', () => {
    const r = hold([[7000], [7000, sag(18)], [40_000]], 15, { sets: 2 });
    const sec = r.last.mainCorrectionKey!.count;
    expect(sec).toBeGreaterThanOrEqual(6);
    expect(sec).toBeLessThanOrEqual(8);
    // Both sets play the same frames; a set's own number is not the sum.
    expect(r.summary.correctionSec).toBeGreaterThan(sec);
    expect(
      withTime(
        r.summary.correction!,
        r.summary.correctionSec,
        SESSION_CONTENT.coverage,
        'vi'
      )
    ).toMatch(/°, nên ≤ 12°, trong 1\d giây$/);
  });

  it('the clock of a dangerous sag is said to stand still, and is timed', () => {
    const r = hold([[8000], [12_000, sag(30)], [40_000]], 15);
    const danger = r.seen.filter((x) => x.card?.startsWith('Hông võng nhiều'));
    expect(danger.filter((x) => x.stopped).length).toBeGreaterThan(200);
    expect(r.summary.sets[0]!.hold!.outMs).toBeGreaterThan(7000);
    expect(why(r)).toMatch(
      /^Có \d+ giây đồng hồ không chạy vì chưa đúng tư thế/
    );
  });

  it('the warning leaves the screen once the hips are up again', () => {
    const r = hold([[8000], [6000, sag(30)], [60_000]], 40);
    const shown = r.seen.filter((x) => x.coach?.startsWith('Dừng lại chút'));
    const danger = r.seen.filter((x) => x.card?.startsWith('Hông võng nhiều'));
    expect(shown.length).toBeGreaterThan(60);
    expect(shown.at(-1)!.t).toBeLessThan(danger.at(-1)!.t + 3000);
    // Spoken once, all the same.
    expect(r.said.filter((l) => l.priority === 'safety')).toHaveLength(1);
  });

  it('a limit and a value never read as the same number', () => {
    for (const deg of [12.3, 12.6, 13, 24]) {
      const card = hold([[20_000, sag(deg)]], 10).last.mainCorrection;
      if (card === null) continue;
      const [, value] = /: ([\d,]+)°, nên ≤ 12°$/.exec(card)!;
      expect(Number(value!.replace(',', '.'))).toBeGreaterThan(12);
    }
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
    expect(why(r)).toMatch(
      /^Có (29|30) giây đồng hồ không chạy vì chưa đúng tư thế: cần gối rời sàn và thân thẳng\.$/
    );
  });

  it('says nothing about it while the clock runs, nor for getting up', () => {
    const r = hold([[40_000]], 10);
    expect(r.seen.every((x) => x.hint === null && !x.stopped)).toBe(true);
    expect(why(r)).toBeNull();
  });

  // Second independent review: the camera's trouble was told as the person's.
  it.each([
    ['feet', 'bàn chân', below(FEET)],
    ['arms', 'tay', below(FOREARMS)],
  ] as const)('%s out of the picture are not a wrong posture', (_, vi, b) => {
    const r = hold([[7000], [20_000, b], [40_000]], 15);
    const at = r.seen.filter((x) => x.stopped);
    expect(at.length).toBeGreaterThan(450);
    const told = at.filter((x) => x.hint !== null);
    expect(told.length).toBeGreaterThan(450);
    for (const x of told)
      expect(x.say).toMatch(
        new RegExp(`^Đồng hồ đang dừng, chưa thấy rõ ${vi}: .*${vi}$`)
      );
    expect(why(r)).toMatch(
      new RegExp(
        `^Có \\d+ giây đồng hồ không chạy vì camera chưa thấy rõ ${vi}\\.$`
      )
    );
    expect(r.summary.sets[0]!.hold!.outMs).toBe(0);
  });

  it('the preparation asks for the joints that the clock needs', () => {
    const items = (b?: Bend) => {
      const run = new GuidedRun({
        def: PLANK,
        plan: { sets: 1, holdSec: 10, restSec: 15 },
        locale: 'vi',
        source: new ReplaySource(bent([[900, b]], {})),
      });
      run.begin(0);
      for (let t = 0; t < 600; t += 33) run.tick(t);
      return run.snapshot().precheck.find((x) => x.id === 'inFrame')!;
    };
    expect(items()).toMatchObject({ ok: true, fix: null });
    expect(items(below(FOREARMS))).toMatchObject({
      ok: false,
      fix: expect.stringContaining('chưa rõ tay'),
    });
  });

  it('nobody there, and a view that cannot be measured', () => {
    const gone = hold([[7000], [12_000, nobody], [40_000]], 15);
    expect(gone.seen.some((x) => x.hint === 'person')).toBe(true);
    expect(why(gone)).toMatch(
      /^Có 1\d giây đồng hồ không chạy vì camera không thấy bạn\.$/
    );
    // The top of a push-up filmed from the front, held.
    const front = hold([[30_000]], 15, {
      src: clip('pushup', 'pushup-mmfit-w20-s1').slice(0, 20),
    });
    expect(front.last.heldMs).toBe(0);
    expect(front.seen.at(-1)!.hint).toBe('view');
    expect(why(front)).toMatch(
      /^Có \d+ giây đồng hồ không chạy vì góc máy này chưa đo được\.$/
    );
  });

  it('too few pictures are not a person who left', () => {
    const r = hold([[60_000]], 15, { stepMs: 334 });
    const hints = new Set(r.seen.map((x) => x.hint));
    expect([...hints].filter((x) => x !== null)).toEqual(['slow']);
    expect(why(r)).toMatch(
      /^Có \d+ giây đồng hồ không chạy vì máy đọc quá ít hình\.$/
    );
  });

  it('a hold in pieces is not a reason for more', () => {
    const r = hold(
      [[5000], [3000, kneel], [5000], [3000, kneel], [40_000]],
      14
    );
    expect(r.last.heldMs).toBeGreaterThanOrEqual(14_000);
    expect(r.summary.sets[0]!.hold!.outMs).toBeGreaterThanOrEqual(5000);
    expect(why(r)).not.toBeNull();
    const a = nextAfter(r, 14);
    expect(a).toMatchObject({ kind: 'same', reasons: ['pieces'] });
    expect(adviceText(a, GUIDANCE.advice, 'vi').reasons[0]).toMatch(
      /liền mạch/
    );
    expect(nextAfter(hold([[40_000]], 14), 14).kind).toBe('more');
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

/** Third independent review of R23: `b` in 3 of 10 frames, singly. */
const nowAndThen = (b: Bend): Bend => {
  let n = 0;
  return (lm) => {
    if ([0, 3, 7].includes(n++ % 10)) b(lm);
  };
};
const cards = (r: ReturnType<typeof hold>) =>
  r.seen.flatMap((x) => (x.card ? [x.card] : []));

describe('a clock that stands still never keeps quiet (R24)', () => {
  const both =
    (...bends: Bend[]): Bend =>
    (lm) =>
      bends.forEach((b) => b(lm));
  const seldom = nowAndThen(below(FEET));
  it.each<[string, Array<[number, Bend?]>]>([
    ['on the knees, legs hidden now and then', [[40_000, both(kneel, seldom)]]],
    ['lying, legs hidden now and then', [[40_000, both(lie, seldom)]]],
    [
      'the same after a while of plank',
      [[6000], [20_000, both(kneel, nowAndThen(below(FEET)))], [30_000]],
    ],
    [
      'lying, forearms hidden now and then',
      [[6000], [20_000, both(lie, nowAndThen(below(FOREARMS)))], [30_000]],
    ],
    [
      'nobody found now and then',
      [[6000], [20_000, both(kneel, nowAndThen(nobody))], [30_000]],
    ],
    [
      'something to correct while the feet are hidden',
      [[8000, sag(18)], [20_000, both(sag(18), below(FEET))], [30_000]],
    ],
    [
      'a dangerous sag, the feet hidden now and then',
      [[8000], [15_000, both(sag(30), nowAndThen(below(FEET)))], [30_000]],
    ],
  ])('%s', (_, parts) => {
    // `hold` itself looks at every frame.
    const { seen } = hold(parts, 14);
    const at = seen.filter((x) => x.stopped);
    expect(at.length).toBeGreaterThan(300);
    // A line stays long enough to be read.
    let since = 0;
    let turns = 0;
    at.forEach((x, i) => {
      if (i === 0 || x.say === at[i - 1]!.say) return;
      turns++;
      expect(x.t - since).toBeGreaterThan(700);
      since = x.t;
    });
    expect(turns).toBeLessThan(4);
  });

  it('one empty picture now and then does not hide what is wrong (F8)', () => {
    const lost: Bend = (() => {
      let i = 0;
      return (lm) => {
        if (i++ % 57 === 0) nobody(lm);
      };
    })();
    const { seen } = hold([[8000], [40_000, both(kneel, lost)]], 20);
    const at = seen.filter((x) => x.stopped);
    expect(at.length).toBeGreaterThan(900);
    // Not "hold still for a moment" for all of it.
    expect(at.filter((x) => x.hint === 'settling')).toEqual([]);
    expect(at.filter((x) => x.hint === 'stopped')).toHaveLength(at.length);
  });

  it('nor does it speak of a stop while the clock runs', () => {
    const { seen } = hold([[6000], [6000, kneel], [40_000]], 20);
    const line = /^Đồng hồ đang dừng/;
    expect(seen.some((x) => line.test(x.say ?? ''))).toBe(true);
    expect(seen.filter((x) => !x.stopped && line.test(x.say ?? ''))).toEqual(
      []
    );
  });
});

describe('a plank that the camera hardly sees (R24, QC-R23 5.6)', () => {
  /** `b` in all but the first `k` of every `n` frames. */
  const only = (k: number, n: number, b: Bend): Bend => {
    let i = 0;
    return (lm) => {
      if (i++ % n >= k) b(lm);
    };
  };

  it.each<[string, number, number, Bend, RegExp]>([
    ['nobody in 20 of 21 frames', 1, 21, nobody, /camera không thấy bạn\.$/],
    ['nobody in 2 of 3 frames', 1, 3, nobody, /camera không thấy bạn\.$/],
    ['no feet in 9 of 10', 1, 10, below(FEET), /chưa thấy rõ bàn chân\.$/],
  ])('%s: no full time, and the reason is said', (_, k, n, b, told) => {
    const r = hold([[7000], [120_000, only(k, n, b)]], 40);
    // What was seen before, and the moment it takes to be sure.
    expect(r.last.heldMs).toBeLessThan(11_000);
    const at = r.seen.filter((x) => x.t > 9000);
    expect(at.filter((x) => x.stopped).length / at.length).toBeGreaterThan(0.9);
    expect(why(r)).toMatch(told);
    expect(nextAfter(r, 40).reasons).toEqual(['cameraShort']);
  });

  it.each([
    [25, 19],
    [24, 18],
    [20, 15],
    [15, 12],
    [10, 8],
    [1000 / 33, 23],
  ])('at %d pictures a second, one of %i (independent review F2)', (fps, n) => {
    const r = hold([[45_000, only(1, n, nobody)]], 40, { stepMs: 1000 / fps });
    expect(r.last.heldMs).toBeLessThan(3000);
    expect(why(r)).toMatch(/^Có 4\d giây .* camera không thấy bạn\.$/);
  });

  it('close to the limit the clock does not go on and off (F3)', () => {
    let x = 5;
    const dice = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (const [seen, stepMs] of [
      [0.5, 33],
      [0.55, 67],
      [0.6, 100],
    ] as const) {
      const r = hold(
        [
          [
            45_000,
            (lm) => {
              if (dice() >= seen) nobody(lm);
            },
          ],
        ],
        40,
        { stepMs }
      );
      const turns = r.seen.filter(
        (s, i) => i > 0 && s.stopped !== r.seen[i - 1]!.stopped
      );
      expect(turns.length).toBeLessThan(8);
      expect(r.last.heldMs).toBeGreaterThan(36_000);
    }
  });

  it('what it did not see is not a reason to ask for less (F4)', () => {
    const r = hold([[3000], [40_500, only(1, 11, nobody)]], 40);
    expect(r.last.heldMs).toBeLessThan(8000);
    expect(nextAfter(r, 40, 'hard').reasons).toEqual(['hard', 'cameraShort']);
    // Gone, and seen again near the phone: that is the walk to it.
    const away = hold([[16_000], [6500, nobody], [1000, kneel]], 20);
    expect(nextAfter(away, 20, 'hard').reasons).toEqual([
      'hard',
      'missedTarget',
    ]);
  });

  it('short gaps in a near-complete hold are not charged to the person (R25)', () => {
    // The same short in-flight loss, never the walk to the phone.
    const r = hold([[15_000], [1200, below(FEET)], [24_150]], 40);
    const s = r.summary.sets[0]!;
    expect(s.heldMs).toBeLessThan(40_000);
    expect(s.blindMs).toBeGreaterThan(0);
    expect(s.blindMs).toBeLessThan(5000);
    expect((s.heldMs ?? 0) + s.blindMs).toBeGreaterThanOrEqual(40_000);
    expect(nextAfter(r, 40, 'hard')).toMatchObject({
      kind: 'moreRest',
      reasons: ['hard', 'cameraShort'],
      plan: { holdSec: 40 },
    });
  });

  it('half of the frames and more: the time counts as before', () => {
    const clean = hold([[60_000]], 20).seen.at(-1)!.t;
    for (const [k, n] of [
      [1, 2],
      [3, 5],
      [2, 3],
      [11, 20],
    ] as const) {
      const r = hold([[3000], [60_000, only(k, n, nobody)]], 20);
      expect(r.seen.at(-1)!.t).toBeLessThan(clean + 1500);
      expect(why(r)).toBeNull();
    }
  });

  it('the clock goes on once the camera sees enough again', () => {
    const r = hold([[7000], [10_000, only(1, 10, nobody)], [40_000]], 20);
    expect(r.last.heldMs).toBeGreaterThanOrEqual(20_000);
    const last = r.seen.findLast((x) => x.stopped)!;
    // Half a window of good pictures.
    expect(last.t).toBeLessThan(17_000 + 1600);
  });

  it('a real absence is over at once when the person is back', () => {
    const r = hold([[7000], [5000, nobody], [40_000]], 20);
    const last = r.seen.findLast((x) => x.stopped)!;
    // The posture gate opens after 0.3 s, as before.
    expect(last.t).toBeLessThan(12_400);
  });

  it('hips sunk far are said aloud also when half of it is not seen', () => {
    const half = only(1, 2, nobody);
    const r = hold(
      [
        [7000],
        [
          20_000,
          (lm) => {
            sag(30)(lm);
            half(lm);
          },
        ],
      ],
      40
    );
    expect(r.said.filter((l) => l.priority === 'safety')).toHaveLength(1);
  });
});

describe('hips on the floor, real joints (R24, QC-R23 5.5)', () => {
  /** The joints of a clip, once to its end and then again. */
  const real = (src: PoseFrame[]): Bend => {
    let k = 0;
    return (lm) => {
      const f = src[k++ % src.length]!;
      // The clip's picture is narrower than the preview set's.
      const wide = f.width / f.height / ASPECT;
      lm.forEach((p, i) => {
        const { x, y, v } = f.lm[i]!;
        Object.assign(p, { x: 0.5 + (x - 0.5) * wide, y, v });
      });
    };
  };
  const prone = (id: string): PoseFrame[] =>
    (
      JSON.parse(
        readFileSync(
          path.resolve(
            __dirname,
            `../../../../fixtures/_prone/prone-dvids-${id}.landmarks.json`
          ),
          'utf8'
        )
      ) as { frames: PoseFrame[] }
    ).frames;

  // Propped on the forearms, and on straight arms: with the hips on the mat
  // the trunk looks as short as from the front.
  it.each(['154524-prop', '154524-cobra-c'])(
    '%s: says the safety line, and never to turn the phone',
    (id) => {
      const r = hold([[14_000], [6000, real(prone(id))]], 20);
      const safety = r.said.filter((l) => l.priority === 'safety');
      expect(safety[0]!.text).toMatch(/nâng hông lên/);
      expect(r.seen.filter((x) => x.about === 'safety').length).toBeGreaterThan(
        30
      );
      expect(r.last.hold!.danger).toBe(true);
      // The phone stands where it stood when the clock ran (F8).
      expect(r.seen.filter((x) => x.hint === 'view')).toEqual([]);
      expect(why(r)).toMatch(/chưa đúng tư thế: cần gối rời sàn/);
      expect(why(r)).not.toMatch(/góc máy/);
    }
  );

  it('somebody who has rested and then stretches is not told of it (F7)', () => {
    const stretch = clip('_negative', 'neg-mmfit-w19-floor-stretch');
    const from = stretch[0]!.t + 3000;
    const r = hold(
      [
        [10_000],
        [8000, onKnees],
        [12_000, real(stretch.filter((f) => f.t >= from))],
      ],
      40
    );
    expect(r.said.filter((l) => l.priority === 'safety')).toEqual([]);
    expect(r.seen.filter((x) => x.about === 'safety')).toEqual([]);
  });
});

describe('a plank that is not one for a while (third review)', () => {
  it('knees on the floor are not sagging hips', () => {
    const r = hold([[6000], [12_000, onKnees], [40_000]], 12);
    expect(cards(r)).toEqual([]);
    expect(r.said.filter((l) => l.priority === 'safety')).toEqual([]);
    expect(r.summary.correction).toBeNull();
    // What it does say: the knees.
    expect(r.seen.filter((x) => x.hint === 'stopped').length).toBeGreaterThan(
      200
    );
    expect(why(r)).toMatch(/cần gối rời sàn và thân thẳng\.$/);
  });

  it('hips on the way to the floor before the clock ever ran', () => {
    const r = hold([[30_000, sag(40)]], 10);
    expect(r.last.heldMs).toBe(0);
    expect(r.said.filter((l) => l.priority === 'safety')).toHaveLength(1);
    expect(r.seen.at(-1)!.card).toMatch(/^Hông võng nhiều/);
  });

  it('feet missing in single frames cost no time', () => {
    const took = (b?: Bend) => hold([[3000], [60_000, b]], 15).seen.at(-1)!.t;
    const clean = took();
    expect(took(nowAndThen(below(FEET)))).toBeLessThan(clean + 500);
    expect(took(nowAndThen(nobody))).toBeLessThan(clean + 500);
    // Short stretches that show a wrong posture are not given back.
    let n = 0;
    const down: Bend = (lm) => {
      if (n++ % 30 < 12) onKnees(lm);
    };
    expect(took(down)).toBeGreaterThan(clean * 1.3);
  });

  it('nor a fault its time, nor a long gap its reason', () => {
    const r = hold([[3000], [60_000, nowAndThen(below(FEET))]], 15);
    expect(r.summary.correction).toBeNull();
    const low = hold(
      [
        [3000],
        [
          60_000,
          (() => {
            const gap = nowAndThen(below(FEET));
            return (lm) => {
              sag(18)(lm);
              gap(lm);
            };
          })(),
        ],
      ],
      15
    );
    expect(low.last.mainCorrection).toMatch(/^Siết bụng.*: 1\d°/);
    expect(low.last.mainCorrectionKey!.count).toBeGreaterThanOrEqual(11);
    // Longer than the hold forgives: nobody knows, so it does not count.
    const gap = hold([[6000], [3000, below(FEET)], [40_000]], 12);
    expect(gap.seen.at(-1)!.t).toBeGreaterThan(12_000 + 2800);
  });

  it('getting down on the floor is no break of the hold', () => {
    const r = hold([[9000, lie], [40_000]], 14);
    expect(why(r)).toBeNull();
    expect(r.summary.sets[0]!.hold!.outMs).toBe(0);
    expect(nextAfter(r, 14).kind).toBe('more');
  });

  it('no old number once the hips are up', () => {
    const r = hold([[6000], [5000, sag(30)], [40_000]], 25);
    const over = r.seen.findLast((x) => x.card?.startsWith('Hông võng nhiều'))!;
    const after = r.seen.filter((x) => x.t > over.t);
    expect(after.length).toBeGreaterThan(300);
    expect(after.filter((x) => x.card !== null)).toEqual([]);
  });

  it('time the camera lost is not held against the person', () => {
    // Up before the clock says 20, because the feet were out of the picture.
    const run = new GuidedRun({
      def: PLANK,
      plan: { sets: 1, holdSec: 20, restSec: 15 },
      locale: 'vi',
      source: new ReplaySource(bent([[5000], [9000, below(FEET)], [7000]], {})),
    });
    run.begin(0);
    let t = 0;
    for (; run.snapshot().workout.step !== 'summary'; t += 33) run.tick(t);
    run.rate(0, 'hard');
    const s = run.snapshot().workout.summary!;
    expect(s.heldMs).toBeLessThan(13_000);
    expect(s.sets[0]!.blindMs).toBeGreaterThan(8000);
    const a = adviceAfter(plan(20), s, [], PLANK, 'x', 0);
    expect(a.reasons).toEqual(['hard', 'cameraShort']);
    expect(a.plan!.holdSec).toBe(20);
    const saved = toSaved('x', new Date(0).toISOString(), 'plank', plan(20), s);
    expect(saved.sets[0]!.blindMs).toBe(s.sets[0]!.blindMs);
    expect(suggestionFor([saved], PLANK, 1000)!.advice).toEqual(a);
  });

  it.each([5000, 6500, 8000])(
    'up at 16 of 20 s and gone for %i ms: the camera missed no four (R24)',
    (ms) => {
      const run = new GuidedRun({
        def: PLANK,
        plan: { sets: 1, holdSec: 20, restSec: 15 },
        locale: 'vi',
        source: new ReplaySource(bent([[16_300], [ms, nobody]], {})),
      });
      run.begin(0);
      for (let t = 0; run.snapshot().workout.step !== 'summary'; t += 33)
        run.tick(t);
      run.rate(0, 'hard');
      const s = run.snapshot().workout.summary!;
      expect(s.heldMs).toBeGreaterThan(14_000);
      expect(s.heldMs).toBeLessThan(17_000);
      const a = adviceAfter(plan(20), s, [], PLANK, 'x', 0);
      expect(a).toMatchObject({
        kind: 'less',
        reasons: ['hard', 'missedTarget'],
      });
    }
  );

  it('a hold put together with the pause button is in pieces', () => {
    const paused = (at: number | null) => {
      const run = new GuidedRun({
        def: PLANK,
        plan: { sets: 1, holdSec: 12, restSec: 15 },
        locale: 'vi',
        source: new ReplaySource(bent([[60_000]], {})),
      });
      run.begin(0);
      let go: number | null = null;
      for (let t = 0; run.snapshot().workout.step !== 'summary'; t += 33) {
        run.tick(t);
        const w = run.snapshot().workout;
        if (w.step !== 'set') continue;
        go ??= t;
        if (at === null) continue;
        if (!w.pause && t - go >= at && t - go < at + 33) run.pause(t);
        if (w.pause?.resuming === null && t - go > at + 20_000) run.resume(t);
      }
      run.rate(0, 'easy');
      const s = run.snapshot().workout.summary!;
      return { s, a: adviceAfter(plan(12), s, [], PLANK, 'x', 0) };
    };
    expect(paused(null).a.kind).toBe('more');
    const broken = paused(6000);
    expect(broken.s.sets[0]!.hold!.outMs).toBeGreaterThan(19_000);
    expect(broken.a).toMatchObject({ kind: 'same', reasons: ['pieces'] });
    // Before the hold had begun it breaks nothing.
    expect(paused(0).a.kind).toBe('more');
  });
});
