/**
 * The pose model of the web demo: the same file and sha256 as the Android
 * app (android/build.gradle `gfePoseModelSources.full`, ADR-0006/0007). The
 * page loads it from its own origin and checks the sha256 before use.
 */
export const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
export const MODEL_SHA256 =
  '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1';
/** Same-origin paths, relative to the page (base './'). */
export const MODEL_PATH = 'models/pose_landmarker_full.task';
export const WASM_PATH = 'wasm';

/** Lower-case hex of an ArrayBuffer's sha256 (Web Crypto). */
export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
