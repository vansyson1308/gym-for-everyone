/**
 * Preview data for the web demo's "Xem thử" mode (R12, MS-2): which dev
 * clips are shipped, and what engine + session show on them. Holdout clips
 * are never opened (their labels are read, their landmarks are not).
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as path from 'node:path';
import {
  ExerciseEngine,
  sourceSupport,
  type ExerciseDef,
  type PoseFrame,
} from '@gfe/core';
import {
  SetSession,
  type CueMap,
  type SessionContent,
  type SessionState,
} from '@gfe/session';

/**
 * The repository root, found from the working directory upwards (the yarn
 * scripts run in apps/web-demo, Jest at the root). No `import.meta`, so the
 * Jest tests can load this file too (R15-web).
 */
function findRoot(): string {
  let dir = process.cwd();
  for (;;) {
    if (existsSync(path.join(dir, 'tools/fixtures/manifest.yaml'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error('repository root not found from cwd');
    dir = up;
  }
}
export const ROOT = findRoot();

/** Dev subjects (docs/qc, R12 rules): everything else is holdout. */
const DEV_MENDELEY = new Set([
  's001',
  's002',
  's003',
  's004',
  's007',
  's010',
  's013',
  's016',
]);
const HOLDOUT_MMFIT = new Set(['w00', 'w12', 'w13']);
/** DVIDS videos of holdout v3 (QC-R14 "Dữ liệu cấm đụng"). */
const HOLDOUT_DVIDS = new Set(['871026', '832907', '773312']);

export const PREVIEW_EXERCISES = ['squat', 'pushup', 'plank'] as const;

type Labels = {
  id: string;
  split?: 'dev' | 'holdout';
  excluded?: string;
  window?: { fromMs: number; toMs: number };
};

/** True when the clip id is in the dev split and outside every holdout subject. */
export function isDevClip(id: string, split: string | undefined): boolean {
  if (split === 'holdout') return false;
  const mendeley = /-mendeley-(s\d{3})-/.exec(id);
  if (mendeley) return DEV_MENDELEY.has(mendeley[1]!);
  const mmfit = /-mmfit-(w\d{2})-/.exec(id);
  if (mmfit) return !HOLDOUT_MMFIT.has(mmfit[1]!);
  const dvids = /-dvids-(\d+)-/.exec(id);
  if (dvids) return !HOLDOUT_DVIDS.has(dvids[1]!);
  return true;
}

export type DevClip = {
  id: string;
  exercise: string;
  labelsFile: string;
  landmarksFile: string;
  window: { fromMs: number; toMs: number } | null;
};

export function devClips(): DevClip[] {
  const out: DevClip[] = [];
  for (const ex of PREVIEW_EXERCISES) {
    const dir = path.join(ROOT, 'fixtures', ex);
    for (const f of readdirSync(dir).filter((x) =>
      x.endsWith('.labels.json')
    )) {
      const labels = JSON.parse(
        readFileSync(path.join(dir, f), 'utf8')
      ) as Labels;
      if (labels.excluded || !isDevClip(labels.id, labels.split)) continue;
      const lm = path.join(
        dir,
        f.replace(/\.labels\.json$/, '.mp-full.landmarks.json.gz')
      );
      if (!existsSync(lm)) continue;
      out.push({
        id: labels.id,
        exercise: ex,
        labelsFile: path.join(dir, f),
        landmarksFile: lm,
        window: labels.window ?? null,
      });
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export type NegativeClip = {
  id: string;
  /** Rep exercises the labels score this clip with (reps: 0). */
  exercises: string[];
  landmarksFile: string;
  window: { fromMs: number; toMs: number } | null;
};

/**
 * Dev negative clips (fixtures/_negative, `mp-full` landmarks of the clip
 * as filmed: no darkening, blur or added noise). Holdout clips are skipped
 * by their labels; their landmarks are never opened.
 */
export function devNegativeClips(): NegativeClip[] {
  const dir = path.join(ROOT, 'fixtures', '_negative');
  const out: NegativeClip[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.labels.json'))) {
    const labels = JSON.parse(
      readFileSync(path.join(dir, f), 'utf8')
    ) as Labels & {
      evaluate?: Array<{ exercise: string; kind?: string }>;
    };
    if (labels.excluded || !isDevClip(labels.id, labels.split)) continue;
    const lm = path.join(
      dir,
      f.replace(/\.labels\.json$/, '.mp-full.landmarks.json.gz')
    );
    if (!existsSync(lm)) continue;
    out.push({
      id: labels.id,
      exercises: (labels.evaluate ?? [])
        .filter((e) => e.kind === 'negative')
        .map((e) => e.exercise),
      landmarksFile: lm,
      window: labels.window ?? null,
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export type LandmarkDoc = {
  meta: {
    id: string;
    source?: {
      url?: string;
      licensePage?: string;
      license?: string;
      author?: string;
    };
  };
  frames: PoseFrame[];
};

export function readLandmarks(file: string): LandmarkDoc {
  const buf = readFileSync(file);
  return JSON.parse(gunzipSync(buf).toString('utf8')) as LandmarkDoc;
}

export function loadDef(id: string): ExerciseDef {
  return JSON.parse(
    readFileSync(path.join(ROOT, 'content/exercises', `${id}.json`), 'utf8')
  ) as ExerciseDef;
}

export function loadSessionContent(): {
  content: SessionContent;
  cues: CueMap;
} {
  return {
    content: JSON.parse(
      readFileSync(path.join(ROOT, 'content/coach/session/lines.json'), 'utf8')
    ) as SessionContent,
    cues: JSON.parse(
      readFileSync(path.join(ROOT, 'content/exercises/_cues.json'), 'utf8')
    ) as CueMap,
  };
}

/** Frames inside the clip's scoring window (as eval and device replay). */
export function windowed(
  frames: PoseFrame[],
  w: DevClip['window']
): PoseFrame[] {
  return w ? frames.filter((f) => f.t >= w.fromMs && f.t <= w.toMs) : frames;
}

/**
 * Engine + session on one clip, armed from the first frame (as eval), with
 * the clip's own frames: what the preview mode shows.
 */
export function simulate(
  def: ExerciseDef,
  frames: readonly PoseFrame[],
  targetReps: number | null
): { states: SessionState[]; final: SessionState } {
  const source = frames[0]?.src ?? 'mediapipe';
  const support = sourceSupport(def, source);
  const engine = new ExerciseEngine(support.def ?? def, {
    source,
    armed: true,
  });
  const { content, cues } = loadSessionContent();
  const session = new SetSession({
    def,
    content,
    cues,
    targetReps,
    targetHoldMs:
      def.mode === 'hold' ? (def.defaults.holdSec ?? 30) * 1000 : null,
  });
  const states: SessionState[] = [];
  for (const f of frames) {
    const events = engine.process(f);
    states.push(
      session.update({
        t: f.t,
        events,
        snapshot: engine.snapshot(),
        landmarks: f.lm,
        aspect: f.width / f.height,
      })
    );
  }
  const final = session.finish(frames[frames.length - 1]?.t ?? 0);
  return { states, final };
}
