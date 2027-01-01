/**
 * Where to put `restsAt.straightDeg` of the plank's hip rules (ADR-0033,
 * QC-R23 5.5): how far shoulder-hip-knee is from a straight line in people
 * whose knees are on the floor with a straight trunk, and in people whose
 * hips have sunk to the floor. Both postures bring the knee down, so that
 * angle is what tells them apart. Then what each limit does to the two hip
 * rules when the posture follows a good hold.
 *
 * Windows: the `postures` of fixtures/_prone (split `study`), and the dev
 * clips below. The dev clips are read on the app's detector (its replay) and
 * on the Python extraction, which is all there is for the others: the same
 * model file on another runtime. Joints are smoothed as in the engine.
 *
 * Usage: yarn tsx tools/fixtures/restAngle.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  ExerciseEngine,
  LandmarkSmoother,
  lineDeviation,
  resolvePoint,
  type ExerciseDef,
  type PoseFrame,
  type Side,
} from '@gfe/core';
import { APP_DETECTOR, readJsonMaybeGz } from './evalLib';

const ROOT = path.resolve(__dirname, '../..');
const PRONE = path.join(ROOT, 'fixtures/_prone');

/**
 * knees: on the knees, trunk straight. sunk: hips on the floor. sagging: hips
 * low, knees off the floor. straight-arm, forearm: a good line on the toes.
 */
export type Posture = 'knees' | 'sunk' | 'sagging' | 'straight-arm' | 'forearm';
export type Window = {
  /** Path below fixtures/, without `.landmarks.json`. */
  clip: string;
  person: string;
  /** Where the camera stood (manifest.yaml): the app asks for side-on. */
  view: string;
  posture: Posture;
  fromMs: number;
  toMs: number;
  /** '' = the Python extraction. */
  detector: string;
};

/** The dev clips that show one of the postures (R23 rested on these). */
const DEV: Array<Omit<Window, 'detector'>> = [
  ...['s1', 's2', 's3'].map((s) => ({
    clip: `pushup/pushup-mmfit-w19-${s}`,
    person: 'mmfit-w19',
    view: 'side',
    posture: 'knees' as const,
    fromMs: 0,
    toMs: Infinity,
  })),
  {
    clip: 'plank/plank-dvids-840093-a',
    person: 'dvids-840093',
    view: 'side',
    posture: 'sunk',
    fromMs: 0,
    toMs: 805,
  },
  {
    clip: 'plank/plank-dvids-840093-a',
    person: 'dvids-840093',
    view: 'side',
    posture: 'forearm',
    fromMs: 1500,
    toMs: Infinity,
  },
  ...['a', 'b', 'c'].map((s) => ({
    clip: `plank/plank-dvids-825280-${s}`,
    person: 'dvids-825280',
    view: 'side',
    posture: 'forearm' as const,
    fromMs: 0,
    toMs: Infinity,
  })),
];

export function windows(): Window[] {
  const out: Window[] = [APP_DETECTOR, ''].flatMap((detector) =>
    DEV.map((w) => ({ ...w, detector }))
  );
  for (const file of readdirSync(PRONE).sort()) {
    if (!file.endsWith('.labels.json')) continue;
    const l = JSON.parse(readFileSync(path.join(PRONE, file), 'utf8')) as {
      id: string;
      person: string;
      view: string;
      postures: Array<Pick<Window, 'posture' | 'fromMs' | 'toMs'>>;
    };
    for (const p of l.postures)
      out.push({
        clip: `_prone/${l.id}`,
        person: l.person,
        view: l.view,
        detector: '',
        ...p,
      });
  }
  return out;
}

export function framesOf(clip: string, detector = ''): PoseFrame[] | null {
  const file = detector
    ? `${clip}.${detector}.landmarks.json.gz`
    : `${clip}.landmarks.json`;
  const full = path.join(ROOT, 'fixtures', file);
  if (!existsSync(full)) return null;
  const { frames } = readJsonMaybeGz(full) as { frames: PoseFrame[] };
  const t0 = frames[0]?.t ?? 0;
  return frames.map((f) => ({ ...f, t: f.t - t0 }));
}

export type Reading = {
  t: number;
  /** Signed bend, degrees: + = the hips are below the line. */
  toKnee: number;
  toAnkle: number;
  /** The knee is as low as the rules' own `when` puts it. */
  down: boolean;
};

const LEGS: ReadonlyArray<readonly [Side, readonly number[]]> = [
  ['left', [11, 23, 25, 27]],
  ['right', [12, 24, 26, 28]],
];

