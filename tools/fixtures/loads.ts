/**
 * The posture load of MV-3 against its thresholds (docs/qc/QC-R20.md §5):
 *   yarn loads:fixtures [--check] [--reps]
 * Synthetic poses for MV-3a and 3d, the real dev clips (never the holdout)
 * for the rest. The constants of packages/core/src/muscles/load.ts come from
 * the literature and are not fitted here.
 */
import * as path from 'node:path';
import {
  bodyCentre,
  ExerciseEngine,
  handLoad,
  LoadMeter,
  MuscleTracker,
  sidePose,
  sourceSupport,
  squatLoad,
  type ExerciseDef,
  type JointRef,
  type PostureLoad,
  type PoseFrame,
  type RepRecord,
  type SidePose,
} from '@gfe/core';
import { sideBody } from '../../packages/core/src/synth';
import { SideSelector } from '../../packages/core/src/measures';
import { loadMuscles } from '../content/validateContent';
import {
  APP_DETECTOR,
  loadClips,
  loadDefs,
  readManifestViews,
} from './evalLib';

const BODY: JointRef[] = ['shoulder', 'hip', 'knee', 'ankle'];
const ROOT = path.resolve(__dirname, '../..');

type Sample = {
  t: number;
  progress: number;
  view: string | null;
  mismatch: boolean;
  load: PostureLoad | null;
  shown: boolean;
  /** Every joint read, and the knees on the floor (push-up); null: unread. */
  kneels: boolean | null;
};

export function traceLoad(def: ExerciseDef, frames: readonly PoseFrame[]) {
  const source = frames[0]?.src ?? 'mediapipe';
  const d = sourceSupport(def, source).def ?? def;
  const engine = new ExerciseEngine(d, { source, armed: true });
  const tracker = new MuscleTracker(d, loadMuscles().exercises[def.id]!);
  const meter = new LoadMeter(def.id);
  const sides = new SideSelector('best');
  const samples: Sample[] = [];
  const reps: RepRecord[] = [];
  for (const f of frames) {
    const events = engine.process(f);
    for (const e of events) if (e.type === 'REP_DONE') reps.push(e.rep);
    const snap = engine.snapshot();
    const aspect = f.width / f.height;
    tracker.update(snap, { events, landmarks: f.lm, aspect });
    meter.update(snap, f.lm, aspect);
    const pose =
      f.lm && def.id === 'pushup'
        ? sidePose(f.lm, sides.select(f.lm, BODY), aspect)
        : null;
    samples.push({
      t: f.t,
      progress: tracker.progress ?? NaN,
      view: snap.view,
      mismatch: snap.viewMismatch !== null,
      load: meter.load,
      shown: meter.shown !== null,
      kneels: pose && handLoad(pose) === null,
    });
  }
  return { samples, reps };
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1; // eslint-disable-line no-bitwise
  return s.length === 0 ? NaN : s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2;
};

export type RepLoad = {
  clip: string;
  rep: number;
  top: number;
  bottom: number;
  /** Push-up with the knees on the floor in most of its frames. */
  kneels: boolean;
};

/** Median load in the top fifth and the bottom fifth of each rep's range. */
export function repLoads(
  clip: string,
  tr: ReturnType<typeof traceLoad>,
  pick: (l: PostureLoad) => number
): RepLoad[] {
  return tr.reps.map((r, k) => {
    const at = tr.samples.filter(
      (s) => s.t >= r.startT && s.t <= r.endT && Number.isFinite(s.progress)
    );
    const deepest = Math.max(...at.map((s) => s.progress));
    const highest = Math.min(...at.map((s) => s.progress));
    const fifth = (deepest - highest) / 5;
    const load = (keep: (s: Sample) => boolean) =>
      median(at.filter((s) => s.load && keep(s)).map((s) => pick(s.load!)));
    return {
      clip,
      rep: k + 1,
      top: load((s) => s.progress <= highest + fifth),
      bottom: load((s) => s.progress >= deepest - fifth),
      kneels:
        2 * at.filter((s) => s.kneels).length >
        at.filter((s) => s.kneels !== null).length,
    };
  });
}

