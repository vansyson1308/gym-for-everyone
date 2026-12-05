/**
 * One-off converter: upstream react-native-nitro-pose-exercises configs
 * (MIT, src/config/*.ts in the fork before R02) → content/exercises/<id>.json.
 *
 *   npx tsx tools/content/convert-upstream.ts <path-to-upstream-src/config>
 *
 * v1 exercises take their movement data from upstream-tuning.ts; hidden ones
 * are converted mechanically. After R02 the JSON files are the source of
 * truth and are edited by hand (skill gfe-exercise-authoring).
 */
import { readdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  LM,
  type AngleDef,
  type ExerciseDef,
  type FormRule,
  type PhaseDef,
} from '@gfe/core';
import { CONCEPT_OVERRIDES, FILE_TO_ID, META } from './upstream-meta';
import { TUNING } from './upstream-tuning';

type UpstreamConfig = {
  name: string;
  type: 'rep' | 'hold' | 'flow';
  angles: Array<{
    name: string;
    landmarkA: number;
    landmarkB: number;
    landmarkC: number;
  }>;
  phases: Array<{
    phase: string;
    angleName: string;
    minAngle: number;
    maxAngle: number;
  }>;
  repSequence: string[];
  formRules: Array<{
    name: string;
    message: string;
    severity: 'info' | 'warning' | 'error';
    angleName: string;
    minAngle: number;
    maxAngle: number;
  }>;
  holdDurationMs: number;
  postureFamily: ExerciseDef['postureGate']['family'];
  visibilityThreshold: number;
  cameraAngle: 'side' | 'front';
};

const UPSTREAM_REPO =
  'https://github.com/Gautham495/react-native-nitro-pose-exercises';
const OUT_DIR = path.resolve(__dirname, '../../content/exercises');

const INDEX_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(LM).map(([k, v]) => [v, k.toLowerCase()])
);

export const kebab = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function sideOf(name: string): 'left' | 'right' | null {
  if (name.startsWith('left_')) return 'left';
  if (name.startsWith('right_')) return 'right';
  return null;
}

const strip = (name: string) => name.replace(/^(left|right)_/, '');

/**
 * Mechanical angle conversion. Left/right pairs collapse into one sideless
 * angle (best visible side). One-sided angles stay sideless unless the
 * exercise is asymmetric (it uses both left-only and right-only angles, like
 * warrior poses), where the sides carry meaning and are kept.
 */
function convertAngles(cfg: UpstreamConfig): {
  angles: AngleDef[];
  rename: Map<string, string>;
} {
  const pts = cfg.angles.map((a) =>
    [a.landmarkA, a.landmarkB, a.landmarkC].map((i) => INDEX_NAME[i]!)
  );
  const sides = pts.map((p) => {
    const s = new Set(p.map(sideOf));
    return s.size === 1 ? [...s][0]! : 'mixed';
  });
  const hasLeftOnly = sides.includes('left');
  const hasRightOnly = sides.includes('right');
  const asymmetric =
    hasLeftOnly &&
    hasRightOnly &&
    !cfg.angles.every((a) => /^(left|right)[A-Z]/.test(a.name));

  const rename = new Map<string, string>();
  const angles: AngleDef[] = [];
  cfg.angles.forEach((a, i) => {
    const side = sides[i];
    const paired = /^(left|right)[A-Z]/.test(a.name);
    if (!asymmetric && (side === 'left' || side === 'right')) {
      const id = paired
        ? lowerFirst(a.name.replace(/^(left|right)/, ''))
        : a.name;
      rename.set(a.name, id);
      if (angles.some((x) => x.id === id)) return;
      angles.push({
        id,
        points: pts[i]!.map(strip) as [string, string, string],
      });
      return;
    }
    rename.set(a.name, a.name);
    angles.push({ id: a.name, points: pts[i] as [string, string, string] });
  });
  return { angles, rename };
}

function bounds(min: number, max: number): { min?: number; max?: number } {
  const out: { min?: number; max?: number } = {};
  if (min > 0) out.min = min;
  if (max < 180) out.max = max;
  return out;
}

function convertPhases(
  cfg: UpstreamConfig,
  rename: Map<string, string>
): PhaseDef[] {
  const byId = new Map<string, PhaseDef>();
  for (const p of cfg.phases) {
    const phase = byId.get(p.phase) ?? { id: p.phase, when: [] };
    phase.when.push({
      angle: rename.get(p.angleName)!,
      ...bounds(p.minAngle, p.maxAngle),
    });
    byId.set(p.phase, phase);
  }
  return [...byId.values()];
}

function convertRules(
  id: string,
  cfg: UpstreamConfig,
  rename: Map<string, string>
): { rules: FormRule[]; dropped: string[] } {
  const rules: FormRule[] = [];
  const dropped: string[] = [];
  for (const r of cfg.formRules) {
    const b = bounds(r.minAngle, r.maxAngle);
    if (b.min === undefined && b.max === undefined) {
      dropped.push(`${r.name} (no effective bound)`);
      continue;
    }
    rules.push({
      id: `${id}.${r.name}`,
      type: 'angleRange',
      angle: rename.get(r.angleName)!,
      ...b,
      severity: r.severity === 'info' ? 'info' : 'warn',
      cueConcept: CONCEPT_OVERRIDES[`${id}.${r.name}`] ?? kebab(r.name),
    });
  }
  return { rules, dropped };
}

