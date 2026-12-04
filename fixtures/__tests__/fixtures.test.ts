import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DETAILED_FACE_LANDMARKS, validatePoseFrame } from '@gfe/core';

const FIXTURES_DIR = path.resolve(__dirname, '..');

function listFixtureFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : listFixtureFiles(full);
    }
    return entry.name.endsWith('.json') ? [full] : [];
  });
}

const files = listFixtureFiles(FIXTURES_DIR);

describe('fixtures', () => {
  it('contains at least the synthetic sample fixture', () => {
    expect(files.map((f) => path.relative(FIXTURES_DIR, f))).toContain(
      path.join('_synthetic', 'standing-still.json')
    );
  });

  describe.each(files.map((f) => [path.relative(FIXTURES_DIR, f), f]))(
    '%s',
    (_name, file) => {
      const doc = JSON.parse(fs.readFileSync(file as string, 'utf8'));

      it('has meta with id, source license and labels', () => {
        expect(typeof doc.meta.id).toBe('string');
        expect(typeof doc.meta.source.license).toBe('string');
        expect(doc.meta.labels).toBeDefined();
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
    }
  );
});
