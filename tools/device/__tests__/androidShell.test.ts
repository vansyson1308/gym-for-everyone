/**
 * R33 (docs/adr/0037-android-package.md): the Android app package. The
 * Capacitor config, manifest and Gradle file say what the ADR says: the
 * bundled page only (no remote URL), its own app id, camera as the one
 * sensitive permission, no backup, no signing secret in the repository; and
 * the check of the built page (wwwLib) catches a page that cannot ship.
 */
import { afterAll, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { runInNewContext } from 'node:vm';
import {
  NO_SIMD,
  wwwProblems,
} from '../../../apps/android-shell/scripts/wwwLib';
import { MODEL_SHA256 } from '../../../apps/web-demo/src/lib/model';

const ROOT = path.resolve(__dirname, '../../..');
const SHELL = path.join(ROOT, 'apps/android-shell');
const read = (p: string) => readFileSync(path.join(SHELL, p), 'utf8');
const config = JSON.parse(read('capacitor.config.json')) as {
  appId: string;
  appName: string;
  webDir: string;
  server: Record<string, unknown>;
  android: Record<string, unknown>;
};
const manifest = read('android/app/src/main/AndroidManifest.xml');
const gradle = read('android/app/build.gradle');
const pkg = JSON.parse(read('package.json')) as {
  version: string;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe('Android app package (R33, ADR-0037)', () => {
  it('has its own app id, not the React Native app’s', () => {
    expect(config.appId).toBe('com.gymforeveryone.web');
    expect(config.appName).toBe('Gym for Everyone');
    const rn = readFileSync(
      path.join(ROOT, 'example/android/app/build.gradle'),
      'utf8'
    );
    expect(rn).toContain('applicationId "com.gymforeveryone.app"');
    expect(gradle).toContain(`applicationId "${config.appId}"`);
    expect(gradle).toContain(`namespace = "${config.appId}"`);
  });

  it('loads only the page in the APK, over https://localhost', () => {
    expect(config.webDir).toBe('www');
    expect(config.server.androidScheme).toBe('https');
    for (const remote of ['url', 'cleartext', 'allowNavigation'])
      expect(config.server).not.toHaveProperty(remote);
    expect(config.android.allowMixedContent).toBe(false);
    expect(config.android.resolveServiceWorkerRequests).toBe(false);
    // Release builds never open the WebView to DevTools (Capacitor's default
    // is "debug builds only"; nothing here turns it on).
    expect(config.android).not.toHaveProperty('webContentsDebuggingEnabled');
    expect(config.android.minWebViewVersion).toBeGreaterThanOrEqual(100);
  });

  it('the error page tells an old WebView from a page that did not load', () => {
    const html = read(`static/${String(config.server.errorPath)}`);
    const min = Number(/MIN_WEBVIEW = (\d+)/.exec(html)?.[1]);
    expect(min).toBe(config.android.minWebViewVersion);
    const script = /<script>([\s\S]*)<\/script>/.exec(html)![1]!;
    const shown = (chrome: number) => {
      // As in the HTML: the load error shows, the WebView text is hidden.
      const el: Record<string, { hidden: boolean }> = {
        'load-error': { hidden: false },
        'old-webview': { hidden: true },
        'home': { hidden: true },
      };
      for (const id of Object.keys(el)) expect(html).toContain(`id="${id}"`);
      runInNewContext(script, {
        navigator: {
          userAgent: `Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 Version/4.0 Chrome/${chrome}.0.0.0 Mobile Safari/537.36`,
        },
        document: { getElementById: (id: string) => el[id] },
      });
      return Object.keys(el).filter((id) => !el[id]!.hidden);
    };
    expect(html).toMatch(/<section id="old-webview"[^>]* hidden>/);
    expect(shown(99)).toEqual(['old-webview']);
    expect(shown(100)).toEqual(['load-error']);
    expect(shown(113)).toEqual(['load-error']);
  });

  it('files leave only through Android’s share sheet and save screen', () => {
    const java = read(
      'android/app/src/main/java/com/gymforeveryone/web/FilesPlugin.java'
    );
    const paths = read('android/app/src/main/res/xml/file_paths.xml');
    expect(paths.match(/<[\w-]+-path [^>]*>/g)).toEqual([
      '<cache-path name="shared" path="shared/" />',
    ]);
    expect(java).toContain('String DIR = "shared"');
    // Without "t" a shorter export saved over a longer one keeps its tail.
    expect(java).toContain('openOutputStream(to, "wt")');
    expect(java).toContain('Intent.ACTION_SEND');
    expect(java).toContain('Intent.ACTION_CREATE_DOCUMENT');
    // Megabytes left in the call would crash the app in the background.
    expect(java).toContain('call.getData().remove("base64")');
    expect(
      read('android/app/src/main/java/com/gymforeveryone/web/MainActivity.java')
    ).toContain('registerPlugin(FilesPlugin.class);');
  });

  it('Gradle is the official 9.8.2, checked by its sha256', () => {
    // https://services.gradle.org/versions/all, "checksum" of 9.8.2
    const p = read('android/gradle/wrapper/gradle-wrapper.properties');
    expect(p).toContain('gradle-9.8.2-bin.zip');
    expect(p).toContain(
      'distributionSha256Sum=21bd5da2de49b642904077f38c0efdc7778e92b3ed0889392dca61b97e389607'
    );
  });

  it('asks for the camera and nothing else that reads the person; no backup', () => {
    const perms = [
      ...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(perms.sort()).toEqual([
      'android.permission.CAMERA',
      'android.permission.INTERNET',
    ]);
    expect(manifest).toMatch(
      /android:name="android\.hardware\.camera" android:required="false"/
    );
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain(
      'android:dataExtractionRules="@xml/data_extraction_rules"'
    );
  });

  it('sends nothing home: no WebView metrics, no Capacitor CLI telemetry', () => {
    expect(manifest).toMatch(
      /android:name="android\.webkit\.WebView\.MetricsOptOut"\s+android:value="true"/
    );
    expect(pkg.scripts.sync).toMatch(/^CAP_TELEMETRY_DISABLED=1 cap sync/);
    expect(read('android/app/src/main/res/xml/file_paths.xml')).not.toContain(
      '<external-path'
    );
  });

  it('versions from package.json; signs only with a key from the environment', () => {
    expect(gradle).toContain('versionName shellPackage.version');
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(gradle).toContain("System.getenv('GFE_UPLOAD_KEYSTORE')");
    for (const secret of ['storePassword', 'keyPassword'])
      expect(gradle).toMatch(
        new RegExp(`${secret} = System\\.getenv\\('GFE_UPLOAD_`)
      );
    const tracked = execFileSync('git', ['ls-files', 'apps/android-shell'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(tracked).not.toMatch(/\.(jks|keystore|p12|pem)$/m);
    expect(tracked).not.toMatch(/google-services\.json/);
  });

  it('one Capacitor version, and the licences list names it', () => {
    const versions = new Set([
      pkg.dependencies['@capacitor/core'],
      pkg.dependencies['@capacitor/android'],
      pkg.devDependencies['@capacitor/cli'],
    ]);
    expect(versions.size).toBe(1);
    const [v] = [...versions];
    expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(read('static/licenses-android.txt')).toContain(
      `Capacitor Android ${v}`
    );
    expect(read('static/licenses-android.txt')).toContain(
      'Copyright (c) 2017-present Drifty Co.'
    );
  });
});

describe('the page the app ships (wwwLib)', () => {
  const dirs: string[] = [];
  afterAll(() =>
    dirs.forEach((d) => rmSync(d, { recursive: true, force: true }))
  );

  /** A built page with a stand-in model whose sha256 is checked. */
  function page(html: string, model = true) {
    const d = mkdtempSync(path.join(tmpdir(), 'gfe-www-'));
    dirs.push(d);
    writeFileSync(path.join(d, 'index.html'), html);
    for (const f of [
      'voice.html',
      'privacy.html',
      'terms.html',
      'licenses.txt',
    ])
      writeFileSync(path.join(d, f), 'x');
    mkdirSync(path.join(d, 'wasm'));
    for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'])
      writeFileSync(path.join(d, 'wasm', f), 'x');
    mkdirSync(path.join(d, 'models'));
    if (model) {
      const cached = path.join(ROOT, '.cache/models/pose_landmarker_full.task');
      try {
        copyFileSync(cached, path.join(d, 'models/pose_landmarker_full.task'));
      } catch {
        writeFileSync(
          path.join(d, 'models/pose_landmarker_full.task'),
          'not the model'
        );
      }
    }
    return d;
  }
  const GOOD =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'" /><script type="module" src="./assets/index.js"></script>';

  it('flags a worker, an absolute path, another origin and a missing model', () => {
    const d = page(
      GOOD.replace('./assets', '/assets') +
        '<link rel="stylesheet" href="https://cdn.example.com/x.css">',
      false
    );
    writeFileSync(path.join(d, 'sw.js'), '');
    const p = wwwProblems(d);
    expect(p).toContain('sw.js present: build with GFE_SHELL=android');
    expect(p.some((x) => x.includes('absolute path'))).toBe(true);
    expect(p.some((x) => x.includes('another origin'))).toBe(true);
    expect(p).toContain('models/pose_landmarker_full.task missing');
  });

  it('checks the model by its sha256', () => {
    const p = wwwProblems(page(GOOD));
    const cachedOk = (() => {
      try {
        return (
          execFileSync('sha256sum', [
            path.join(ROOT, '.cache/models/pose_landmarker_full.task'),
          ])
            .toString()
            .split(' ')[0] === MODEL_SHA256
        );
      } catch {
        return false;
      }
    })();
    if (cachedOk) expect(p).toEqual([]);
    else
      expect(p).toEqual([
        'models/pose_landmarker_full.task sha256 differs from src/lib/model.ts',
      ]);
  });

  it('leaves out only the wasm that WebView 100+ never loads', () => {
    expect(NO_SIMD).toEqual([
      'vision_wasm_nosimd_internal.js',
      'vision_wasm_nosimd_internal.wasm',
    ]);
    const d = page(GOOD);
    rmSync(path.join(d, 'wasm/vision_wasm_internal.wasm'));
    expect(wwwProblems(d)).toContain('wasm/vision_wasm_internal.wasm missing');
  });
});

describe('Android app workflow (R33)', () => {
  const wf = readFileSync(
    path.join(ROOT, '.github/workflows/android-shell.yml'),
    'utf8'
  );

  it('runs on every pull request and skips nothing', () => {
    expect(wf).toMatch(/pull_request:\n {4}branches:\n {6}- main/);
    expect(wf).not.toContain('continue-on-error');
    expect(wf).toContain('bash tools/device/shell-smoke.sh');
    expect(wf).toContain('shell-check.ts permissions');
    expect(wf).toContain('shell-check.ts deps');
    expect(wf).toContain('check-no-telemetry.sh');
  });

  it('the upload key signs only when its secrets exist, never on a PR', () => {
    const steps = wf.split(/\n(?= {6}- name: )/);
    const guarded = steps.filter((s) =>
      s.includes('secrets.GFE_UPLOAD_KEYSTORE_PASSWORD')
    );
    expect(guarded).toHaveLength(1);
    expect(guarded[0]).toContain(
      "if: env.HAS_UPLOAD_KEY == 'true' && github.event_name != 'pull_request'"
    );
    expect(wf).toContain(
      "HAS_UPLOAD_KEY: ${{ secrets.GFE_UPLOAD_KEYSTORE_BASE64 != '' }}"
    );
    // The unsigned AAB is checked unsigned.
    expect(wf).toContain('jarsigner -verify "$RELEASE_AAB"');
  });

  it('tests with the cameras its emulator snapshot was made with', () => {
    const options = /^ {10}options: (.*)$/m.exec(wf)?.[1] ?? 'none';
    const test = /^ {10}emulator-options: (.*)$/m.exec(wf)?.[1] ?? '';
    for (const word of options.split(' '))
      expect(test.split(' ')).toContain(word);
    expect(test).toContain('-no-snapshot-save');
    expect(wf).toContain('uses: ./.github/actions/avd');
  });
});