/** Joints referenced anywhere in the movement data (for requiresLandmarks). */
function jointsOf(def: Pick<ExerciseDef, 'angles' | 'formRules'>): string[] {
  const set = new Set<string>();
  def.angles.forEach((a) => a.points.forEach((p) => set.add(p)));
  for (const r of def.formRules) {
    if (r.type === 'lineDeviation') r.points.forEach((p) => set.add(p));
    if (r.type === 'landmarkMissing') r.landmarks.forEach((p) => set.add(p));
    if (r.type === 'relativeOffset') {
      if (r.measure === 'distanceRatio') {
        [...r.numerator, ...r.denominator].forEach((p) => set.add(p));
      } else {
        set.add(r.from);
        set.add(r.to);
      }
    }
  }
  return [...set].sort();
}

/** Default ROM for mechanically converted rep exercises. */
function defaultRom(def: ExerciseDef): ExerciseDef['rom'] {
  const [startId, targetId] = def.repSequence;
  const start = def.phases.find((p) => p.id === startId)?.when[0];
  const target = def.phases.find((p) => p.id === targetId)?.when[0];
  if (!start || !target || start.angle !== target.angle) return undefined;
  const s = start.min ?? start.max;
  const t = target.max ?? target.min;
  if (s === undefined || t === undefined || s === t) return undefined;
  // Reaching the target phase boundary = 100 %.
  return { angle: start.angle, start: s, target: t, minPct: 80 };
}

export function convert(file: string, cfg: UpstreamConfig): ExerciseDef {
  const base = path.basename(file, '.ts');
  const id = FILE_TO_ID[base] ?? base;
  const meta = META[id];
  if (!meta) throw new Error(`no META for ${id}`);
  const tuning = TUNING[id];
  const mode = cfg.type === 'hold' ? 'hold' : 'rep';
  const notes: string[] = [];
  if (base !== id) notes.push(`Upstream file ${base}.ts.`);
  if (meta.notes) notes.push(meta.notes);

  let movement: Pick<
    ExerciseDef,
    'angles' | 'phases' | 'repSequence' | 'formRules'
  >;
  let required: string[];
  if (tuning) {
    movement = {
      angles: tuning.angles,
      phases: tuning.phases,
      repSequence: tuning.repSequence,
      formRules: tuning.formRules,
    };
    notes.push(tuning.changes);
    required =
      tuning.required ??
      [...new Set(tuning.angles.flatMap((a) => a.points))].sort();
  } else {
    const { angles, rename } = convertAngles(cfg);
    const { rules, dropped } = convertRules(id, cfg, rename);
    if (dropped.length)
      notes.push(`Dropped upstream rules: ${dropped.join(', ')}.`);
    if (cfg.formRules.some((r) => r.severity === 'error')) {
      notes.push('Upstream "error" severity mapped to warn.');
    }
    movement = {
      angles,
      phases: convertPhases(cfg, rename),
      repSequence: mode === 'rep' ? cfg.repSequence : [],
      formRules: rules,
    };
    const driving = movement.phases[0]!.when[0]!.angle;
    required = [
      ...new Set(angles.find((a) => a.id === driving)!.points),
    ].sort();
  }

  const def: ExerciseDef = {
    id,
    name: { vi: meta.vi, en: meta.en ?? cfg.name },
    catalog: meta.catalog,
    category: meta.category,
    level: meta.level,
    equipment: meta.equipment,
    muscles: meta.muscles,
    mode,
    camera: {
      view: meta.view,
      distanceM: meta.distanceM,
      phoneHeight: meta.phoneHeight,
      orientation: 'portrait',
    },
    postureGate: {
      family: meta.family ?? cfg.postureFamily,
      minVisibility:
        tuning?.minVisibility ?? Math.max(0.3, cfg.visibilityThreshold),
      required,
    },
    ...movement,
    tempo: tuning?.tempo ?? { minRepMs: 800 },
    defaults: tuning?.defaults ?? {
      sets: 3,
      ...(mode === 'rep'
        ? { reps: 10 }
        : { holdSec: Math.round(cfg.holdDurationMs / 1000) }),
      restSec: 45,
    },
    progressions: { easier: [], harder: [] },
    avoidIf: [],
    references: [],
    demoClip: null,
    requiresLandmarks: jointsOf(movement),
    source: {
      upstream: `${UPSTREAM_REPO}/blob/main/src/config/${base}.ts`,
      license: 'MIT',
      ...(notes.length ? { notes: notes.join(' ') } : {}),
    },
  };
  if (mode === 'rep') {
    const rom = tuning ? tuning.rom : defaultRom(def);
    if (rom) def.rom = rom;
  } else {
    def.hold = tuning?.hold ?? { graceMs: 700 };
  }
  return def;
}

async function main() {
  const dir = path.resolve(process.argv[2] ?? 'src/config');
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .sort();
  for (const f of files) {
    const mod = (await import(path.join(dir, f))) as Record<string, unknown>;
    const cfg = Object.values(mod)[0] as UpstreamConfig;
    const def = convert(f, cfg);
    writeFileSync(
      path.join(OUT_DIR, `${def.id}.json`),
      `${JSON.stringify(def, null, 2)}\n`
    );
    console.log(`${def.catalog.padEnd(6)} ${def.id}`);
  }
  console.log(`${files.length} exercises written to ${OUT_DIR}`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
