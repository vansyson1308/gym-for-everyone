/**
 * R33 (docs/adr/0037-android-package.md): one page for the web and the
 * Android app. Without the build flag (web, tests) nothing changes; with it
 * the camera help points to the phone's settings, not to an address bar.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';

type ShareModule = typeof import('../lib/share/share');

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
      expect(changed.sort()).toEqual([
        'camera.deniedHow',
        'camera.failed',
        'history.deleteFailed',
        'history.full',
        'history.unavailable',
        'history.unreadable',
        'history.where',
        'home.lead',
        'video.intro',
      ]);
      for (const k of changed)
        expect(app[k as keyof typeof app]).not.toMatch(/trình duyệt|browser/i);
    }
  });
});

describe('files in the Android app (R33)', () => {
  type Call = [string, string, Record<string, unknown>];
  const w = globalThis as { Capacitor?: unknown; FileReader?: unknown };

  function share(answer: () => Promise<{ outcome: string }>) {
    const calls: Call[] = [];
    w.Capacitor = {
      nativePromise: (...c: Call) => {
        calls.push(c);
        return answer();
      },
    };
    // Node has File but no FileReader.
    w.FileReader = class {
      result: string | null = null;
      onload?: () => void;
      readAsDataURL(f: File) {
        void f.arrayBuffer().then((b) => {
          this.result = `data:${f.type};base64,${Buffer.from(b).toString('base64')}`;
          this.onload?.();
        });
      }
    };
    g.__GFE_SHELL__ = 'android';
    let mod!: ShareModule;
    jest.isolateModules(() => {
      mod = require('../lib/share/share') as ShareModule;
    });
    return { mod, calls };
  }
  const file = () =>
    new File([new Uint8Array([1, 2, 255])], 'gfe-squat-square-20270102.png', {
      type: 'image/png',
    });

  afterEach(() => {
    delete w.Capacitor;
    delete w.FileReader;
  });

  it('share and save hand the bytes to the app’s own plugin', async () => {
    const { mod, calls } = share(() => Promise.resolve({ outcome: 'shared' }));
    expect(await mod.shareOrDownload(file(), '5 squat')).toBe('shared');
    await mod.saveFile(file());
    const sent = {
      name: 'gfe-squat-square-20270102.png',
      type: 'image/png',
      base64: 'AQL/',
    };
    expect(calls).toEqual([
      ['GfeFiles', 'share', { ...sent, text: '5 squat' }],
      ['GfeFiles', 'save', { ...sent, text: '' }],
    ]);
  });

  it('a refusal by Android is reported, not thrown or hidden', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { mod } = share(() => Promise.reject(new Error('no app')));
    expect(await mod.saveFile(file())).toBe('failed');
    expect(await mod.shareOrDownload(file(), '')).toBe('failed');
    log.mockRestore();
  });

  it('“delete everything” also deletes the copies the app keeps', async () => {
    const load = (
      answer: () => Promise<{ outcome: string }>,
      android = true
    ) => {
      const { calls } = share(answer);
      if (!android) delete g.__GFE_SHELL__;
      let files!: typeof import('../lib/share/androidFiles');
      jest.isolateModules(() => {
        files = require('../lib/share/androidFiles') as typeof files;
      });
      return { files, calls };
    };
    const ok = load(() => Promise.resolve({ outcome: 'cleared' }));
    expect(await ok.files.clearAndroidFiles()).toBe(true);
    expect(ok.calls).toEqual([['GfeFiles', 'clear', {}]]);

    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const left = load(() => Promise.reject(new Error('copies left')));
    expect(await left.files.clearAndroidFiles()).toBe(false);
    log.mockRestore();

    const web = load(() => Promise.reject(new Error('not called')), false);
    expect(await web.files.clearAndroidFiles()).toBe(true);
    expect(web.calls).toEqual([]);
  });
});
