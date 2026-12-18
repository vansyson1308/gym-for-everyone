// C2 parity study (diagnostic, CI only; docs/parity/C2.md). The web demo's
// detector settings (apps/web-demo/src/lib/detector.ts: the app's model,
// VIDEO mode, one pose, CPU delegate, default confidences) on a clip, with
// the frame taken four ways:
//   video    the <video> element itself, as the demo's measuring page does;
//   vcanvas  the same frame drawn to a 2D canvas first, plus how the
//            browser's pixels differ from the two conversions below, on
//            both paths a page can take a video frame through: the 2D
//            canvas (`d2`) and a WebGL texture upload (`gl`, what MediaPipe
//            Tasks does with a <video>);
//   nearest  the reference decode (ffmpeg raw YUV) converted with the
//            Android app's own formula (YuvMath.toArgb, nearest chroma);
//   bilinear the same with 9:3:3:1 bilinear chroma (YuvMath.toArgbBilinear).
// Only joint coordinates and sums leave the page.
import { FilesetResolver, PoseLandmarker } from '/tv/vision_bundle.mjs';

const LANDMARK_COUNT = 33;
const FACE = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
const r4 = (x) => Math.round(x * 10000) / 10000;
let model = null;

async function createDetector() {
  const fileset = await FilesetResolver.forVisionTasks('/wasm');
  model ??= new Uint8Array(await (await fetch('/model')).arrayBuffer());
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
}

function seek(video, s) {
  return new Promise((resolve) => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = s;
  });
}

const clamp = (x) => (x < 0 ? 0 : x > 255 ? 255 : x);

/** I420 frame -> RGBA with the app's fixed-point formula (colourRange.ts). */
function convert(raw, w, h, k, bilinear, out) {
  const cw = (w + 1) >> 1;
  const ch = (h + 1) >> 1;
  const uOff = w * h;
  const vOff = uOff + cw * ch;
  let o = 0;
  for (let row = 0; row < h; row++) {
    const cy = row >> 1;
    let cy2 = row & 1 ? cy + 1 : cy - 1;
    if (cy2 < 0) cy2 = 0;
    else if (cy2 > ch - 1) cy2 = ch - 1;
    for (let col = 0; col < w; col++) {
      const cx = col >> 1;
      let u;
      let v;
      if (bilinear) {
        let cx2 = col & 1 ? cx + 1 : cx - 1;
        if (cx2 < 0) cx2 = 0;
        else if (cx2 > cw - 1) cx2 = cw - 1;
        const a = cy * cw + cx;
        const b = cy * cw + cx2;
        const c = cy2 * cw + cx;
        const d = cy2 * cw + cx2;
        u = (9 * raw[uOff + a] + 3 * raw[uOff + b] + 3 * raw[uOff + c] + raw[uOff + d] + 8) >> 4;
        v = (9 * raw[vOff + a] + 3 * raw[vOff + b] + 3 * raw[vOff + c] + raw[vOff + d] + 8) >> 4;
      } else {
        u = raw[uOff + cy * cw + cx];
        v = raw[vOff + cy * cw + cx];
      }
      const c0 = k.ys * (raw[row * w + col] - k.y0) + 512;
      const uu = u - 128;
      const vv = v - 128;
      out[o++] = clamp((c0 + k.rv * vv) >> 10);
      out[o++] = clamp((c0 - k.gu * uu - k.gv * vv) >> 10);
      out[o++] = clamp((c0 + k.bu * uu) >> 10);
      out[o++] = 255;
    }
  }
}

/** Sum of |a - b| per channel, and pixels where any channel differs by > 2. */
function diff(a, b, acc) {
  let far = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - b[i]);
    const dg = Math.abs(a[i + 1] - b[i + 1]);
    const db = Math.abs(a[i + 2] - b[i + 2]);
    acc.sum[0] += dr;
    acc.sum[1] += dg;
    acc.sum[2] += db;
    const m = Math.max(dr, dg, db);
    if (m > acc.max) acc.max = m;
    if (m > 2) far++;
    if (m === 0) acc.same++;
  }
  acc.far += far;
  acc.n += a.length / 4;
}

