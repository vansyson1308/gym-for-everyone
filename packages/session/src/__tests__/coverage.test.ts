import { describe, expect, it } from '@jest/globals';
import { SetSession } from '../session';
import {
  commentScope,
  coverageLines,
  goodFormOfAll,
  hintKind,
  HINT_AFTER_MS,
  noCorrectionText,
} from '../coverage';
import { setResult, summarizeWorkout } from '../workout';
import { CONTENT, CUES, def, plannedSquat, runSession, snap } from './helpers';

const SQUAT = def('squat');
const C = CONTENT.coverage;
const FEET = new Set([29, 30, 31, 32]);
const plan = Array.from({ length: 6 }, () => ({ downMs: 1000, upMs: 900 }));
type Frames = ReturnType<typeof plannedSquat>;
/** The same set with the feet out of the camera's sight from `from` on. */
const noFeet = (frames: Frames, from: number): Frames =>
  frames.map((f) =>
    f.t < from
      ? f
      : { ...f, lm: f.lm.map((p, i) => (FEET.has(i) ? { ...p, v: 0.05 } : p)) }
  );
const finish = (frames: Frames, locale: 'vi' | 'en' = 'vi') => {
  const r = runSession(frames, { def: SQUAT, targetReps: null, locale });
  return { ...r, end: r.session.finish(frames.at(-1)!.t) };
};

describe('counted and seen are two numbers (SQ-3)', () => {
  it('a set seen whole: every rep can be judged', () => {
    const { end, states } = finish(plannedSquat(plan));
    expect(end.summary).toMatchObject({
      confirmedReps: 6,
      assessedReps: 6,
      goodFormReps: 6,
      missed: [],
    });
    expect(states.every((s) => s.hint === null)).toBe(true);
  });

  it('scenario 06: feet lost half-way: all counted, only the first ones judged', () => {
    const frames = plannedSquat(plan);
    // Rep 4 begins at 1500 + 3 × 2600.
    const { end, states } = finish(noFeet(frames, 1500 + 3 * 2600));
    const s = end.summary!;
    expect(s.confirmedReps).toBe(6);
    expect(s.assessedReps).toBe(3);
    // Not judged is not "bad" and not "good".
    expect(s.goodFormReps).toBe(3);
    expect(s.missed).toEqual([{ n: 3, reason: 'partial', part: 'feet' }]);
    const w = summarizeWorkout([setResult(end), setResult(end)], 'rep');
    expect(coverageLines(w, w.graded, C, 'vi')).toEqual([
      'Đếm được 12 lần.',
      'Quan sát đủ để nhận xét 6 lần.',
      '6 lần chưa rõ bàn chân.',
    ]);
    // No verdict about the heels, and a way to fix the picture.
    const hints = states.flatMap((x) => (x.hint ? [x.hint] : []));
    expect(hints.length).toBeGreaterThan(0);
    expect(new Set(hints.map((h) => h.kind))).toEqual(new Set(['feet']));
    expect(hints[0]!.text).toMatch(/^Chưa thấy rõ bàn chân: /);
    expect(end.transcript.every((l) => !/chân|gót/.test(l.text))).toBe(true);
  });

  it('scenario 12: nothing seen is never reported as good form', () => {
    const { end } = finish(noFeet(plannedSquat(plan), 0));
    const s = end.summary!;
    expect(s).toMatchObject({ confirmedReps: 6, assessedReps: 0 });
    expect(s.goodFormReps).toBe(0);
    const text = noCorrectionText({ assessed: 0 }, true, C, 'vi');
    expect(text).toMatch(/chưa quan sát đủ/);
    expect(noCorrectionText({ assessed: 5 }, true, C, 'vi')).toMatch(
      /^Trong 5 lần quan sát đủ/
    );
  });

  it('no correction from reps that were not seen (review 1, finding 10)', () => {
    const shallow = plan.map((p) => ({ ...p, bottomKnee: 118 }));
    const seen = finish(plannedSquat(shallow));
    // Seen whole, the depth is what to work on, and the coach says so.
    expect(seen.end.summary!.assessedReps).toBe(
      seen.end.summary!.confirmedReps
    );
    expect(seen.end.summary!.mainCorrectionKey?.id).toBe('rom');
    expect(seen.states.some((s) => s.correction?.kind === 'rom')).toBe(true);
    const KNEES = new Set([25, 26]);
    const hidden = finish(
      plannedSquat(shallow).map((f) => ({
        ...f,
        // Barely above what the engine counts from, and not all the time.
        lm: f.lm.map((p, i) =>
          (KNEES.has(i) || FEET.has(i)) && Math.floor(f.t / 100) % 2 === 0
            ? { ...p, v: 0.05 }
            : p
        ),
      }))
    );
    expect(hidden.end.summary!.assessedReps).toBe(0);
    expect(hidden.end.summary!.mainCorrection).toBeNull();
    expect(hidden.states.every((s) => s.correction?.kind !== 'rom')).toBe(true);
  });

  it('an exercise without form rules is counted, not judged', () => {
    const d = def('single-leg-squat');
    const s = new SetSession({ def: d, content: CONTENT, cues: CUES });
    s.update({ t: 0, events: [], snapshot: snap(0), landmarks: null });
    const sum = s.finish(1000).summary!;
    expect(sum).toMatchObject({ graded: false, assessedReps: 0, missed: [] });
    expect(
      coverageLines({ counted: 6, assessed: 0, missed: [] }, false, C, 'vi')
    ).toEqual(['Đếm được 6 lần.', C.summary.ungraded.vi]);
  });
});

