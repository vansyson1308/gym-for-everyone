/**
 * Which package this build is (R33, docs/adr/0037-android-package.md): the
 * web page (GitHub Pages, preview, tests) or the Android app, where the
 * same built page runs offline inside a Capacitor WebView
 * (apps/android-shell). Vite replaces `__GFE_SHELL__` at build time
 * (vite.config.ts, GFE_SHELL=android); in Node tests it is not defined and
 * the build counts as the web page.
 */
declare const __GFE_SHELL__: string | undefined;

export const SHELL: '' | 'android' =
  typeof __GFE_SHELL__ !== 'undefined' && __GFE_SHELL__ === 'android'
    ? 'android'
    : '';

/** Running inside the Android app, not in a browser. */
export const IN_ANDROID_APP = SHELL === 'android';
