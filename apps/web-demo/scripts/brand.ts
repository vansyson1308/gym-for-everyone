/**
 * `yarn brand` (R13 MS-13): renders the self-drawn icons (brand/icon.svg)
 * to the PNG sizes a PWA and iOS need, and the share image (og.png,
 * 1200×630) from the built page: the avatar and the interface only, no
 * person. Output in brand/ (committed; prepare-assets copies it to
 * public/). Needs `yarn build` first for og.png.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = path.join(APP, 'brand');
const PORT = 4175;

async function main() {
  const browser = await chromium.launch();
  const svg = readFileSync(path.join(BRAND, 'icon.svg'), 'utf8');
  const icons: Array<[string, number, boolean]> = [
    ['icon-192.png', 192, false],
    ['icon-512.png', 512, false],
    ['apple-touch-icon.png', 180, true],
    ['icon-maskable-512.png', 512, true],
  ];
  for (const [name, size, full] of icons) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
    });
    // "full": a square background to the edge (iOS rounds it; maskable
    // crops to a circle), the drawing inside the 80% safe zone.
    const inner = full ? Math.round(size * 0.8) : size;
    const body = svg.replace(
      '<svg ',
      `<svg width="${inner}" height="${inner}" `
    );
    await page.setContent(
      `<html><body style="margin:0;display:grid;place-items:center;height:${size}px;background:${full ? '#0B1220' : 'transparent'}">${body}</body></html>`
    );
    await page.screenshot({
      path: path.join(BRAND, name),
      omitBackground: !full,
    });
    await page.close();
  }

  const server = spawn(
    'yarn',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    { cwd: APP, stdio: 'ignore' }
  );
  try {
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(`http://localhost:${PORT}/`)).ok) break;
      } catch {
        /* not up yet */
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    await page.goto(
      `http://localhost:${PORT}/#/preview?set=pushup-hips&at=16500`
    );
    await page.getByTestId('correction').waitFor();
    // Desktop layout: the details panel on the right is part of the image.
    await page.screenshot({ path: path.join(BRAND, 'og.png') });
  } finally {
    server.kill();
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
