import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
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
      expect(rel(f)).toMatch(/\.(landmarks|labels)\.json$/);
      expect(fs.statSync(f).size).toBeLessThan(5 * 1024 * 1024);
    }
  });

  it('pairs every labels file with a landmarks file and vice versa', () => {
    const stem = (f: string) => f.replace(/\.(landmarks|labels)\.json$/, '');
    expect(labelFiles.map(stem).sort()).toEqual(landmarkFiles.map(stem).sort());
  });

  describe.each(landmarkFiles.map((f) => [rel(f), f]))('%s', (_name, file) => {
    const doc = JSON.parse(fs.readFileSync(file as string, 'utf8'));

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
