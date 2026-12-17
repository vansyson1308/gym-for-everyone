import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP } from './src/lib/csp';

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

export default defineConfig({
  // Relative by default (preview, artifact); the Pages workflow sets
  // GFE_BASE=/gym-for-everyone/.
  base: process.env.GFE_BASE ?? './',
  // JSX through Vite's esbuild (no React plugin: no extra dependencies).
  esbuild: { jsx: 'automatic' },
  plugins: [csp()],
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
    outDir: 'dist',
    // measure.html: CI detector measurement (R12 part D), not linked.
    rollupOptions: {
      input: {
        index: path.join(here, 'index.html'),
        measure: path.join(here, 'measure.html'),
      },
    },
    target: 'es2022',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
});
