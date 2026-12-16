import { defineConfig } from '@playwright/test';

/**
 * Web demo tests (R12): privacy (MS-3) and screenshots. They run against the
 * production build (`vite preview`), where the page's CSP is in force.
 */
const PORT = 4173;
export default defineConfig({
  testDir: 'tests',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  outputDir: '../../.cache/web-demo/test-results',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: {
    command: `yarn vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
