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
const PRECACHE = {"version":"db179dff11ca","core":{"apple-touch-icon.png":"888c491753e478b7b1a91ab2f62ae29e1dde35aed7dc104e64df3e19bd835604","assets/detector-Us2rajG1.js":"d3673a96b4967eef80ad56f77be506895874df33103fd00979656c4cc932b6bd","assets/index-Bzt9NpmC.js":"fd35279eede1b3c8f4fb8ab54a01f4e0833661008a952a66d5e18f3efea6c8e4","assets/model-BoH5I0Rs.js":"d4bf9d1c5169968f82aa3d4301f717ef74c7db92f3e7bcd8185bfd6fe5df5907","assets/styles-D6wLtyNd.css":"9c49d7feda914d05b5384904069dc90213b9059ed32a5f90f9ab44572d8a9052","assets/styles-IUxo11wc.js":"9145d4959ded87a9dad371fed8c477f7c543729c06d38821455420f6b850d144","assets/voice-BsPC1Dsx.js":"fc2e81c00f46c64b27aa60b847236a47be0a4a5dbb379a798c372d16b189ba43","data/preview/index.json":"a288c95e72fc15dcb1783cf2fa0d63d21543b87b8c11423a19285ce5785baeee","data/preview/plank.json":"a21cb614c1abdf181bb3b918990519440f18775bb0a18b3377d73c9506ceb1a5","data/preview/pushup-clean.json":"dc2b01374f5b47061e596eea8fda4685c65e84319ee244ac67fab31f50680774","data/preview/pushup-hips.json":"e74e54176205d61e7eeaa78dc6c8db94bddd08fb618c17142beecae8f32f7a08","data/preview/pushup-slowing.json":"539d395a3d52826023dc2905930d2e9ec721d0a5ba55546e0957bfdecf14250b","data/preview/squat-clean.json":"05afacd4578f4a08df5ebb2bbaf25c99845930c103f960df992008e2dc6b013f","data/preview/squat-shallow.json":"7e798e44c7ae2b1ebfe8b4bf4c3be8ba46ce87e103071ddcc34efe87f423f17c","favicon.svg":"3fd7678520c33e6b25058a631cc2356851eeca2757951a2e85ebec5da70b9a73","icon-192.png":"95191cf56708d3ccaee1da932a311a41084f8995ed2b7d88b4a4ca65e21638f3","icon-512.png":"bcb38e87ff5e2ff8a18525fbaa3416b331d7bacd3305b1e825fc22c492e1a98d","icon-maskable-512.png":"383436765b9d8ebb7be69576d7ccf975c9af39d93fa3016ad5770d80a3953f91","icon.svg":"561ca4e0de74dcdaa3b7cc73b38877308e5f8ceba71024f3b8ba555eba8f7e6b","index.html":"e4ff392777f6383135827e435d6518e2019d080ad14f95e96ca398f1c4fce74a","manifest.webmanifest":"c0a59a96ec9f6179eab0e0267ae68b0ee319bc7a70c53ecdd38e238f4e0a840f","voice.html":"8200402cc1e43d97fac1d42bdd9d9650dc7d7898b8f469e767f57ed70a790576","voice/cue.hips-up-now.mp3":"5474e1e84bc0474d269d87cafae37aeaff177f6c14fd70cd2ea3c0a9239f8f80","voice/flow.go.mp3":"5eef656c799c6ef4cd0c342a5b562aa9e0f642c572524d334d9e539691165d29","voice/flow.restOver.mp3":"e902a405bf41189f835d2b3d10b0b3725546331a0010c976e699f1fa5bbef362","voice/flow.restStart.mp3":"84fe236792e74626e93acf3ff2330dda2c640ead0d14af0844654a62738304c5","voice/flow.workoutDone.mp3":"5d370b3810430e00507e38f0b1d64da718c98fa60fabed39f1bad406302d07b0","voice/line.session.hold.done.01.mp3":"4cd8b279f749751e123663b9fe946a4771e54bf25cd81ff272ea30f1a9d451fc","voice/line.session.hold.done.02.mp3":"626d404174ece66f066627a0275c8f4b496f82c65892d632b30c6f073c0d2b5f","voice/line.session.hold.half.01.mp3":"9ee90d32cd79d5cee5400a1bca8738415f891b32882f7b95d9263ddf4a672c5f","voice/line.session.hold.half.02.mp3":"eefa8713c3e3dbfb313f5e9383c0ad86a6adcbd24e261f07c7c5a878530e49ee","voice/line.session.recount.01.mp3":"3d2a63e0b1d55435a5973fb56f73892502101b9d7a55ad8249ea46f8877a5e14","voice/manifest.json":"d6997725c274ae8729eefb4cd0856ba530b27f69da5179850d6254d5a3fc8411","voice/num.1.mp3":"cbc4039328433cfb7bc0cbf3e42b85f11204f8e95998d7352d4dc9eec443ee50","voice/num.10.mp3":"d2c5eac8f091594c3cbc16aa62d4ee702eed7d50833015da82f04f1d729762ad","voice/num.11.mp3":"1dc5cd8fb495d0ecda2193d3fb317c37de1b8d62e3f32b9d3ee449f409dc01c0","voice/num.12.mp3":"883ed8e2fef3d6841900c9dc4c39e3416486f77ab171b5265b9f7cbed21d8158","voice/num.13.mp3":"805d344fc9f1fcd545ebe47aa257ad8d21486f529435a770db564018566e7e40","voice/num.14.mp3":"a40b94976c0ebc72022b2d2d1c2a3a189b327ee37f8de8905452a9462fd5b283","voice/num.15.mp3":"fc488861a200fdec79329c7ba84715d9ad9d7bb734387d0ab2e5950076d938d5","voice/num.16.mp3":"ce445d41bb4719fadb82a066f878f36fcb2f92a95234f6a1a63b0c9fb23c6f2e","voice/num.17.mp3":"2b4ae9ed0ba10b92a463409d1c6d24d1260592f914c92029f552c364780367c1","voice/num.18.mp3":"0017dda63eb5e446502cdab5333fbd2ef36462ccee73255392ec671fcdbd07a9","voice/num.19.mp3":"0ba36420406350c4ea9908475d56a6ee32110d645eccd597492e8e401cde7b53","voice/num.2.mp3":"df55febc0267b7735689274d9119d9f221b05327d9f45498cb48b14ddd4e0a59","voice/num.20.mp3":"b9e99e538fa5fafb5ac40ba465e949c712f5b8919ca4be2f025330c1c0830dd3","voice/num.3.mp3":"6c3c0ce058f415a064946c7befaaceec69d79fe9f68d5d467143263e276d6cea","voice/num.4.mp3":"e3af047074cab2224736bcd57726d72314e1b70b46e205c4a8bafb7f357b01fc","voice/num.5.mp3":"2b85a213050809277312a53cdb5fd6d0c7d3565d1171b773ab51e08be8ae5e32","voice/num.6.mp3":"2e13c9d0b6aa7357ff84d005e7463c95c88a8c9a64c1615b756c3d1e79b6f9b4","voice/num.7.mp3":"352df70d86f1b2a8d5a26c909b7b0abb8854b8e2d7a161649168a3b05ec5b8bc","voice/num.8.mp3":"e902aa0ce9839e43fc8380517923ebaf8df5a888ab5a33deac9dc0b4b584b569","voice/num.9.mp3":"2b38a1049c86f7c51ca5011004cad2eb21b15fe487bfa6e7a02a665e566291c3","voice/safety.prefix.mp3":"23b55b80c26bfde94d3ecf00f1c9e539d6cd98083db20ebbbd328e5bfb71de5d","voice/safety.start.single-leg-squat.1.mp3":"7263bd1ac96b7eb1a6bd2e5c4d04e689ab68cebd0fdb4f723ed15516070fdd31","voice/safety.start.single-leg-squat.2.mp3":"8f011472a081701b3f422c347f68448b5788a4a3b357c301b019fb2f08fdc988","voice/safety.start.step-down.1.mp3":"fc32aef700b33855d71329c81646e838892083b93ff0b22c2e50584d23e29677","voice/safety.start.step-down.2.mp3":"7263bd1ac96b7eb1a6bd2e5c4d04e689ab68cebd0fdb4f723ed15516070fdd31","voice/safety.start.step-down.3.mp3":"8f011472a081701b3f422c347f68448b5788a4a3b357c301b019fb2f08fdc988","voice/sfx.session.count.half.01.mp3":"6b68f018b01a1d6d924ac5d1d5a3c5b5d52a243a7a4caff618497772ee6d0de6","voice/sfx.session.count.half.02.mp3":"af690343cffa82c1e50f15843ccac28bebfa5f3590854e5d3ab5843f21e5faf8","voice/sfx.session.count.half.03.mp3":"5e4c3ab58bdfc059116b633769ca0f33d1244c15d9a5134adddbbdc26ff6eaad","voice/sfx.session.count.plain.02.mp3":"072be27100a83707fb31ea3d82841db9603196c4ddaf7794e054c0896d542b05","voice/sfx.session.count.plain.03.mp3":"4997dc9365384b49bde9d66f632da44cc9e88a0a029daa5c90608a650e7cd8d6","voice/sfx.session.count.plain.04.mp3":"0df36c89f29ef2d4f1311c6b2639df590e7a4ba899592a4d52c564eaf31ad524","voice/sfx.session.count.plain.05.mp3":"088f212ee4ce8120a87accf2f4eed2d12af085dc26845a499d68632d4f7c6a13","voice/sfx.session.done.01.mp3":"b6ba11949a9ab7daf0e785ff143b379405fae36cc37111e6abbe64d3c6369503","voice/sfx.session.done.02.mp3":"c4e6ac220bb9aa49a59eaf4a6422667fa9dbb2f4c142add40401c20e8b1e7dd3","voice/sfx.session.done.03.mp3":"d4b59803cf407b33f2fe6f6de5cd221e4fa54b6f6281dc630edb7bad2e6fe5ac","voice/sfx.session.last.one.01.mp3":"c941f584df9b3da04ed1cd0ebda36ae1ba33a85eff8405db0b5e9bae085cd40e","voice/sfx.session.last.one.02.mp3":"e24834109bc55c4d1bbfff0d46bcc63c02039ea75e8e5bb938004638cccef1c2","voice/sfx.session.last.one.03.mp3":"965b8b1875063bf002ee265c89282f175e3a2293d345d4183db86fed1dcb28f6","voice/sfx.session.last.two.01.mp3":"4d08e053590f327145c1254a2237c7b417fe2573537d16d891d38a3baddc9e99","voice/sfx.session.last.two.02.mp3":"1f587e3787471d1ecb36c22c7345ff82a144a2264edb4de98633d38e68882c17","voice/sfx.session.last.two.03.mp3":"ba2531bb1ce37184b7adb03a69ba3fe2ecc9f7af0fc5f7598a894e1f42650eac","voice/sfx.session.slowing.01.mp3":"60ee550267ecb18bae74c64473f20c0fe828a627677a9583f30c38b30766ce9d","voice/sfx.session.slowing.02.mp3":"725fa7ec8d50d878f2da3cf478508aa6e8b5eb5a0151c0083d2f9a562bc0d162","voice/sfx.session.slowing.near.01.left1.mp3":"fa11ad433d4162362e2e1b7317f5968d893e513875cee8eb250e42d5512780c2","voice/sfx.session.slowing.near.01.left2.mp3":"4619b18abe605e7b2bb8c8b43e41d93482ceab6495902c71a3412ed9fabff3ef"},"camera":{"models/pose_landmarker_full.task":"5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1","wasm/vision_wasm_internal.js":"6f6b86509cf9e163ea1cfec7edc8cf53732699c04781e4c21c557c1ba402310e","wasm/vision_wasm_internal.wasm":"cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b","wasm/vision_wasm_nosimd_internal.js":"9f8fc960e363f0fb2f42f7937b97ae9cf9a5630490f71031fa90caa9bb121938","wasm/vision_wasm_nosimd_internal.wasm":"924274fcd5ac8985f6570a8573e7971b7bd2d580ba1b8f3beb0ba8f95db6347c"}};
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