/** What the hip rules read on every frame of a clip that shows a person. */
export function readings(
  def: ExerciseDef,
  frames: readonly PoseFrame[]
): Reading[] {
  const engine = new ExerciseEngine(def, { source: 'mediapipe' });
  const smoother = new LandmarkSmoother();
  const kneeUp = restRule(def).when![0]!.min!;
  const out: Reading[] = [];
  for (const f of frames) {
    engine.process(f);
    if (!f.lm.some((p) => p.v > 0)) continue;
    const lm = smoother.smooth(f.lm, f.t);
    const seen = (at: readonly number[]) =>
      at.reduce((sum, i) => sum + lm[i]!.v, 0);
    const side = [...LEGS].sort((a, b) => seen(b[1]) - seen(a[1]))[0]![0];
    const at = (joint: 'shoulder' | 'hip' | 'knee' | 'ankle') =>
      resolvePoint(lm, joint, side, f.width / f.height)!;
    const signed = (end: 'knee' | 'ankle') => {
      const d = lineDeviation(at('shoulder'), at('hip'), at(end));
      return Math.sign(d.signed) * d.deg;
    };
    const clear = engine.snapshot().angles.kneeClearance;
    out.push({
      t: f.t,
      toKnee: signed('knee'),
      toAnkle: signed('ankle'),
      down: clear !== undefined && clear < kneeUp,
    });
  }
  return out;
}

type LineRule = Extract<
  ExerciseDef['formRules'][number],
  { type: 'lineDeviation' }
>;
const SEVERE = 'plank.hipSagSevere';
const SAG = 'plank.hipSag';

export function restRule(def: ExerciseDef): LineRule {
  return def.formRules.find((r) => r.id === SEVERE) as LineRule;
}

/** The plank with another limit in both hip rules. */
export function withLimit(def: ExerciseDef, straightDeg: number): ExerciseDef {
  return {
    ...def,
    formRules: def.formRules.map((r) =>
      r.type === 'lineDeviation' && r.restsAt
        ? { ...r, restsAt: { ...r.restsAt, straightDeg } }
        : r
    ),
  };
}

const HOLD_MS = 8000;
/** At least this long: a short window is played over and over. */
const AFTER_MS = 12_000;
const STEP_MS = 1000 / 30;

/** `parts` in a loop, each for its time, at 30 fps. */
export function play(
  parts: ReadonlyArray<readonly [ms: number, src: readonly PoseFrame[]]>
): PoseFrame[] {
  const out: PoseFrame[] = [];
  let t = 0;
  for (const [ms, src] of parts)
    for (const end = t + ms; t < end - 1e-6; t += STEP_MS) {
      const start = end - ms;
      const span = src.at(-1)!.t - src[0]!.t + STEP_MS;
      const at = src[0]!.t + ((t - start) % span);
      const f = src.reduce((a, b) =>
        Math.abs(b.t - at) < Math.abs(a.t - at) ? b : a
      );
      out.push({ ...f, t });
    }
  return out;
}

/**
 * 8 s of a good hold, then the window (over and over if short): when the
 * danger line came (ms after the hold, null = never), and whether the lesser
 * correction did.
 */
export function afterHold(
  def: ExerciseDef,
  hold: readonly PoseFrame[],
  window: readonly PoseFrame[]
): { severeMs: number | null; sag: boolean } {
  const engine = new ExerciseEngine(def, { source: 'mediapipe' });
  let severeMs: number | null = null;
  let sag = false;
  const ms = Math.max(AFTER_MS, window.at(-1)!.t - window[0]!.t);
  for (const f of play([
    [HOLD_MS, hold],
    [ms, window],
  ]))
    for (const e of engine.process(f))
      if (e.type === 'FORM_FAULT') {
        if (e.ruleId === SEVERE) severeMs ??= e.t - HOLD_MS;
        if (e.ruleId === SAG) sag = true;
      }
  return { severeMs, sag };
}

export function quantile(values: readonly number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length === 0
    ? NaN
    : s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
}

export const plankDef = (): ExerciseDef =>
  JSON.parse(
    readFileSync(path.join(ROOT, 'content/exercises/plank.json'), 'utf8')
  ) as ExerciseDef;

/** Two seconds from the middle of a dev clip of a good plank. */
export const goodHold = (): PoseFrame[] =>
  framesOf('plank/plank-dvids-825280-c')!.filter(
    (f) => f.t >= 27_000 && f.t < 29_000
  );

const inside = (w: Window) => (x: { t: number }) =>
  x.t >= w.fromMs && x.t < w.toMs;

export type Measured = {
  w: Window;
  /** The frames of the window that show the person, and what they read. */
  read: Reading[];
  part: PoseFrame[];
};

export function measure(def: ExerciseDef): Measured[] {
  return windows().map((w) => {
    const frames = framesOf(w.clip, w.detector)!;
    return {
      w,
      read: readings(def, frames).filter(inside(w)),
      part: frames.filter(inside(w)),
    };
  });
}

export type Person = { person: string; view: string; toKnee: number[] };

/**
 * One posture by person and view, only frames with the knee down (the limit
 * is asked for no other). A dev clip counts once, on the app's detector.
 */
