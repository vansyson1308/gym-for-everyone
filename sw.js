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
const PRECACHE = {"version":"50a0735dfe63","core":{"apple-touch-icon.png":"888c491753e478b7b1a91ab2f62ae29e1dde35aed7dc104e64df3e19bd835604","assets/detector-Us2rajG1.js":"d3673a96b4967eef80ad56f77be506895874df33103fd00979656c4cc932b6bd","assets/index-CGJVHP3j.js":"22900a9fc750bf0a1dbb39a421c54966c550fd8577e2bbd725b9727318808764","assets/model-BoH5I0Rs.js":"d4bf9d1c5169968f82aa3d4301f717ef74c7db92f3e7bcd8185bfd6fe5df5907","assets/styles-BCGI9ZjG.js":"6b9bdd123730e18ff5ff0f3579ad29dce760bffc88ced3e6989c775dc87fcfeb","assets/styles-BIn2xdpJ.css":"0290b669bf47bc982fb8746fa85cd47836ed35578d0e2d1ff3f554b2342241e6","assets/voice-C0y1NM9k.js":"08e27bc25872a39ef74005070ff33d59951c0d3588f43cd7c3382a6a1fbd1838","data/preview/index.json":"a288c95e72fc15dcb1783cf2fa0d63d21543b87b8c11423a19285ce5785baeee","data/preview/plank.json":"a21cb614c1abdf181bb3b918990519440f18775bb0a18b3377d73c9506ceb1a5","data/preview/pushup-clean.json":"dc2b01374f5b47061e596eea8fda4685c65e84319ee244ac67fab31f50680774","data/preview/pushup-hips.json":"e74e54176205d61e7eeaa78dc6c8db94bddd08fb618c17142beecae8f32f7a08","data/preview/pushup-slowing.json":"539d395a3d52826023dc2905930d2e9ec721d0a5ba55546e0957bfdecf14250b","data/preview/squat-clean.json":"05afacd4578f4a08df5ebb2bbaf25c99845930c103f960df992008e2dc6b013f","data/preview/squat-shallow.json":"7e798e44c7ae2b1ebfe8b4bf4c3be8ba46ce87e103071ddcc34efe87f423f17c","favicon.svg":"3fd7678520c33e6b25058a631cc2356851eeca2757951a2e85ebec5da70b9a73","icon-192.png":"95191cf56708d3ccaee1da932a311a41084f8995ed2b7d88b4a4ca65e21638f3","icon-512.png":"bcb38e87ff5e2ff8a18525fbaa3416b331d7bacd3305b1e825fc22c492e1a98d","icon-maskable-512.png":"383436765b9d8ebb7be69576d7ccf975c9af39d93fa3016ad5770d80a3953f91","icon.svg":"561ca4e0de74dcdaa3b7cc73b38877308e5f8ceba71024f3b8ba555eba8f7e6b","index.html":"7a1e51dbaa6df4eeadc9d51d6609f166aa7dbda9855e75c0b197805460a37e83","licenses.txt":"89b61f2ed987738f903f2bc49d216b1e1f6437841d681a12d22bdc782ca0e198","manifest.webmanifest":"c0a59a96ec9f6179eab0e0267ae68b0ee319bc7a70c53ecdd38e238f4e0a840f","privacy.html":"9d726578c59f3a8e4c869952add4f785c263518d5a1f556b888c87a1acd4c6c7","terms.html":"2564a37cac188aedf0d3ced0811690e27211c64625b895aa0d8c0e4e213c7dd1","voice.html":"5eff18f19344009b19d3c148d1412e762e02a9d3acd6e6d948eb84ba8849d4c9","voice/cue.hips-up-now.mp3":"f593a2d41dc8af7920cf195eb2e70745e84146b39f8422925b79929c9680946c","voice/flow.go.mp3":"13128d2392330b27793d92f7b104d2468b64fca054ae6ead5c9bc962a6dcb7ea","voice/flow.restOver.mp3":"e902a405bf41189f835d2b3d10b0b3725546331a0010c976e699f1fa5bbef362","voice/flow.restStart.mp3":"e101e3a572fa76c6cc775a7ce2a1591a679e9c4b08c6ce8fe1176613882bbe49","voice/flow.workoutDone.mp3":"adf1d36f36925e4a30feaffd7ed597c47c2adcea2a053d56c6cad95a287716ec","voice/line.session.hold.done.01.mp3":"4cd8b279f749751e123663b9fe946a4771e54bf25cd81ff272ea30f1a9d451fc","voice/line.session.hold.done.02.mp3":"7362bbe74d4ea03355ca13bd7621234d58cb8bba1a81c0f141c253a1f06a672d","voice/line.session.hold.half.01.mp3":"9ee90d32cd79d5cee5400a1bca8738415f891b32882f7b95d9263ddf4a672c5f","voice/line.session.hold.half.02.mp3":"eefa8713c3e3dbfb313f5e9383c0ad86a6adcbd24e261f07c7c5a878530e49ee","voice/line.session.recount.01.mp3":"51bcca1ab55b0f7657fb4afc00a358f03dfa7c55e2e28742fff2649240a1c4c3","voice/manifest.json":"7fbd5df119934226db257d25dc1a607b15a11d74805ac54203a666db98b9fe21","voice/num.1.mp3":"90e8aa1de3e83f4c7451a629191e4f05f72b278377124e39bc04de090c181940","voice/num.10.mp3":"3990b40059439b915cbafc35003f25f013d5004b3563e781b8c4d48ed8c1e4ea","voice/num.11.mp3":"5576c1e62234a2ce2ce003720128839f67fbe211f95b006e6c223001cf49304d","voice/num.12.mp3":"a74a487acfee0dd30d4829a10dc4544bca1c397bd8008380f51fe92ff33052dc","voice/num.13.mp3":"59b9ec474574b757c61918444ce394434468be893a17f743c2d596a0102b5a9f","voice/num.14.mp3":"a01b607a954f0b231480d9137f0fc30450ad52933e32f2a4e0f35d937303ab2b","voice/num.15.mp3":"fc488861a200fdec79329c7ba84715d9ad9d7bb734387d0ab2e5950076d938d5","voice/num.16.mp3":"6b0787ef38db08cdc7334a35e5ad276536821074e3c315bd4919f35942d34a33","voice/num.17.mp3":"2b4ae9ed0ba10b92a463409d1c6d24d1260592f914c92029f552c364780367c1","voice/num.18.mp3":"0017dda63eb5e446502cdab5333fbd2ef36462ccee73255392ec671fcdbd07a9","voice/num.19.mp3":"3f471cbb02454082ebe0d4443280e61f9b5c18e041e4c1205be24fb50a772071","voice/num.2.mp3":"df55febc0267b7735689274d9119d9f221b05327d9f45498cb48b14ddd4e0a59","voice/num.20.mp3":"ae9f7f3c84c52e1df48bcde2ab0456225b26e1ef3eae8bd6722aa73a1b2cfd7d","voice/num.3.mp3":"a4678a838e2aa0a2cc8b52da46352f217a632bb1d9b9edd858e4bb7a7f871488","voice/num.4.mp3":"310779eb50dae42a130d24e78639bda18b1acd201a4bce77ec5b1887a4fa12e4","voice/num.5.mp3":"9b8db55d060f98196607a8665db2b7af3e6a63eab51885f692dc75fc2f05a714","voice/num.6.mp3":"124f3a18c8a308df2d60d0e9fce3bcf0f9d9155db667f35c322d486fdeab1133","voice/num.7.mp3":"352df70d86f1b2a8d5a26c909b7b0abb8854b8e2d7a161649168a3b05ec5b8bc","voice/num.8.mp3":"e902aa0ce9839e43fc8380517923ebaf8df5a888ab5a33deac9dc0b4b584b569","voice/num.9.mp3":"2b38a1049c86f7c51ca5011004cad2eb21b15fe487bfa6e7a02a665e566291c3","voice/safety.prefix.mp3":"4615b7b5bf88949faefd2f9302c0589ea38f4e6152d343bc6625bc0b6e704629","voice/safety.start.single-leg-squat.1.mp3":"34d602f4520431500777bc046b3962ae4c9be7d6e2b9496f23cd60e41eb6ce5f","voice/safety.start.single-leg-squat.2.mp3":"a8d018aee7f43ee5274159d673fc5a2a8197efafdbded28552e776642d18a872","voice/safety.start.step-down.1.mp3":"a63718d69541ab9a5e4d2c260ebec0dc08460f28dadd0cc5c56875df3433bc6e","voice/safety.start.step-down.2.mp3":"34d602f4520431500777bc046b3962ae4c9be7d6e2b9496f23cd60e41eb6ce5f","voice/safety.start.step-down.3.mp3":"a8d018aee7f43ee5274159d673fc5a2a8197efafdbded28552e776642d18a872","voice/sfx.session.count.half.01.mp3":"d940508c625f3890e92fc65fda801459e00f4b90e194971bd788d27f1a7282fc","voice/sfx.session.count.half.02.mp3":"af690343cffa82c1e50f15843ccac28bebfa5f3590854e5d3ab5843f21e5faf8","voice/sfx.session.count.half.03.mp3":"5e4c3ab58bdfc059116b633769ca0f33d1244c15d9a5134adddbbdc26ff6eaad","voice/sfx.session.count.plain.02.mp3":"20a499c07a2d926a72b820ae07ad244246e26c15817958352bddbf7b5e391bb6","voice/sfx.session.count.plain.03.mp3":"4997dc9365384b49bde9d66f632da44cc9e88a0a029daa5c90608a650e7cd8d6","voice/sfx.session.count.plain.04.mp3":"0df36c89f29ef2d4f1311c6b2639df590e7a4ba899592a4d52c564eaf31ad524","voice/sfx.session.count.plain.05.mp3":"088f212ee4ce8120a87accf2f4eed2d12af085dc26845a499d68632d4f7c6a13","voice/sfx.session.done.01.mp3":"b6ba11949a9ab7daf0e785ff143b379405fae36cc37111e6abbe64d3c6369503","voice/sfx.session.done.02.mp3":"a503ce9a652001d54f3b47a94592a6ef137d2e8652e07b8a1aae765cca8017c0","voice/sfx.session.done.03.mp3":"849ff2ca2dffee80bbb79f85489c8b05159b39daa0c6bad052ab44af91996584","voice/sfx.session.last.one.01.mp3":"d07d164d56760ccedf3d801735112b923e779a6e85a50a2e8911c73502772642","voice/sfx.session.last.one.02.mp3":"e24834109bc55c4d1bbfff0d46bcc63c02039ea75e8e5bb938004638cccef1c2","voice/sfx.session.last.one.03.mp3":"cb322d3dd987b485692c2650a1d15e521e948842836f74fc4d238bf9e1db69bd","voice/sfx.session.last.two.01.mp3":"4d08e053590f327145c1254a2237c7b417fe2573537d16d891d38a3baddc9e99","voice/sfx.session.last.two.02.mp3":"8b663a275cf17fba77a5c76968f55cd7a6622df239c12ac68dc7ff0a5593a449","voice/sfx.session.last.two.03.mp3":"14aec8336962d8e0a1ab41303165cae1bb57587c4a95620d170db7d26204cb6c","voice/sfx.session.slowing.01.mp3":"b8d71902ccd0823d2cbc99a7b2d2eb5ed61c4e68caf9271d8f2e87b4d03739a7","voice/sfx.session.slowing.02.mp3":"725fa7ec8d50d878f2da3cf478508aa6e8b5eb5a0151c0083d2f9a562bc0d162","voice/sfx.session.slowing.near.01.left1.mp3":"c7741e2cc52aef240d340626040ca5f802082f6e5867a3682d9d3382858ac8a0","voice/sfx.session.slowing.near.01.left2.mp3":"4619b18abe605e7b2bb8c8b43e41d93482ceab6495902c71a3412ed9fabff3ef"},"camera":{"models/pose_landmarker_full.task":"5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1","wasm/vision_wasm_internal.js":"6f6b86509cf9e163ea1cfec7edc8cf53732699c04781e4c21c557c1ba402310e","wasm/vision_wasm_internal.wasm":"cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b","wasm/vision_wasm_nosimd_internal.js":"9f8fc960e363f0fb2f42f7937b97ae9cf9a5630490f71031fa90caa9bb121938","wasm/vision_wasm_nosimd_internal.wasm":"924274fcd5ac8985f6570a8573e7971b7bd2d580ba1b8f3beb0ba8f95db6347c"}};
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
