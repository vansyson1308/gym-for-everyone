/**
 * Service worker of the web demo (R13 MS-13, ADR-0016). Hand-written, no
 * library. `scripts`/vite.config.ts writes dist/sw.js from this file after
 * the build, replacing the PRECACHE placeholder with every built file and
 * its sha256.
 *
 * - core: the page, its scripts, the preview joint data, the voice pack and
 *   the icons. Fetched at install (no HTTP cache), each checked against its
 *   sha256; one mismatch fails the install and the previous version stays.
 * - camera: the pose model and the MediaPipe wasm (30 MB). Not fetched at
 *   install: cached the first time the camera mode asks for them, after the
 *   same sha256 check. A file that does not match is not cached and the page
 *   gets an error (the page checks the model's sha256 again itself).
 * - Anything else passes through to the network. The worker only answers
 *   GET requests to its own scope: it never sends anything anywhere else.
 *
 * Updates: a new build changes this file (the version is a hash of the file
 * list), the browser installs it next to the old one and the page offers a
 * reload; the page sends SKIP_WAITING when the person taps it.
 */
/* global self, caches, crypto, Request, Response */
const PRECACHE = self.__GFE_PRECACHE__;
const CORE = `gfe-core-${PRECACHE.version}`;
const CAMERA = 'gfe-camera';
const scope = self.registration.scope;

/** Path relative to the scope, '' for the scope itself; null outside it. */
function relPath(url, navigate) {
  const u = new URL(url);
  if (!u.href.startsWith(scope)) return null;
  if (u.search && !navigate) return null;
  const rel = decodeURIComponent(
    u.pathname.slice(new URL(scope).pathname.length)
  );
  return rel === '' ? 'index.html' : rel;
}

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Fetch a file of the build and check it; the body is kept in memory. */
async function fetchChecked(rel, sha) {
  const res = await fetch(new Request(scope + rel, { cache: 'no-cache' }));
  if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const got = await sha256Hex(buf);
  if (got !== sha) throw new Error(`${rel}: sha256 ${got} != ${sha}`);
  const type = res.headers.get('content-type') ?? 'application/octet-stream';
  return new Response(buf, { status: 200, headers: { 'content-type': type } });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CORE);
      await Promise.all(
        Object.entries(PRECACHE.core).map(async ([rel, sha]) => {
          await cache.put(scope + rel, await fetchChecked(rel, sha));
        })
      );
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('gfe-core-') && name !== CORE) {
          await caches.delete(name);
        }
      }
      // Camera files are kept by content (sha256): a new version that ships
      // the same model and wasm does not download them again.
      const keep = new Set(Object.values(PRECACHE.camera));
      const camera = await caches.open(CAMERA);
      for (const req of await camera.keys()) {
        if (!keep.has(req.url.split('/').pop())) await camera.delete(req);
      }
      await self.clients.claim();
    })()
  );
});

const inflight = new Map();

async function cameraFile(rel, sha) {
  const key = `${scope}__sha256/${sha}`;
  const cache = await caches.open(CAMERA);
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!inflight.has(sha)) {
    inflight.set(
      sha,
      fetchChecked(rel, sha)
        .then(async (res) => {
          await cache.put(key, res.clone());
          return res;
        })
        .finally(() => inflight.delete(sha))
    );
  }
  try {
    return (await inflight.get(sha)).clone();
  } catch (e) {
    return new Response(String(e), { status: 502, statusText: 'sha256' });
  }
}

async function coreFile(request, rel) {
  const hit = await caches.match(scope + rel, { cacheName: CORE });
  return hit ?? fetch(request);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const rel = relPath(req.url, req.mode === 'navigate');
  if (rel === null) return;
  if (rel in PRECACHE.core) {
    event.respondWith(coreFile(req, rel));
  } else if (rel in PRECACHE.camera) {
    event.respondWith(cameraFile(rel, PRECACHE.camera[rel]));
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
