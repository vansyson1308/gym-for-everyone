/**
 * MS-3: the built page may connect only to its own origin. `wasm-unsafe-eval`
 * lets the MediaPipe wasm compile; no other eval. Dev server is left without
 * it (Vite injects inline styles there).
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  "style-src 'self'",
  "worker-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');