describe('the hint (SQ-3)', () => {
  const live = (over: object) => ({
    aspects: [],
    assessable: false,
    missing: null,
    reason: 'partial' as const,
    ...over,
  });
  it('names the most basic trouble first', () => {
    const ok = { pose: 'ok' as const, viewMismatch: null };
    expect(hintKind({ ...ok, pose: 'lost' }, live({ missing: 'feet' }))).toBe(
      'person'
    );
    expect(hintKind({ ...ok, viewMismatch: 'front' }, null)).toBe('view');
    expect(hintKind(ok, live({ missing: 'knees' }))).toBe('knees');
    expect(hintKind(ok, live({ reason: 'recalibrating' }))).toBe('settling');
    expect(hintKind(ok, live({ assessable: true }))).toBeNull();
    expect(hintKind(ok, null)).toBeNull();
  });

  it('waits for the trouble to last, then stays long enough to read', () => {
    const s = new SetSession({ def: SQUAT, content: CONTENT, cues: CUES });
    const at = (t: number, mismatch: 'front' | null) =>
      s.update({
        t,
        events: [],
        snapshot: snap(t, { viewMismatch: mismatch }),
        landmarks: null,
      }).hint;
    expect(at(0, 'front')).toBeNull();
    expect(at(HINT_AFTER_MS - 100, 'front')).toBeNull();
    const shown = at(HINT_AFTER_MS, 'front')!;
    expect(shown.text).toMatch(/nghiêng một bên/);
    expect(at(HINT_AFTER_MS + 500, 'front')).toBe(shown);
  });
});

describe('what the camera comments on (SQ-3)', () => {
  it('squat: depth is commented, the rules on trial are named as such', () => {
    const s = commentScope(SQUAT, 'side', C, 'vi');
    expect(s.comments).toEqual(['độ sâu']);
    expect(s.trial).toEqual(['độ ngả của thân', 'gót chân nhấc']);
    expect(s.otherView.map((x) => x.name)).toEqual(['khoảng cách hai gối']);
  });

  it('every aspect of the exercises on the page has a name', () => {
    for (const id of ['squat', 'pushup', 'plank'])
      for (const view of ['side', 'front'] as const) {
        const s = commentScope(def(id), view, C, 'vi');
        const names = [
          ...s.comments,
          ...s.trial,
          ...s.otherView.map((x) => x.name),
        ];
        expect(names.filter((n) => n.includes('.'))).toEqual([]);
      }
  });
});

it('one ratio of the whole workout only when every rep was seen (SQ-3)', () => {
  const s = { graded: true, counted: 8, assessed: 8, goodForm: 6 };
  expect(goodFormOfAll(s)).toBe(6);
  expect(goodFormOfAll({ ...s, assessed: 7 })).toBeNull();
  expect(goodFormOfAll({ ...s, graded: false })).toBeNull();
  expect(
    goodFormOfAll({ graded: true, counted: 0, assessed: 0, goodForm: 0 })
  ).toBeNull();
});