const newAcc = () => ({ sum: [0, 0, 0], max: 0, far: 0, same: 0, n: 0 });

let glCanvas = null;
let gl = null;
/** The video frame as a WebGL texture upload gives it: RGBA, top row first. */
function readGl(video, w, h) {
  if (!gl) {
    glCanvas = document.createElement('canvas');
    gl = glCanvas.getContext('webgl2');
    if (!gl) throw new Error('no webgl2');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    gl.getParameter(gl.TEXTURE_BINDING_2D),
    0
  );
  const out = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return out;
}

async function rawFrame(job, i) {
  const r = await fetch(`${job.rawUrl}/${i}`);
  if (!r.ok) throw new Error(`raw frame ${i}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

window.__parity = async (job) => {
  const t0 = performance.now();
  const lmk = await createDetector();
  const frames = [];
  let withPerson = 0;
  const { w, h, timesMs, variant } = job;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(w, h);
  const scratch = new Uint8ClampedArray(w * h * 4);
  const pix = {
    d2Nearest: newAcc(),
    d2Bilinear: newAcc(),
    glNearest: newAcc(),
    glBilinear: newAcc(),
  };
  let video = null;
  let src = null;
  try {
    if (variant === 'video' || variant === 'vcanvas') {
      const blob = await (await fetch(job.clipUrl)).blob();
      src = URL.createObjectURL(blob);
      video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      video.src = src;
      await new Promise((r) => video.addEventListener('loadeddata', r, { once: true }));
      if (video.videoWidth !== w || video.videoHeight !== h) {
        throw new Error(`video ${video.videoWidth}x${video.videoHeight} != ${w}x${h}`);
      }
    }
    for (let i = 0; i < timesMs.length; i++) {
      const tm = timesMs[i];
      // The web timestamps: round(ms) + 1 (apps/web-demo/src/measure.ts).
      const ts = Math.round(tm) + 1;
      let input;
      if (video) {
        // Just after the frame's presentation time: that frame is shown.
        await seek(video, (tm + 1) / 1000);
        input = video;
        if (variant === 'vcanvas') {
          ctx.drawImage(video, 0, 0, w, h);
          input = canvas;
          if (job.rawUrl && i % job.pixelEvery === 0) {
            const d2 = ctx.getImageData(0, 0, w, h).data;
            const tex = readGl(video, w, h);
            const raw = await rawFrame(job, i);
            convert(raw, w, h, job.coeffs, false, scratch);
            diff(d2, scratch, pix.d2Nearest);
            diff(tex, scratch, pix.glNearest);
            convert(raw, w, h, job.coeffs, true, scratch);
            diff(d2, scratch, pix.d2Bilinear);
            diff(tex, scratch, pix.glBilinear);
          }
        }
      } else {
        const raw = await rawFrame(job, i);
        convert(raw, w, h, job.coeffs, variant === 'bilinear', img.data);
        ctx.putImageData(img, 0, 0);
        input = canvas;
      }
      const r = lmk.detectForVideo(input, ts);
      const pose = r.landmarks[0];
      const ok = pose && pose.length >= LANDMARK_COUNT;
      if (ok) withPerson++;
      const lm = [];
      for (let j = 0; j < LANDMARK_COUNT; j++) {
        const p = ok ? pose[j] : null;
        lm.push(
          !p || FACE.has(j)
            ? { x: 0, y: 0, v: 0 }
            : { x: r4(p.x), y: r4(p.y), v: r4(p.visibility ?? 0) }
        );
      }
      frames.push({ t: Math.round(tm), lm });
    }
  } finally {
    lmk.close();
    if (src) URL.revokeObjectURL(src);
  }
  return { frames, withPerson, pix, wallMs: performance.now() - t0 };
};
window.__parityReady = true;
