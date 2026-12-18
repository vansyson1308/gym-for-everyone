/**
 * R14-web MS-16/MS-17: the result card and clip take joint numbers only;
 * challenge links carry exercise, reps and sets only.
 */
import { describe, expect, it } from '@jest/globals';
import type { PoseFrame, RepRecord } from '@gfe/core';
import { EXERCISES } from '../lib/content';
import { cardText } from '../lib/share/card';
import { CLIP_TYPES, pickClipType } from '../lib/share/clip';
import {
  challengeCode,
  challengeHash,
  challengeUrl,
  challengeWhat,
  DEMO_URL,
  parseChallenge,
} from '../lib/share/link';
import {
  bestRep,
  CARD_TOP_AFTER_MS,
  CARD_TOP_BEFORE_MS,
  cardPose,
  checkShareInput,
  clipWindow,
  countAt,
  ReelRecorder,
  topOfRep,
  type Reel,
  type ShareInput,
  type ShareStats,
} from '../lib/share/reel';

const frame = (t: number, y = 0.5): PoseFrame => ({
  t,
  lm: Array.from({ length: 33 }, (_, i) => ({
    x: 0.3 + i / 100,
    y,
    z: 0.1,
    v: 0.9,
  })),
  world: [{ x: 1, y: 2, z: 3 }],
  src: 'mediapipe',
  width: 720,
  height: 1280,
  mirrored: true,
});

const rep = (i: number, startT: number, score: number): RepRecord => ({
  index: i,
  startT,
  endT: startT + 2000,
  countT: startT + 2000,
  durationMs: 2000,
  outcome: 'valid',
  formScore: score,
  romPct: 100,
  romAngle: 90,
  tempo: { downMs: 800, bottomMs: 200, upMs: 1000 },
  romLeftPct: null,
  romRightPct: null,
  faults: [],
  slow: false,
});

function recorded(reps: number, mode: 'rep' | 'hold' = 'rep'): Reel {
  const r = new ReelRecorder('squat', mode);
  for (let t = 0; t <= reps * 2000 + 1000; t += 33) r.push(frame(t));
  for (let i = 0; i < reps; i++) r.rep(rep(i + 1, i * 2000 + 500, 80 + i));
  return r.finish();
}

const STATS: ShareStats = {
  exercise: 'squat',
  name: 'Squat',
  counted: 12,
  goodForm: 10,
  heldSec: null,
  tempo: { downMs: 1400, upMs: 1000 },
  sets: 2,
  link: DEMO_URL,
  challenge: null,
};

describe('reel recorder (joint numbers only)', () => {
  it('keeps x, y, visibility as numbers and nothing else of a frame', () => {
    const reel = recorded(3);
    const f = reel.frames[0]!;
    expect(Object.keys(f).sort()).toEqual(['t', 'xyv']);
    expect(f.xyv).toHaveLength(99);
    expect(f.xyv.every((x) => typeof x === 'number')).toBe(true);
    // No depth, no world coordinates, no source info.
    expect(JSON.stringify(reel)).not.toMatch(/world|mediapipe|"z"/);
    expect(reel.mirrored).toBe(true);
    expect(reel.aspect).toBeCloseTo(720 / 1280);
  });

  it('keeps the last 90 s only', () => {
    const r = new ReelRecorder('squat', 'rep');
    for (let t = 0; t <= 120_000; t += 100) r.push(frame(t));
    const f = r.finish().frames;
    expect(f[0]!.t).toBeGreaterThanOrEqual(30_000);
  });

  it('reads a rep record completed after it was counted (countAt peak)', () => {
    const r = new ReelRecorder('pushup', 'rep');
    for (let t = 0; t <= 5000; t += 33) r.push(frame(t));
    const rec = rep(1, 500, 0);
    r.rep(rec);
    r.rep(rec); // same record twice: kept once
    rec.formScore = 95;
    const reel = r.finish();
    expect(reel.reps).toHaveLength(1);
    expect(reel.reps[0]!.score).toBe(95);
    // Bottom of the rep: start + down + half the bottom.
    expect(reel.reps[0]!.bottomT).toBe(500 + 800 + 100);
  });
});