const hasNumber = (r: RepLoad) =>
  Number.isFinite(r.top) && Number.isFinite(r.bottom);

/**
 * How many counted reps got a number at all (QC-R21 §7.2, reported only).
 * Push-ups on the knees get none on purpose and are told apart.
 */
export function withNumber(all: readonly RepLoad[]) {
  const meant = all.filter((r) => !r.kneels);
  return {
    read: meant.filter(hasNumber).length,
    of: meant.length,
    onKnees: all.length - meant.length,
  };
}

const named = (b: ReturnType<typeof sideBody>): SidePose => ({
  nose: b.NOSE!,
  shoulder: b.LEFT_SHOULDER!,
  elbow: b.LEFT_ELBOW!,
  wrist: b.LEFT_WRIST!,
  knuckle: b.LEFT_INDEX!,
  hip: b.LEFT_HIP!,
  knee: b.LEFT_KNEE!,
  ankle: b.LEFT_ANKLE!,
  heel: b.LEFT_HEEL!,
  toe: b.LEFT_FOOT_INDEX!,
});

/** A straight body on its toes, palms flat under the shoulders of the top. */
export function pushupPose(where: 'top' | 'bottom'): SidePose {
  const floor = 0.8;
  const toe = { x: 0.1, y: floor };
  // Foot upright on the toes, body straight from ankle to head.
  const ankle = { x: 0.1, y: floor - 0.06 };
  const body = 0.2 + 0.21 + 0.25;
  const arm = 0.14 + 0.13;
  // Arms vertical at the top; at the bottom the elbows are bent to 90°.
  const height = where === 'top' ? arm : Math.hypot(0.14, 0.13) * 0.72;
  const lean = (Math.acos((height - 0.06) / body) * 180) / Math.PI;
  const topLean = Math.acos((arm - 0.06) / body);
  const wrist = { x: ankle.x + body * Math.sin(topLean), y: floor };
  const b = named(
    sideBody({
      ankle,
      facing: 1,
      shin: lean,
      thigh: lean,
      torso: lean,
      wristTarget: wrist,
    })
  );
  return {
    ...b,
    toe,
    heel: { x: ankle.x - 0.02, y: ankle.y },
    knuckle: { x: wrist.x + 0.03, y: floor },
  };
}

/**
 * A squat with a given knee angle and trunk lean. `balanced`: the shin leans
 * so that the weight stays over the middle of the foot; else it is fixed.
 */
export function squatPose(
  kneeDeg: number,
  leanDeg: number,
  balanced: boolean
): SidePose {
  const at = (shin: number): SidePose =>
    named(
      sideBody({
        ankle: { x: 0.3, y: 0.85 },
        facing: 1,
        shin,
        thigh: shin - (180 - kneeDeg),
        torso: leanDeg,
        upperArm: 90,
        forearm: 90,
      })
    );
  if (!balanced) return at(25);
  let lo = -40;
  let hi = 80;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const p = at(mid);
    if (bodyCentre(p).x < (p.heel.x + p.toe.x) / 2) lo = mid;
    else hi = mid;
  }
  return at((lo + hi) / 2);
}

const pct = (x: number) => (100 * x).toFixed(1);

