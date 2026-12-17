/**
 * The committed voice pack (apps/web-demo/public/voice) matches the content:
 * every clip the page can ask for is there, spoken from the current text
 * (text hash), no orphan file, every file's sha256 as the manifest says,
 * and the pack stays small enough to commit (≤ 2 MB, R13 MS-12).
 */
import { describe, expect, it } from '@jest/globals';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { voiceClips } from '../clips';

const DIR = path.resolve(__dirname, '../../../apps/web-demo/public/voice');
type Entry = {
  file: string;
  sha256: string;
  ms: number;
  text: string;
  hash: string;
};
const manifest = JSON.parse(
  readFileSync(path.join(DIR, 'manifest.json'), 'utf8')
) as {
  version: string;
  voice: string;
  format: string;
  clips: Record<string, Entry>;
};

describe('voice pack', () => {
  const clips = voiceClips();

  it('has every clip, from the current text', () => {
    for (const c of clips) {
      const e = manifest.clips[c.id];
      expect(e).toBeDefined();
      expect({ id: c.id, hash: e!.hash, text: e!.text }).toEqual({
        id: c.id,
        hash: c.hash,
        text: c.text,
      });
    }
    expect(Object.keys(manifest.clips).sort()).toEqual(
      clips.map((c) => c.id).sort()
    );
  });

  it('has files that match their sha256, and nothing else', () => {
    const files = readdirSync(DIR).filter((f) => f !== 'manifest.json');
    expect(files.sort()).toEqual(
      Object.values(manifest.clips)
        .map((e) => e.file)
        .sort()
    );
    for (const e of Object.values(manifest.clips)) {
      const sha = createHash('sha256')
        .update(readFileSync(path.join(DIR, e.file)))
        .digest('hex');
      expect({ file: e.file, sha }).toEqual({ file: e.file, sha: e.sha256 });
      expect(e.ms).toBeGreaterThan(150);
      expect(e.ms).toBeLessThan(4000);
    }
  });

  it('stays under 2 MB', () => {
    const bytes = readdirSync(DIR).reduce(
      (n, f) => n + statSync(path.join(DIR, f)).size,
      0
    );
    expect(bytes).toBeLessThan(2 * 1024 * 1024);
    expect(manifest.format).toBe('mp3');
  });

  it('reads numbers the Northern way', () => {
    const t = (id: string) => clips.find((c) => c.id === id)!.tts;
    expect(t('num.15')).toBe('Mười lăm.');
    expect(t('num.4')).toBe('Bốn.');
    expect(t('num.14')).toBe('Mười bốn.');
  });
});
