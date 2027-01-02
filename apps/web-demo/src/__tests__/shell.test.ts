/**
 * R33 (docs/adr/0037-android-package.md): one page for the web and the
 * Android app. Without the build flag (web, tests) nothing changes; with it
 * the camera help points to the phone's settings, not to an address bar.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';

type I18nModule = typeof import('../lib/i18n');
type ShellModule = typeof import('../lib/shell');

const g = globalThis as { __GFE_SHELL__?: string };

function load(flag: string | undefined): {
  i18n: I18nModule;
  shell: ShellModule;
} {
  if (flag === undefined) delete g.__GFE_SHELL__;
  else g.__GFE_SHELL__ = flag;
  let out!: { i18n: I18nModule; shell: ShellModule };
  jest.isolateModules(() => {
    out = {
      i18n: require('../lib/i18n') as I18nModule,
      shell: require('../lib/shell') as ShellModule,
    };
  });
  return out;
}

afterEach(() => {
  delete g.__GFE_SHELL__;
});

describe('Android app build flag (R33)', () => {
  it('web page: flag absent or empty, strings unchanged', () => {
    for (const flag of [undefined, '']) {
      const { i18n, shell } = load(flag);
      expect(shell.IN_ANDROID_APP).toBe(false);
      expect(i18n.STRINGS.vi['camera.deniedHow']).toContain('thanh địa chỉ');
      expect(i18n.STRINGS.en['camera.failed']).toContain('Reload the page');
    }
  });

  it('Android app: the camera help names the phone settings', () => {
    const { i18n, shell } = load('android');
    expect(shell.IN_ANDROID_APP).toBe(true);
    expect(i18n.STRINGS.vi['camera.deniedHow']).toContain('Cài đặt');
    expect(i18n.STRINGS.vi['camera.deniedHow']).not.toContain('thanh địa chỉ');
    expect(i18n.STRINGS.en['camera.deniedHow']).toContain('Settings');
    // Only these keys differ, in both languages.
    for (const locale of ['vi', 'en'] as const) {
      const base = load(undefined).i18n.STRINGS[locale];
      const app = i18n.STRINGS[locale];
      const changed = Object.keys(app).filter(
        (k) => app[k as keyof typeof app] !== base[k as keyof typeof base]
      );
      expect(changed.sort()).toEqual(['camera.deniedHow', 'camera.failed']);
    }
  });
});