function main(): void {
  const args = process.argv.slice(2);
  // Last: passed or not, null when there is no limit to pass.
  const rows: Array<[string, string, string, string, boolean | null]> = [];

  const top = handLoad(pushupPose('top')) ?? NaN;
  const bottom = handLoad(pushupPose('bottom')) ?? NaN;
  rows.push([
    'MV-3a',
    'synthetic push-up, top / bottom',
    `${pct(top)} % / ${pct(bottom)} %`,
    '60–74 % / 66–80 %, bottom > top',
    top >= 0.6 &&
      top <= 0.74 &&
      bottom >= 0.66 &&
      bottom <= 0.8 &&
      bottom > top,
  ]);

  let steps = 0;
  let good = 0;
  for (const balanced of [false, true])
    for (let knee = 60; knee <= 120; knee += 10) {
      let last = squatLoad(squatPose(knee, 20, balanced))!;
      for (let lean = 21; lean <= 50; lean++) {
        const now = squatLoad(squatPose(knee, lean, balanced))!;
        steps++;
        if (now.hip > last.hip && now.knee < last.knee) good++;
        last = now;
      }
    }
  rows.push([
    'MV-3d',
    'synthetic squat, trunk 20° → 50°: hip up and knee down',
    `${good}/${steps} steps`,
    '100 %',
    good === steps,
  ]);

  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const clips = loadClips(path.join(ROOT, 'fixtures'), APP_DETECTOR).filter(
    (c) => c.labels.split === 'dev' && !c.synthetic
  );
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const reps: Record<string, RepLoad[]> = { pushup: [], squat: [] };
  let shown = 0;
  let wrong = 0;
  let frames = 0;
  let sideClips = 0;
  for (const clip of clips)
    for (const ev of clip.labels.evaluate) {
      if (ev.exercise !== 'pushup' && ev.exercise !== 'squat') continue;
      const def = defs.get(ev.exercise)!;
      const tr = traceLoad(def, clip.frames);
      const isSide = views.get(clip.labels.id) === 'side';
      for (const s of tr.samples) {
        frames++;
        if (!s.shown) continue;
        shown++;
        if (!isSide || s.view !== 'side' || s.mismatch) wrong++;
      }
      if (ev.kind === 'negative' || !isSide || tr.reps.length === 0) continue;
      sideClips++;
      reps[ev.exercise]!.push(
        ...repLoads(clip.labels.id, tr, (l) =>
          l.kind === 'hands' ? l.share : l.knee
        )
      );
    }
  const rising = (all: readonly RepLoad[]) => {
    const read = all.filter(hasNumber);
    return { read, up: read.filter((r) => r.bottom > r.top).length };
  };
  const push = rising(reps.pushup!);
  const squat = rising(reps.squat!);
  const share = (r: { read: unknown[]; up: number }, all: unknown[]) =>
    `${r.up}/${r.read.length} (${pct(r.up / r.read.length)} %), ${all.length} counted`;
  rows.push([
    'MV-3b',
    'side-view push-ups: bottom > top',
    share(push, reps.pushup!),
    '≥ 90 % of reps',
    push.up / push.read.length >= 0.9,
  ]);
  const mt = median(push.read.map((r) => r.top));
  const mb = median(push.read.map((r) => r.bottom));
  rows.push([
    'MV-3c',
    'same reps: median top / bottom',
    `${pct(mt)} % / ${pct(mb)} %`,
    '55–78 % / 62–85 %',
    mt >= 0.55 && mt <= 0.78 && mb >= 0.62 && mb <= 0.85,
  ]);
  rows.push([
    'MV-3e',
    'side-view squats: knee index bottom > top',
    share(squat, reps.squat!),
    '≥ 95 % of reps',
    squat.up / squat.read.length >= 0.95,
  ]);
  rows.push([
    'MV-3f',
    'number shown on a clip not filmed from the side',
    `${wrong} of ${shown} shown (${frames} frames)`,
    '0',
    wrong === 0,
  ]);
  const numbered = (what: string, all: readonly RepLoad[]) => {
    const n = withNumber(all);
    rows.push([
      '–',
      `${what}: reps with a number`,
      `${n.read}/${n.of} (${pct(n.read / n.of)} %)` +
        (n.onKnees ? `, and ${n.onKnees} on the knees, none on purpose` : ''),
      'reported only',
      null,
    ]);
  };
  numbered('side-view push-ups on the toes', reps.pushup!);
  numbered('side-view squats', reps.squat!);

  console.log(`${sideClips} side-view dev clips with counted reps`);
  console.log('| # | What | Measured | Limit | |\n|---|---|---|---|---|');
  for (const [id, what, value, limit, ok] of rows)
    console.log(
      `| ${id} | ${what} | ${value} | ${limit} | ${ok === null ? '–' : ok ? 'pass' : 'FAIL'} |`
    );
  if (args.includes('--reps'))
    for (const r of [...reps.pushup!, ...reps.squat!])
      console.log(
        `${r.clip} #${r.rep} ${r.top.toFixed(3)} ${r.bottom.toFixed(3)}`
      );
  if (args.includes('--check') && rows.some((r) => r[4] === false))
    process.exit(1);
}

if (require.main === module) main();