describe('card pose and clip window', () => {
  it('shows the best rep (latest on a tie)', () => {
    const reel = recorded(4);
    expect(bestRep(reel)!.score).toBe(83);
    // Flat test frames: any frame of the best rep's window will do.
    const b = bestRep(reel)!;
    const t = cardPose(reel)!.t;
    expect(t).toBeGreaterThanOrEqual(b.startT - CARD_TOP_BEFORE_MS);
    expect(t).toBeLessThanOrEqual(b.endT + CARD_TOP_AFTER_MS);
  });

  it('card pose: the top of the best rep, not its bottom (R15-web)', () => {
    // A body that goes down and up: shoulders at y 0.30 standing, 0.55 at
    // the bottom of each 2 s rep (down 800 ms, bottom 200 ms, up 1000 ms).
    const yAt = (t: number) => {
      const local = (t - 500) % 2000;
      if (t < 500 || local < 0) return 0.3;
      if (local < 800) return 0.3 + 0.25 * (local / 800);
      if (local < 1000) return 0.55;
      return 0.55 - 0.25 * ((local - 1000) / 1000);
    };
    const r = new ReelRecorder('squat', 'rep');
    for (let t = 0; t <= 9000; t += 33) r.push(frame(t, yAt(t)));
    for (let i = 0; i < 4; i++) r.rep(rep(i + 1, i * 2000 + 500, 80 + i));
    const reel = r.finish();
    const b = bestRep(reel)!;
    expect(b.startT).toBe(6500);
    const pose = cardPose(reel)!;
    // Standing tall: at the start or the end of that rep, never mid-rep.
    const shoulderY = pose.xyv[3 * 11 + 1]!;
    expect(shoulderY).toBeLessThan(0.32);
    expect(Math.abs(pose.t - b.bottomT)).toBeGreaterThan(700);
    expect(pose.t).toBeGreaterThanOrEqual(b.startT - CARD_TOP_BEFORE_MS);
    expect(pose.t).toBeLessThanOrEqual(b.endT + CARD_TOP_AFTER_MS);
    expect(topOfRep(reel, b)).toBe(pose);
    // The bottom frame is clearly lower: the R14 pose would fail this test.
    const bottom = reel.frames.find((f) => f.t >= b.bottomT)!;
    expect(bottom.xyv[3 * 11 + 1]!).toBeGreaterThan(0.5);
  });

  it('card pose: shoulders not visible → the end of the best rep', () => {
    const r = new ReelRecorder('squat', 'rep');
    for (let t = 0; t <= 5000; t += 33) {
      const f = frame(t);
      f.lm[11]!.v = 0.05;
      f.lm[12]!.v = 0.05;
      r.push(f);
    }
    r.rep(rep(1, 500, 90));
    const reel = r.finish();
    expect(topOfRep(reel, reel.reps[0]!)).toBeNull();
    expect(cardPose(reel)!.t).toBeCloseTo(2500, -2);
  });

  it('replay clip counts each rep at its own time, from 1 (ADR-0020)', () => {
    // The engine confirmed reps 1–3 in one frame (the set opening): each
    // record still carries its own count time.
    const reel = recorded(5);
    const steps: number[] = [];
    let prev = 0;
    for (const f of reel.frames) {
      const n = countAt(reel, f.t);
      if (n !== prev) steps.push(n - prev);
      prev = n;
    }
    expect(steps).toEqual([1, 1, 1, 1, 1]);
    expect(countAt(reel, reel.reps[0]!.countT - 1)).toBe(0);
    expect(countAt(reel, reel.reps[0]!.countT)).toBe(1);
  });

  it('clip: last three reps, 5-8 s, inside the recording', () => {
    const reel = recorded(6);
    const w = clipWindow(reel)!;
    expect(w.to - w.from).toBeGreaterThanOrEqual(5000);
    expect(w.to - w.from).toBeLessThanOrEqual(8000);
    expect(w.from).toBeGreaterThanOrEqual(reel.frames[0]!.t);
    expect(w.to).toBeLessThanOrEqual(reel.frames.at(-1)!.t);
    expect(countAt(reel, w.to)).toBe(6);
    expect(countAt(reel, w.from)).toBeLessThanOrEqual(3);
  });

  it('clip: one short rep is stretched to 5 s', () => {
    const reel = recorded(1);
    const w = clipWindow(reel)!;
    expect(w.to - w.from).toBeGreaterThanOrEqual(2500);
    expect(w.to - w.from).toBeLessThanOrEqual(8000);
  });

  it('clip: hold shows seconds held', () => {
    const r = new ReelRecorder('plank', 'hold');
    for (let t = 0; t <= 20_000; t += 33) r.push(frame(t));
    r.holdStart(2000);
    const reel = r.finish();
    const w = clipWindow(reel)!;
    expect(w.to - w.from).toBe(6000);
    expect(countAt(reel, 12_500)).toBe(10);
    expect(cardPose(reel)).not.toBeNull();
  });

  it('nothing recorded: no window, no pose', () => {
    const reel = new ReelRecorder('squat', 'rep').finish();
    expect(clipWindow(reel)).toBeNull();
    expect(cardPose(reel)).toBeNull();
  });
});

