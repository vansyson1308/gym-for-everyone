import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DETAILED_FACE_LANDMARKS, validatePoseFrame } from '@gfe/core';

const FIXTURES_DIR = path.resolve(__dirname, '..');
const EXERCISES_DIR = path.resolve(__dirname, '../../content/exercises');

function listFiles(dir: string, suffix: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : listFiles(full, suffix);
    }
    return entry.name.endsWith(suffix) ? [full] : [];
  });
}

const rel = (f: string) => path.relative(FIXTURES_DIR, f);

type ManifestEntry = { id: string; split?: string; person?: string };

/** Minimal reader for the flat `videos:` list of tools/fixtures/manifest.yaml. */
function readManifest(): ManifestEntry[] {
  const text = fs.readFileSync(
    path.resolve(__dirname, '../../tools/fixtures/manifest.yaml'),
    'utf8'
  );
  const videos = text.slice(text.indexOf('\nvideos:'));
  return videos
    .split(/\n {2}- id: /)
    .slice(1)
    .map((block) => {
      const field = (k: string) =>
        block.match(new RegExp(`\\n    ${k}: (\\S+)`))?.[1];
      return {
        id: block.split('\n')[0]!.trim(),
        split: field('split'),
        person: field('person'),
      };
    });
}
const landmarkFiles = listFiles(FIXTURES_DIR, '.landmarks.json');
const labelFiles = listFiles(FIXTURES_DIR, '.labels.json');
const exerciseIds = new Set(
  fs
    .readdirSync(EXERCISES_DIR)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .map((f) => f.replace(/\.json$/, ''))
);

