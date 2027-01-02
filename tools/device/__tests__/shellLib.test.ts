/**
 * R33 (docs/adr/0037-android-package.md): the helpers of the Android app's
 * emulator smoke test and build checks, on samples of what adb, aapt2 and
 * Gradle print.
 */
import { describe, expect, it } from '@jest/globals';
import {
  allowButton,
  apkPermissions,
  ALLOWED_PERMISSIONS,
  centre,
  crashLines,
  denyButton,
  devtoolsSocket,
  globalConfiguration,
  gradleModules,
  parseUiDump,
  permissionDialogShowing,
  permissionGranted,
  relaunches,
  saveButton,
  unlicensedModules,
  webViewVersion,
} from '../shellLib';

const DIALOG = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.google.android.permissioncontroller" bounds="[0,0][1080,2400]">
<node index="1" text="Allow &lt;b&gt;Gym for Everyone&lt;/b&gt; to take pictures and record video?" resource-id="com.android.permissioncontroller:id/permission_message" class="android.widget.TextView" package="com.google.android.permissioncontroller" bounds="[100,1200][980,1300]" />
<node index="2" text="While using the app" resource-id="com.android.permissioncontroller:id/permission_allow_foreground_only_button" class="android.widget.Button" package="com.google.android.permissioncontroller" bounds="[90,1500][990,1640]" />
<node index="3" text="Only this time" resource-id="com.android.permissioncontroller:id/permission_allow_one_time_button" class="android.widget.Button" package="com.google.android.permissioncontroller" bounds="[90,1640][990,1780]" />
<node index="4" text="Don&apos;t allow" resource-id="com.android.permissioncontroller:id/permission_deny_button" class="android.widget.Button" package="com.google.android.permissioncontroller" bounds="[90,1780][990,1920]" />
</node></hierarchy>`;

const APP = `<hierarchy rotation="0"><node index="0" text="Thử ngay 5 squat" resource-id="" class="android.view.View" package="com.gymforeveryone.web" bounds="[40,600][1040,760]" /></hierarchy>`;

describe('Android app smoke helpers (R33)', () => {
  it('reads uiautomator nodes and finds "While using the app"', () => {
    const nodes = parseUiDump(DIALOG);
    expect(nodes).toHaveLength(5);
    expect(nodes[1]!.text).toBe(
      'Allow <b>Gym for Everyone</b> to take pictures and record video?'
    );
    expect(nodes[4]!.text).toBe("Don't allow");
    const b = allowButton(nodes);
    expect(b?.text).toBe('While using the app');
    expect(centre(b!.bounds)).toEqual({ x: 540, y: 1570 });
    expect(permissionDialogShowing(nodes)).toBe(true);
  });

  it('no dialog on the app screen; never taps "Only this time" or "Don\'t allow"', () => {
    const app = parseUiDump(APP);
    expect(allowButton(app)).toBeNull();
    expect(permissionDialogShowing(app)).toBe(false);
    const other = parseUiDump(
      DIALOG.replace(
        / resource-id="[^"]*foreground_only_button"/,
        ' resource-id=""'
      ).replace('While using the app', 'Something else')
    );
    expect(allowButton(other)).toBeNull();
  });

  it('finds "Don\'t allow", and the Save button of the save screen only', () => {
    expect(denyButton(parseUiDump(DIALOG))?.text).toBe("Don't allow");
    expect(denyButton(parseUiDump(APP))).toBeNull();
    const save = (pkg: string, enabled = true) =>
      parseUiDump(
        `<node index="0" text="SAVE" resource-id="android:id/button1" class="android.widget.Button" package="${pkg}" enabled="${enabled}" bounds="[800,2200][1040,2320]" />`
      );
    expect(saveButton(save('com.google.android.documentsui'))?.text).toBe(
      'SAVE'
    );
    expect(saveButton(save('com.gymforeveryone.web'))).toBeNull();
    expect(
      saveButton(save('com.google.android.documentsui', false))
    ).toBeNull();
  });

  it("finds the app's own DevTools socket only", () => {
    const unix = [
      'Num       RefCount Protocol Flags    Type St Inode Path',
      '0000000000000000: 00000002 00000000 00010000 0001 01 12345 @webview_devtools_remote_999',
      '0000000000000000: 00000002 00000000 00010000 0001 01 12346 @webview_devtools_remote_4321',
      '0000000000000000: 00000002 00000000 00010000 0001 01 12347 @chrome_devtools_remote',
    ].join('\n');
    expect(devtoolsSocket(unix, 4321)).toBe('webview_devtools_remote_4321');
    expect(devtoolsSocket(unix, 43)).toBeNull();
  });

  it('reads a runtime permission from dumpsys package', () => {
    const d = `    runtime permissions:
      android.permission.CAMERA: granted=false, flags=[ USER_SENSITIVE_WHEN_GRANTED ]`;
    expect(permissionGranted(d, 'android.permission.CAMERA')).toBe(false);
    expect(
      permissionGranted(d.replace('false', 'true'), 'android.permission.CAMERA')
    ).toBe(true);
    expect(permissionGranted('', 'android.permission.CAMERA')).toBe(false);
  });

  it('reads the WebView version', () => {
    expect(
      webViewVersion(
        'Current WebView package (name, version): (com.google.android.webview, 113.0.5672.136)'
      )
    ).toEqual({
      pkg: 'com.google.android.webview',
      version: '113.0.5672.136',
      major: 113,
    });
    expect(webViewVersion('nothing')).toBeNull();
  });

  it("counts only the app's crashes and ANRs", () => {
    const log = [
      '01-02 10:00:00.000  111  111 E AndroidRuntime: FATAL EXCEPTION: main',
      '01-02 10:00:00.000  111  111 E AndroidRuntime: Process: com.android.launcher3, PID: 111',
      '01-02 10:00:01.000  222  222 E AndroidRuntime: FATAL EXCEPTION: main',
      '01-02 10:00:01.000  222  222 E AndroidRuntime: Process: com.gymforeveryone.web, PID: 222',
      '01-02 10:00:02.000  333  333 E ActivityManager: ANR in com.gymforeveryone.web (com.gymforeveryone.web/.MainActivity)',
    ].join('\n');
    expect(crashLines(log)).toHaveLength(2);
    expect(crashLines(log.split('\n').slice(0, 2).join('\n'))).toEqual([]);
  });

  it('sees the system configuration change, and the app rebuilt by it', () => {
    const dump = (seq: string) =>
      `WINDOW MANAGER WINDOWS (dumpsys window windows)\n  mGlobalConfiguration={1.0 310mcc260mnc [en_US] ldltr sw320dp w320dp h616dp 160dpi${seq}}\n  mHasPermanentDpad=false`;
    expect(globalConfiguration(dump(' as.3 s.12'))).toContain(' as.3 s.12');
    expect(globalConfiguration(dump(' as.3 s.12'))).not.toBe(
      globalConfiguration(dump(' as.4 s.13'))
    );
    expect(globalConfiguration('')).toBeNull();
    const events = [
      '01-02 08:14:54.020   517   531 I wm_relaunch_resume_activity: [0,121,7,com.gymforeveryone.web/.MainActivity,80000000]',
      '01-02 08:14:55.500   517   531 I wm_relaunch_activity: [0,122,1,com.google.android.apps.nexuslauncher/.NexusLauncherActivity,80000000]',
      '01-02 08:14:55.900   517   531 I wm_resume_activity: [0,121,7,com.gymforeveryone.web/.MainActivity]',
    ].join('\n');
    expect(relaunches(events)).toEqual([events.split('\n')[0]]);
  });
});

describe('Android app build checks (R33)', () => {
  it('reads aapt2 permissions; the allowed list is camera and the local page only', () => {
    const out = `package: com.gymforeveryone.web
