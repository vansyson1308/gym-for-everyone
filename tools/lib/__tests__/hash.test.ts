import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { sha256, sha256File } from '../hash';

describe('sha256', () => {
  it('matches the well-known digest of "abc"', () => {
    expect(sha256('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('hashes files the same way as their contents', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gfe-hash-'));
    try {
      const file = path.join(dir, 'sample.txt');
      writeFileSync(file, 'Gym for Everyone');
      expect(sha256File(file)).toBe(sha256('Gym for Everyone'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