describe('fixtures', () => {
  it('contains the synthetic sample fixture', () => {
    expect(landmarkFiles.map(rel)).toContain(
      path.join('_synthetic', 'standing-still.landmarks.json')
    );
  });

  it('has only landmark and label files (no video, no images)', () => {
    const all = listFiles(FIXTURES_DIR, '');
    for (const f of all) {
      if (f.includes(`${path.sep}__tests__${path.sep}`)) continue;
      if (rel(f) === 'README.md') continue;
      expect(rel(f)).toMatch(
        /\.(landmarks|labels)\.json$|\.(mlkit|mp-lite|mp-full(-g6-(15|10|7\.5))?)\.landmarks\.json\.gz$/
      );
      expect(fs.statSync(f).size).toBeLessThan(5 * 1024 * 1024);
    }
  });

  // R07 (ADR-0006): the landmarks each app detector saw in device-replay,
  // gzipped, next to the MediaPipe (Python) fixture of the same clip.
  // R10: `mp-full-g6-<level>` = the G6 frame-skip replay at that level.
  const DETECTOR_FIXTURE =
    /^(.+)\.(mlkit|mp-lite|mp-full(?:-g6-(15|10|7\.5))?)\.landmarks\.json\.gz$/;
  const detectorFiles = listFiles(FIXTURES_DIR, '.landmarks.json.gz');

  it('has detector fixtures only for clips with a MediaPipe fixture', () => {
    const base = new Set(landmarkFiles.map((f) => rel(f)));
    for (const f of detectorFiles) {
      const m = rel(f).match(DETECTOR_FIXTURE);
      expect(m).not.toBeNull();
      expect(base.has(`${m![1]}.landmarks.json`)).toBe(true);
    }
  });

  it('keeps detector fixtures to joint coordinates (face detail zeroed, valid frames)', () => {
    for (const f of detectorFiles) {
      const [, stem, detector, g6Level] = rel(f).match(DETECTOR_FIXTURE)!;
      const doc = JSON.parse(gunzipSync(fs.readFileSync(f)).toString('utf8'));
      expect(doc.meta.extractor.detector).toBe(detector);
      // A G6 file says its level; a full-rate file has none.
      expect(doc.meta.extractor.g6 ?? null).toBe(g6Level ?? null);
      expect(doc.meta.id).toBe(path.basename(stem!));
      expect(doc.frames.length).toBeGreaterThan(0);
      let lastT = -Infinity;
      for (const frame of doc.frames) {
        expect(frame.t).toBeGreaterThan(lastT);
        lastT = frame.t;
        for (const i of DETAILED_FACE_LANDMARKS) {
          const p = frame.lm[i];
          if (p.x !== 0 || p.y !== 0 || p.v !== 0) {
            throw new Error(`${rel(f)} t=${frame.t}: face point ${i} kept`);
          }
        }
      }
      expect(validatePoseFrame(doc.frames[0])).toEqual([]);
    }
  });

  // An excluded clip (R06) keeps its labels as a record, without landmarks.
  const isExcluded = (f: string) =>
    typeof JSON.parse(fs.readFileSync(f, 'utf8')).excluded === 'string';

  it('pairs every labels file with a landmarks file and vice versa', () => {
    const stem = (f: string) => f.replace(/\.(landmarks|labels)\.json$/, '');
    expect(
      labelFiles
        .filter((f) => !isExcluded(f))
        .map(stem)
        .sort()
    ).toEqual(landmarkFiles.map(stem).sort());
  });

  it('keeps no landmarks and no evaluation for an excluded clip', () => {
    const stem = (f: string) => f.replace(/\.(landmarks|labels)\.json$/, '');
    const withLandmarks = new Set(landmarkFiles.map(stem));
    for (const f of labelFiles.filter(isExcluded)) {
      expect(withLandmarks.has(stem(f))).toBe(false);
      expect(JSON.parse(fs.readFileSync(f, 'utf8')).evaluate).toEqual([]);
    }
  });

  describe.each(landmarkFiles.map((f) => [rel(f), f]))('%s', (_name, file) => {
    const raw = fs.readFileSync(file as string, 'utf8');
    const doc = JSON.parse(raw);

    it('rounds landmark values to at most 4 decimals and keeps z', () => {
      const frames = doc.frames as Array<{ lm: Array<Record<string, number>> }>;
      const tooLong = (x: number) => (String(x).split('.')[1] ?? '').length > 4;
      let withZ = 0;
      for (const f of frames) {
        for (const p of f.lm) {
          for (const k of ['x', 'y', 'z', 'v']) {
            if (p[k] !== undefined && tooLong(p[k]!)) {
              throw new Error(`${k}=${p[k]} has more than 4 decimals`);
            }
          }
          if (p.z !== undefined) withZ += 1;
        }
      }
      if (!doc.meta.synthetic) expect(withZ).toBeGreaterThan(0);
    });

    it('has meta with id, source license and (if real) sha256', () => {
      expect(path.basename(file as string)).toBe(
        `${doc.meta.id.replace(/^synthetic-/, '')}.landmarks.json`
      );
      expect(typeof doc.meta.source.license).toBe('string');
      if (!doc.meta.synthetic) {
        expect(doc.meta.source.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(doc.meta.extractor.modelSha256).toMatch(/^[0-9a-f]{64}$/);
      }
    });

    it('has only valid PoseFrames with increasing timestamps', () => {
      expect(doc.frames.length).toBeGreaterThan(0);
      let lastT = -1;
      for (const frame of doc.frames) {
        expect(validatePoseFrame(frame)).toEqual([]);
        expect(frame.t).toBeGreaterThan(lastT);
        lastT = frame.t;
      }
    });

    it('does not keep detailed face landmarks (privacy rule)', () => {
      for (const frame of doc.frames) {
        for (const i of DETAILED_FACE_LANDMARKS) {
          expect(frame.lm[i]).toEqual({ x: 0, y: 0, v: 0 });
        }
      }
    });
  });

  describe.each(labelFiles.map((f) => [rel(f), f]))('%s', (_name, file) => {
    const labels = JSON.parse(fs.readFileSync(file as string, 'utf8'));

    it('is a well-formed labels document', () => {
      expect(typeof labels.id).toBe('string');
      expect(typeof labels.method).toBe('string');
      expect(typeof labels.labeledBy).toBe('string');
      expect(typeof labels.reviewed).toBe('boolean');
      if (typeof labels.excluded === 'string') {
        expect(labels.excluded.length).toBeGreaterThan(20);
        return;
      }
      if (labels.split === 'study') {
        // R24: windows of a posture, measured but never scored.
        expect(labels.evaluate).toEqual([]);
        expect(labels.postures.length).toBeGreaterThan(0);
        const { frames } = JSON.parse(
          fs.readFileSync(
            (file as string).replace('.labels.', '.landmarks.'),
            'utf8'
          )
        );
        for (const p of labels.postures) {
          expect(['knees', 'sunk', 'sagging', 'straight-arm']).toContain(
            p.posture
          );
          expect(p.toMs).toBeGreaterThan(p.fromMs);
          expect(p.fromMs).toBeLessThan(frames.at(-1).t);
        }
        return;
      }
      expect(labels.evaluate.length).toBeGreaterThan(0);
      for (const ev of labels.evaluate) {
        expect(exerciseIds.has(ev.exercise)).toBe(true);
        expect(['positive', 'fault', 'negative']).toContain(ev.kind);
        if (ev.kind === 'negative') expect(ev.reps ?? 0).toBe(0);
        if (ev.repEndsMs) expect(ev.repEndsMs).toHaveLength(ev.reps);
        for (const f of ev.faults ?? []) {
          expect(f.toMs).toBeGreaterThanOrEqual(f.fromMs);
        }
      }
    });
  });
});

describe('dev / holdout split', () => {
  const manifest = new Map(readManifest().map((e) => [e.id, e]));
  const real = labelFiles
    .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
    .filter((l) => !String(l.id).startsWith('synthetic'))
    .filter((l) => manifest.has(l.id) || l.split !== undefined);

  it('reads the manifest', () => {
    expect(manifest.size).toBeGreaterThan(30);
    for (const e of manifest.values()) expect(e.person).toBeDefined();
  });

  it('gives every real clip a split that matches the manifest', () => {
    expect(real.length).toBeGreaterThan(0);
    for (const l of real) {
      // demo (R16, ADR-0025): public demo clips, never tuned on or scored.
      // study (R24, ADR-0033): posture windows for one measurement.
      expect(['dev', 'holdout', 'demo', 'study']).toContain(l.split);
      expect({ id: l.id, split: manifest.get(l.id)?.split }).toEqual({
        id: l.id,
        split: l.split,
      });
    }
  });

  it('takes nothing from a source kept for the sealed holdout', () => {
    // R24: two of them were downloaded by mistake before this test existed.
    const kept = JSON.parse(
      fs.readFileSync(
        path.resolve(__dirname, '../../tools/fixtures/reserved.json'),
        'utf8'
      )
    ) as { dvids: string[]; mmfit: string[]; mendeleyOpen: string[] };
    const rule = fs.readFileSync(
      path.resolve(__dirname, '../../docs/MILESTONES.md'),
      'utf8'
    );
    for (const id of [...Object.values(kept).slice(1)].flat())
      expect(rule).toContain(id);
    const taken = [...manifest.values()].filter(({ id, split }) => {
      if (split === 'holdout') return false;
      const dvids = /-dvids-(\d+)/.exec(id)?.[1];
      const mmfit = /-mmfit-(w\d{2})/.exec(id)?.[1];
      const mendeley = /-mendeley-(s\d{3})/.exec(id)?.[1];
      return (
        (dvids && kept.dvids.includes(dvids)) ||
        (mmfit && kept.mmfit.includes(mmfit)) ||
        (mendeley && !kept.mendeleyOpen.includes(mendeley))
      );
    });
    expect(taken).toEqual([]);
  });

  it('never puts one person in both splits', () => {
    const splitsOf = new Map<string, Set<string>>();
    for (const l of real) {
      const person = manifest.get(l.id)!.person!;
      if (l.split === 'study') expect(l.person).toBe(person);
      splitsOf.set(person, (splitsOf.get(person) ?? new Set()).add(l.split));
    }
    for (const [person, splits] of splitsOf) {
      expect({ person, splits: [...splits] }).toEqual({
        person,
        splits: [[...splits][0]],
      });
    }
    // The holdout set is sealed on branch data/holdout-v2 (QC-R03) and only
    // merged for the final measurement, so a branch may hold dev clips only.
    const all = [...splitsOf.values()].flatMap((x) => [...x]);
    expect(
      all.every((s) => ['dev', 'holdout', 'demo', 'study'].includes(s))
    ).toBe(true);
    expect(all).toContain('dev');
  });
});

describe('python pipeline', () => {
  it('drops the same face landmarks as @gfe/core', () => {
    const py = fs.readFileSync(
      path.resolve(__dirname, '../../tools/fixtures/common.py'),
      'utf8'
    );
    const m = py.match(/DETAILED_FACE_LANDMARKS = \[([^\]]*)\]/);
    expect(m).not.toBeNull();
    const ids = m![1]!.split(',').map((s) => Number(s.trim()));
    expect(ids).toEqual([...DETAILED_FACE_LANDMARKS]);
  });
});
