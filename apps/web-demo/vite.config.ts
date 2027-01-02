import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP } from './src/lib/csp';
import {
  buildPrecache,
  renderServiceWorker,
  type BuiltFile,
} from './src/lib/precache';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

function csp(): Plugin {
  return {
    name: 'gfe-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`
      );
    },
  };
}

const BASE = process.env.GFE_BASE ?? './';
/**
 * R33 (ADR-0037): GFE_SHELL=android builds the page for the Android app
 * (apps/android-shell) into dist-android/: same base './', no service worker
 * (the files are in the APK; updates come through the store), no measure
 * page. Without it the build is the web page, unchanged.
 */
const SHELL = process.env.GFE_SHELL === 'android' ? 'android' : '';
/** Origin of the published page (og:image must be an absolute URL). */
const ORIGIN = process.env.GFE_ORIGIN ?? 'https://vansyson1308.github.io';
const sha256 = (b: Buffer | string) =>
  createHash('sha256').update(b).digest('hex');

/**
 * Icons, manifest and share tags in every page; og:image and og:url are
 * absolute only when the build knows where it is published (GFE_BASE).
 */
function head(): Plugin {
  return {
    name: 'gfe-head',
    // 'pre': Vite then rewrites the public paths below with the base.
    transformIndexHtml: {
      order: 'pre',
      handler: (html, ctx) => {
        const tags = [
          '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />',
          '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
          '<link rel="manifest" href="/manifest.webmanifest" />',
        ];
        if (ctx.filename.endsWith('index.html')) {
          const title = 'Gym for Everyone — PT ảo ngay trên máy bạn';
          const desc =
            'Đếm rep, chấm form, HLV nói tiếng Việt. Camera không rời máy: không tài khoản, không đám mây.';
          const abs = BASE.startsWith('/') ? `${ORIGIN}${BASE}` : null;
          tags.push(
            '<meta property="og:type" content="website" />',
            `<meta property="og:title" content="${title}" />`,
            `<meta property="og:description" content="${desc}" />`,
            '<meta property="og:locale" content="vi_VN" />',
            `<meta property="og:image" content="${abs ?? '/'}og.png" />`,
            '<meta property="og:image:width" content="1200" />',
            '<meta property="og:image:height" content="630" />',
            '<meta property="og:image:alt" content="Màn hình tập: avatar hít đất, số rep 7/14 và thẻ sửa form" />',
            '<meta name="twitter:card" content="summary_large_image" />'
          );
          if (abs) tags.push(`<meta property="og:url" content="${abs}" />`);
        }
        return html.replace(
          '  </head>',
          `    ${tags.join('\n    ')}\n  </head>`
        );
      },
    },
  };
}

/** dist/sw.js from sw/sw.js with every built file and its sha256. */
function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'gfe-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const dist = path.resolve(here, outDir);
      const files: BuiltFile[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = path.join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else {
            const buf = readFileSync(full);
            files.push({
              path: path.relative(dist, full).split(path.sep).join('/'),
              sha256: sha256(buf),
              bytes: buf.length,
            });
          }
        }
      };
      walk(dist);
      const p = buildPrecache(files, sha256);
      const template = readFileSync(path.join(here, 'sw/sw.js'), 'utf8');
      writeFileSync(path.join(dist, 'sw.js'), renderServiceWorker(template, p));
      const mb = (n: number) => (n / 1e6).toFixed(2);
      console.log(
        `sw.js ${p.version}: core ${Object.keys(p.core).length} files ${mb(p.coreBytes)} MB, camera ${Object.keys(p.camera).length} files ${mb(p.cameraBytes)} MB`
      );
    },
  };
}

export default defineConfig({
  // Relative by default (preview, artifact); the Pages workflow sets
  // GFE_BASE=/gym-for-everyone/.
  base: BASE,
  // JSX through Vite's esbuild (no React plugin: no extra dependencies).
  esbuild: { jsx: 'automatic' },
  plugins: SHELL ? [csp(), head()] : [csp(), head(), serviceWorker()],
  define: { __GFE_SHELL__: JSON.stringify(SHELL) },
  resolve: {
    alias: {
      '@gfe/avatar': path.join(root, 'packages/avatar/src/index.ts'),
      '@gfe/core': path.join(root, 'packages/core/src/index.ts'),
      '@gfe/session': path.join(root, 'packages/session/src/index.ts'),
      '@gfe/tokens': path.join(root, 'packages/tokens/src/index.ts'),
    },
  },
  server: { fs: { allow: [root] } },
  build: {
    outDir: SHELL ? 'dist-android' : 'dist',
    // measure.html: CI detector measurement (R12 part D), not linked.
    rollupOptions: {
      input: {
        index: path.join(here, 'index.html'),
        ...(SHELL ? {} : { measure: path.join(here, 'measure.html') }),
        voice: path.join(here, 'voice.html'),
      },
    },
    target: 'es2022',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
});
