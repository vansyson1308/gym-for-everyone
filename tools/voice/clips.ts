/**
 * The voice pack's clip list (R13 MS-12): every clip the page can play,
 * from the same mapping the page uses (apps/web-demo/src/lib/voiceCore.ts),
 * with the text VieNeu reads after normalisation.
 *
 *   yarn voice:clips [out.json]   (default .cache/voice/clips.json)
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { numberWords } from '@gfe/session';
import {
  CUES,
  FLOW_LINES,
  SAFETY_CUES,
  SESSION_CONTENT,
  START_SAFETY,
} from '../../apps/web-demo/src/lib/content';
import { clipTexts } from '../../apps/web-demo/src/lib/voiceCore';
import { normalizeVi } from './normalize';

export type ClipSpec = { id: string; text: string; tts: string; hash: string };

export function voiceClips(): ClipSpec[] {
  const texts = clipTexts(
    SESSION_CONTENT,
    CUES,
    FLOW_LINES,
    SAFETY_CUES,
    START_SAFETY,
    (n) => numberWords(n, 'vi')
  );
  return Object.entries(texts)
    .map(([id, text]) => {
      const tts = normalizeVi(text);
      const hash = createHash('sha256').update(tts).digest('hex').slice(0, 16);
      return { id, text, tts, hash };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename)
) {
  const out = path.resolve(process.argv[2] ?? '.cache/voice/clips.json');
  mkdirSync(path.dirname(out), { recursive: true });
  const clips = voiceClips();
  writeFileSync(out, JSON.stringify(clips, null, 2) + '\n');
  console.log(`${clips.length} clips → ${out}`);
}