export function byPerson(all: readonly Measured[], posture: Posture): Person[] {
  const out = new Map<string, Person>();
  for (const { w, read } of all) {
    const twin = w.detector === '' && !w.clip.startsWith('_prone/');
    if (w.posture !== posture || twin) continue;
    const key = `${w.person} ${w.view}`;
    const p = out.get(key) ?? { person: w.person, view: w.view, toKnee: [] };
    p.toKnee.push(...read.filter((x) => x.down).map((x) => x.toKnee));
    out.set(key, p);
  }
  return [...out.values()];
}

/**
 * The highest 95th centile of the people on their knees, and the lowest 5th
 * of those whose hips are on the floor: a limit between them tells the two
 * apart, and there is none if the first is the larger.
 */
export function gap(
  all: readonly Measured[],
  ok: (p: Person) => boolean = () => true
): { knees: number; sunk: number } {
  const edge = (posture: Posture, q: number) =>
    byPerson(all, posture)
      .filter((p) => p.toKnee.length > 0 && ok(p))
      .map((p) => quantile(p.toKnee, q));
  return {
    knees: Math.max(...edge('knees', 0.95)),
    sunk: Math.min(...edge('sunk', 0.05)),
  };
}

const NAMES: Record<Posture, string> = {
  'knees': 'chống gối',
  'sunk': 'hông chạm sàn',
  'sagging': 'hông võng, gối cao',
  'straight-arm': 'tay thẳng',
  'forearm': 'khuỷu tay',
};
const LIMITS = [-180, 0, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 180];

function main(): void {
  const def = plankDef();
  const hold = goodHold();
  const all = measure(def);
  const n1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-');
  const p3 = (v: number[]) =>
    v.length === 0
      ? '-'
      : [0.05, 0.5, 0.95].map((p) => n1(quantile(v, p))).join(' / ');
  const name = ({ w }: Measured) =>
    `${path.basename(w.clip)}${w.detector && ` (${w.detector})`}`;
  const table = (head: string[], rows: Array<Array<string | number>>) => {
    for (const r of [head, head.map(() => '---'), ...rows])
      console.log(`| ${r.join(' | ')} |`);
  };

  console.log('Góc vai, hông, gối và vai, hông, cổ chân: + = hông dưới đường.');
  table(
    [
      'đoạn',
      'người',
      'góc máy',
      'tư thế',
      'khung',
      'gối chạm',
      'tới gối p5 / p50 / p95',
      'tới cổ chân',
    ],
    all.map((m) => [
      name(m),
      m.w.person,
      m.w.view,
      NAMES[m.w.posture],
      m.read.length,
      `${Math.round((100 * m.read.filter((x) => x.down).length) / m.read.length)} %`,
      p3(m.read.map((x) => x.toKnee)),
      p3(m.read.map((x) => x.toAnkle)),
    ])
  );

  console.log('\nTheo người, chỉ khung có gối chạm sàn:');
  table(
    [
      'tư thế',
      'người',
      'góc máy',
      'khung',
      'tới gối p5 / p50 / p95',
      'cao nhất',
    ],
    (['knees', 'sunk'] as const).flatMap((posture) =>
      byPerson(all, posture).map((p) => [
        NAMES[posture],
        p.person,
        p.view,
        p.toKnee.length,
        p3(p.toKnee),
        p.toKnee.length ? n1(Math.max(...p.toKnee)) : '-',
      ])
    )
  );
  for (const [what, ok] of [
    ['mọi góc máy', () => true],
    ['chỉ góc ngang', (p: Person) => p.view === 'side'],
  ] as const) {
    const g = gap(all, ok);
    console.log(
      `Khoảng cách, ${what}: chống gối cao nhất (p95) ${n1(g.knees)}°, hông chạm sàn thấp nhất (p5) ${n1(g.sunk)}°, cách ${n1(g.sunk - g.knees)}°.`
    );
  }

  console.log(
    `\nSau 8 s giữ tốt rồi tới đoạn đó: lời an toàn sau mấy giây, theo ngưỡng (n = chỉ có lời nhắc nhẹ, - = không báo gì). Nội dung đang dùng ${restRule(def).restsAt!.straightDeg}°.`
  );
  table(
    [
      'đoạn',
      'tư thế',
      ...LIMITS.map((x) =>
        x === -180 ? 'luôn xét' : x === 180 ? 'không xét' : `${x}°`
      ),
    ],
    all
      .filter((m) => m.w.posture !== 'forearm')
      .map((m) => [
        name(m),
        NAMES[m.w.posture],
        ...LIMITS.map((x) => {
          const o = afterHold(withLimit(def, x), hold, m.part);
          if (o.severeMs !== null) return (o.severeMs / 1000).toFixed(1);
          return o.sag ? 'n' : '-';
        }),
      ])
  );
}

if (require.main === module) main();
