import { defineConfig, devices } from '@playwright/test';

/**
 * Web demo tests (R12, R13). They run against the production build
 * (`vite preview`), where the page's CSP is in force.
 *
 * - `chromium`: every test, with Chromium's fake camera (privacy, camera
 *   precheck, screenshots).
 * - WebKit and Firefox at a phone and a desktop size (R13 MS-11 f): the
 *   tests that need no camera (`tests/cross.spec.ts` and, since R21,
 *   `tests/journey.spec.ts`; `tests/edges.spec.ts` on the WebKit phone).
 *   WebKit is the engine of Safari, not iPhone Safari itself: an
 *   approximation.
 *   `GFE_BROWSERS=chromium` runs Chromium only (machines with no other
 *   browser installed).
 */
const PORT = 4173;
const only = process.env.GFE_BROWSERS?.split(',');
const cross = ['tests/cross.spec.ts', 'tests/journey.spec.ts'];
const projects = [
  {
    name: 'chromium',
    use: {
      browserName: 'chromium' as const,
      launchOptions: {
        args: [
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
          '--enable-unsafe-swiftshader',
        ],
      },
    },
  },
  {
    name: 'webkit-phone',
    // Focus, `inert` and storage events differ most on Safari's engine.
    testMatch: [...cross, 'tests/edges.spec.ts'],
    use: { ...devices['iPhone 13'] },
  },
  {
    name: 'webkit-desktop',
    testMatch: cross,
    use: {
      browserName: 'webkit' as const,
      viewport: { width: 1440, height: 900 },
    },
  },
  {
    name: 'firefox-phone',
    testMatch: cross,
    use: {
      browserName: 'firefox' as const,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    },
  },
  {
    name: 'firefox-desktop',
    testMatch: cross,
    use: {
      browserName: 'firefox' as const,
      viewport: { width: 1440, height: 900 },
    },
  },
].filter((p) => !only || only.some((b) => p.name.startsWith(b)));

export default defineConfig({
  testDir: 'tests',
  timeout: 180_000,
  workers: 1,
  reporter: [
    ['list'],
    ['json', { outputFile: '../../.cache/web-demo/e2e.json' }],
  ],
  outputDir: '../../.cache/web-demo/test-results',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  projects,
  webServer: {
    command: `yarn vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