permission: com.gymforeveryone.web.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION
uses-permission: name='android.permission.CAMERA'
uses-permission: name='android.permission.INTERNET'
uses-permission: name='com.gymforeveryone.web.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
uses-permission-sdk-23: name='android.permission.RECORD_AUDIO'`;
    const got = apkPermissions(out);
    expect(got).toEqual([
      'android.permission.CAMERA',
      'android.permission.INTERNET',
      'android.permission.RECORD_AUDIO',
      'com.gymforeveryone.web.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
    ]);
    expect(got.filter((p) => !ALLOWED_PERMISSIONS.includes(p))).toEqual([
      'android.permission.RECORD_AUDIO',
    ]);
  });

  it('reads the Gradle tree and flags a module with no licence entry', () => {
    const tree = `releaseRuntimeClasspath - Runtime classpath of '/release'.
+--- androidx.appcompat:appcompat:1.8.0
|    +--- androidx.annotation:annotation:1.3.0 -> 1.9.1
|    |    \\--- org.jetbrains.kotlin:kotlin-stdlib:1.9.24 -> 2.1.0
|    |         \\--- org.jetbrains:annotations:13.0 -> 23.0.0
|    \\--- androidx.core:core:1.13.0 -> 1.19.1 (*)
+--- project :capacitor-android
|    +--- org.jspecify:jspecify:1.0.0
|    \\--- com.google.guava:listenablefuture:1.0
\\--- com.example:tracker:2.0 (c)`;
    expect(gradleModules(tree)).toEqual([
      'androidx.annotation:annotation',
      'androidx.appcompat:appcompat',
      'androidx.core:core',
      'com.example:tracker',
      'com.google.guava:listenablefuture',
      'org.jetbrains.kotlin:kotlin-stdlib',
      'org.jetbrains:annotations',
      'org.jspecify:jspecify',
    ]);
    expect(unlicensedModules(tree)).toEqual(['com.example:tracker']);
  });
});