describe('share input guard (MS-16 d)', () => {
  const reel = recorded(2);
  it('accepts numbers and text', () => {
    expect(() => checkShareInput({ reel, stats: STATS })).not.toThrow();
  });

  it('refuses a video element, a canvas or an image in place of joints', () => {
    class FakeVideo {
      videoWidth = 640;
    }
    const video = new FakeVideo();
    // The type takes joint numbers only: a video does not compile as a reel.
    // @ts-expect-error: FakeVideo is not a Reel
    const typed: ShareInput = { reel: video, stats: STATS };
    // And at run time (input from anywhere is checked again).
    expect(() => checkShareInput(typed)).toThrow(/refused/);
    const withFrame = {
      ...reel,
      frames: [{ t: 0, xyv: reel.frames[0]!.xyv, image: video }],
    };
    expect(() => checkShareInput({ reel: withFrame, stats: STATS })).toThrow(
      /refused/
    );
    const withVideo = { ...reel, video };
    expect(() => checkShareInput({ reel: withVideo, stats: STATS })).toThrow(
      /refused/
    );
    const objectXyv = {
      ...reel,
      frames: [{ t: 0, xyv: [video, ...reel.frames[0]!.xyv.slice(1)] }],
    };
    expect(() => checkShareInput({ reel: objectXyv, stats: STATS })).toThrow(
      /refused/
    );
  });

  it('refuses personal fields on the card (weight, height, name, place)', () => {
    for (const k of ['weightKg', 'heightCm', 'userName', 'location'])
      expect(() =>
        checkShareInput({ reel, stats: { ...STATS, [k]: 70 } })
      ).toThrow(/stats field/);
    expect(() => checkShareInput({ reel, stats: STATS, frame: {} })).toThrow(
      /unexpected field/
    );
  });
});

describe('card text', () => {
  it('reps, good form, tempo, brand and link; no personal data', () => {
    const c = cardText(STATS, 'vi');
    expect(c).toMatchObject({
      brand: 'Gym for Everyone',
      title: 'Squat',
      big: '12',
      bigLabel: 'rep đếm được',
      cta: 'Thử ngay, không cần cài:',
      link: 'vansyson1308.github.io/gym-for-everyone/',
      challenge: null,
    });
    expect(c.facts).toEqual([
      { value: '10/12', label: 'đạt form' },
      { value: '1,4 · 1,0 giây', label: 'nhịp xuống · lên' },
    ]);
    expect(JSON.stringify(c)).not.toMatch(/kg|cm\b/);
  });

  it('hold and challenge', () => {
    const c = cardText(
      {
        ...STATS,
        name: 'Plank',
        heldSec: 30,
        goodForm: null,
        tempo: null,
        challenge: 'Thử thách 30 giây plank',
        link: challengeUrl({ exercise: 'plank', amount: 30, sets: 1 }),
      },
      'vi'
    );
    expect(c.big).toBe('30');
    expect(c.bigLabel).toBe('giây giữ');
    expect(c.facts).toEqual([]);
    expect(c.cta).toBe('Nhận thử thách:');
    expect(c.link).toBe(
      'vansyson1308.github.io/gym-for-everyone/?c=plank-30x1'
    );
  });
});

describe('challenge links (MS-17 b)', () => {
  it('parses exercise, reps and sets', () => {
    expect(parseChallenge('squat-20x1', EXERCISES)).toEqual({
      exercise: 'squat',
      amount: 20,
      sets: 1,
    });
    expect(parseChallenge('pushup-10x3', EXERCISES)).toEqual({
      exercise: 'pushup',
      amount: 10,
      sets: 3,
    });
    expect(parseChallenge('plank-30x2', EXERCISES)).toEqual({
      exercise: 'plank',
      amount: 30,
      sets: 2,
    });
  });

  it('ignores unknown exercises, out-of-range numbers and junk', () => {
    for (const c of [
      null,
      '',
      'dance-10x1',
      'squat-0x1',
      'squat-500x1',
      'squat-20x0',
      'squat-20x9',
      'plank-2x1',
      'squat-20',
      'squat-20x1&name=An',
      '__proto__-10x1',
      'constructor-10x1',
      'squat-20x1'.repeat(5),
    ])
      expect(parseChallenge(c, EXERCISES)).toBeNull();
  });

  it('builds the link and the workout route from the code only', () => {
    const c = { exercise: 'squat', amount: 20, sets: 1 };
    expect(challengeCode(c)).toBe('squat-20x1');
    expect(challengeUrl(c)).toBe(`${DEMO_URL}?c=squat-20x1`);
    expect(challengeHash(c, 'rep')).toBe(
      '#/train?exercise=squat&reps=20&sets=1&go=1&c=squat-20x1'
    );
    expect(challengeHash({ ...c, exercise: 'plank', amount: 30 }, 'hold')).toBe(
      '#/train?exercise=plank&hold=30&sets=1&go=1&c=plank-30x1'
    );
    expect(challengeWhat(c, 'Squat', 'rep', 'vi')).toBe('20 squat');
    expect(
      challengeWhat(
        { exercise: 'plank', amount: 30, sets: 2 },
        'Plank',
        'hold',
        'vi'
      )
    ).toBe('30 giây plank × 2');
  });
});

describe('clip container', () => {
  it('prefers MP4, then WebM, else none', () => {
    expect(pickClipType(() => true)).toBe(CLIP_TYPES[0]);
    expect(pickClipType((t) => t.startsWith('video/webm'))).toBe(
      'video/webm;codecs=vp9'
    );
    expect(pickClipType(() => false)).toBeNull();
  });
});
