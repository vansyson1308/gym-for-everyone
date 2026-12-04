import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';

const CONTENT_DIR = path.resolve(__dirname, '..');
const REQUIRED_DIRS = ['exercises', 'coach', 'motion'];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : walk(full);
    }
    return [full];
  });
}

describe('content/', () => {
  it.each(REQUIRED_DIRS)('has the %s directory', (name) => {
    expect(fs.statSync(path.join(CONTENT_DIR, name)).isDirectory()).toBe(true);
  });

  it('only contains JSON files that parse (schemas arrive in M1)', () => {
    const jsonFiles = walk(CONTENT_DIR).filter((f) => f.endsWith('.json'));
    for (const file of jsonFiles) {
      expect(() => JSON.parse(fs.readFileSync(file, 'utf8'))).not.toThrow();
    }
  });

  it('contains no video files', () => {
    const videos = walk(CONTENT_DIR).filter((f) =>
      /\.(mp4|mov|webm|mkv|avi)$/i.test(f)
    );
    expect(videos).toEqual([]);
  });
});
