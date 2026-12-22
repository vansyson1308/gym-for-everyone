/**
 * Checks of a reference movement (yarn validate:content): the file is
 * complete and honest about its review, and the solved figure obeys the
 * physical rules a demonstration must not break.
 */
import {
  centreOfMass,
  kneeFlexion,
  length3,
  solveAt,
  type ReferenceMovement,
  type Skeleton3D,
  type Stance,
  type StanceWidth,
  type Vec3,
} from './movement';

const d = (a: Vec3, b: Vec3) =>
  length3({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** Largest relative change of a bone allowed over the movement. */
export const BONE_TOLERANCE = 1e-6;
/** Largest travel of a planted foot point, share of the height. */
export const FOOT_TOLERANCE = 1e-9;
/** Sampling step of the checks, ms. */
const STEP_MS = 50;

function bones(p: Skeleton3D): number[] {
  return [0, 1].flatMap((i) => [
    d(p.hip[i]!, p.knee[i]!),
    d(p.knee[i]!, p.ankle[i]!),
    d(p.ankle[i]!, p.heel[i]!),
    d(p.heel[i]!, p.toe[i]!),
    d(p.shoulder[i]!, p.elbow[i]!),
    d(p.elbow[i]!, p.wrist[i]!),
    d(p.shoulder[i]!, p.hip[i]!),
  ]);
}

export type ReferenceReport = {
  /** Worst relative bone change, foot travel (share of height). */
  boneChange: number;
  footTravel: number;
  /** Where the weight falls, share of the foot from heel to toe. */
  balance: { min: number; max: number };
  kneeFlexion: { min: number; max: number };
  /** Largest change of any point between two frames 1/60 s apart. */
  maxStep: number;
};

/** Measures the solved movement for one stance. */
export function measureReference(
  m: ReferenceMovement,
  stance?: Stance
): ReferenceReport {
  const first = solveAt(m, 0, stance);
  const b0 = bones(first);
  const out: ReferenceReport = {
    boneChange: 0,
    footTravel: 0,
    balance: { min: Infinity, max: -Infinity },
    kneeFlexion: { min: Infinity, max: -Infinity },
    maxStep: 0,
  };
  for (let t = 0; t <= m.durationMs; t += STEP_MS) {
    const p = solveAt(m, t, stance);
    bones(p).forEach((l, i) => {
      out.boneChange = Math.max(out.boneChange, Math.abs(l / b0[i]! - 1));
    });
    for (const i of [0, 1] as const)
      for (const k of ['ankle', 'heel', 'toe'] as const)
        out.footTravel = Math.max(out.footTravel, d(p[k][i], first[k][i]));
    const at = (centreOfMass(p).z - p.heel[0].z) / (p.toe[0].z - p.heel[0].z);
    out.balance.min = Math.min(out.balance.min, at);
    out.balance.max = Math.max(out.balance.max, at);
    const flex = kneeFlexion(p);
    out.kneeFlexion.min = Math.min(out.kneeFlexion.min, flex);
    out.kneeFlexion.max = Math.max(out.kneeFlexion.max, flex);
    const q = solveAt(m, Math.min(m.durationMs, t + 1000 / 60), stance);
    for (const k of Object.keys(p) as (keyof Skeleton3D)[]) {
      const a = [p[k]].flat();
      const b = [q[k]].flat();
      a.forEach((v, i) => {
        out.maxStep = Math.max(out.maxStep, d(v, b[i]!));
      });
    }
  }
  return out;
}

const text = (b: { vi: string; en: string } | undefined) =>
  !!b && b.vi.trim().length > 0 && b.en.trim().length > 0;

export function checkReference(
  m: ReferenceMovement,
  known: { exercises: readonly string[]; evidence: readonly string[] }
): string[] {
  const e: string[] = [];
  const fail = (s: string) => e.push(`${m.id ?? '?'}: ${s}`);
  if (m.schemaVersion !== 1) fail('schemaVersion must be 1');
  if (!known.exercises.includes(m.exerciseId))
    fail(`unknown exercise "${m.exerciseId}"`);
  if (!/^\d+\.\d+\.\d+$/.test(m.version)) fail('version must be x.y.z');
  if (m.kind !== 'procedural') fail('kind must be "procedural"');
  if (!text(m.variation) || !text(m.provenance?.method))
    fail('variation and provenance.method need vi and en');
  if (!m.provenance?.author || !m.provenance.license)
    fail('provenance needs author and license');
  for (const id of m.provenance?.evidence ?? [])
    if (!known.evidence.includes(id)) fail(`unknown evidence "${id}"`);
  const r = m.review;
  if (r?.status === 'expert-reviewed' && !(r.reviewer && r.date))
    fail('"expert-reviewed" needs the reviewer and the date');
  if (r?.status === 'expert-review-pending' && (r.reviewer || r.date))
    fail('a pending review has no reviewer and no date');
  if (r?.status !== 'expert-reviewed' && r?.status !== 'expert-review-pending')
    fail('unknown review status');

  const ks = m.keys;
  if (ks.length < 2 || ks[0]!.t !== 0 || ks[ks.length - 1]!.t !== m.durationMs)
    fail('keys must run from 0 to durationMs');
  ks.forEach((k, i) => {
    if (i > 0 && k.t <= ks[i - 1]!.t)
      fail(`key ${i} is not after key ${i - 1}`);
    if (k.depth < 0 || k.depth > 1 || k.arms < 0 || k.arms > 1)
      fail(`key ${i}: depth and arms are 0…1`);
  });
  const a = ks[0]!;
  const z = ks[ks.length - 1]!;
  if (a.depth !== z.depth || a.arms !== z.arms)
    fail('the repetition must end as it starts, to repeat without a jump');
  let at = 0;
  for (const p of m.phases) {
    if (p.from !== at) fail(`phase "${p.id}" must start at ${at}`);
    if (p.to <= p.from) fail(`phase "${p.id}" is empty`);
    if (!text(p.label) || !text(p.cue)) fail(`phase "${p.id}" needs its texts`);
    at = p.to;
  }
  if (at !== m.durationMs) fail('phases must cover the whole repetition');
  if (e.length) return e;

  const toes = m.stance.toeOutDeg;
  for (const width of Object.keys(m.stance.width) as StanceWidth[])
    for (const toeOutDeg of new Set([toes.min, toes.default, toes.max])) {
      const name = `${width} stance, toes ${toeOutDeg}°`;
      let q: ReferenceReport;
      try {
        q = measureReference(m, { width, toeOutDeg });
      } catch (x) {
        fail(`${name}: ${(x as Error).message}`);
        continue;
      }
      if (q.boneChange > BONE_TOLERANCE)
        fail(`${name}: a bone changes length by ${q.boneChange}`);
      if (q.footTravel > FOOT_TOLERANCE)
        fail(`${name}: a planted foot moves by ${q.footTravel}`);
      if (q.balance.min < 0.2 || q.balance.max > 0.8)
        fail(`${name}: the weight leaves the feet`);
    }
  return e;
}
