import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** sha256 hex digest of a buffer or string (used by fixture/voice/motion manifests). */
export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** sha256 hex digest of a file on disk. */
export function sha256File(filePath: string): string {
  return sha256(readFileSync(filePath));
}
