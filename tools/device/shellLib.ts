/**
 * Pure helpers of the Android app's emulator smoke test (R33,
 * docs/adr/0037-android-package.md, tools/device/shell-smoke.ts) and of its
 * build checks: reading `uiautomator dump`, `/proc/net/unix`, `dumpsys`,
 * the APK's permissions and Gradle's dependency tree. No adb here, so they
 * are tested on Node.
 */

export const SHELL_PACKAGE = 'com.gymforeveryone.web';

export type Bounds = { x1: number; y1: number; x2: number; y2: number };

export type UiNode = {
  text: string;
  resourceId: string;
  className: string;
  packageName: string;
  enabled: boolean;
  bounds: Bounds;
};

const attr = (tag: string, name: string): string => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]!) : '';
};

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

/** Every <node> of a `uiautomator dump` with its text, id and bounds. */
export function parseUiDump(xml: string): UiNode[] {
  const out: UiNode[] = [];
  for (const m of xml.matchAll(/<node\b[^>]*>/g)) {
    const tag = m[0];
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(attr(tag, 'bounds'));
    if (!b) continue;
    out.push({
      text: attr(tag, 'text'),
      resourceId: attr(tag, 'resource-id'),
      className: attr(tag, 'class'),
      packageName: attr(tag, 'package'),
      enabled: attr(tag, 'enabled') !== 'false',
      bounds: { x1: +b[1]!, y1: +b[2]!, x2: +b[3]!, y2: +b[4]! },
    });
  }
  return out;
}

export const centre = (b: Bounds) => ({
  x: Math.round((b.x1 + b.x2) / 2),
  y: Math.round((b.y1 + b.y2) / 2),
});

/**
 * The "allow while using the app" button of Android's runtime permission
 * dialog (Android 11+: permissioncontroller; the id is stable, the text is
 * the fallback for other images). Null when no such dialog is showing.
 */
export function allowButton(nodes: UiNode[]): UiNode | null {
  const inDialog = nodes.filter((n) =>
    /permissioncontroller|packageinstaller/.test(n.packageName)
  );
  return (
    inDialog.find((n) =>
      n.resourceId.endsWith(':id/permission_allow_foreground_only_button')
    ) ??
    inDialog.find((n) =>
      /^(While using the app|Allow|Khi dùng ứng dụng|Cho phép)$/i.test(n.text)
    ) ??
    null
  );
}

/** "Don't allow" of the same dialog; null when no such dialog is showing. */
export function denyButton(nodes: UiNode[]): UiNode | null {
  const inDialog = nodes.filter((n) =>
    /permissioncontroller|packageinstaller/.test(n.packageName)
  );
  return (
    inDialog.find((n) => n.resourceId.endsWith(':id/permission_deny_button')) ??
    inDialog.find((n) => /^(Don['’]t allow|Không cho phép)$/i.test(n.text)) ??
    null
  );
}

/**
 * "Save" of Android's "save to" screen (DocumentsUI), by its stable id, once
 * its folder has loaded (until then it is disabled).
 */
export const saveButton = (nodes: UiNode[]): UiNode | null =>
  nodes.find(
    (n) =>
      n.enabled &&
      /documentsui/.test(n.packageName) &&
      n.resourceId === 'android:id/button1'
  ) ?? null;

/** Any runtime permission dialog on the screen. */
export const permissionDialogShowing = (nodes: UiNode[]) =>
  nodes.some((n) => /permissioncontroller/.test(n.packageName));

/**
 * The WebView's DevTools socket of one process, from `cat /proc/net/unix`
 * (debuggable builds only): `webview_devtools_remote_<pid>`.
 */
export function devtoolsSocket(
  procNetUnix: string,
  pid: number
): string | null {
  const want = `webview_devtools_remote_${pid}`;
  for (const line of procNetUnix.split('\n')) {
    const m = /@(webview_devtools_remote_\d+)\s*$/.exec(line.trim());
    if (m && m[1] === want) return m[1];
  }
  return null;
}

/** `dumpsys package <pkg>`: is a runtime permission granted? */
export function permissionGranted(
  dumpsys: string,
  permission: string
): boolean {
  const esc = permission.replace(/\./g, '\\.');
  const all = [
    ...dumpsys.matchAll(new RegExp(`${esc}: granted=(true|false)`, 'g')),
  ];
  return all.length > 0 && all.every((m) => m[1] === 'true');
}

/** `dumpsys webviewupdate`: the WebView package and its major version. */
export function webViewVersion(
  dumpsys: string
): { pkg: string; version: string; major: number } | null {
  const m =
    /Current WebView package \(name, version\): \(([^,]+), ([^)]+)\)/.exec(
      dumpsys
    );
  if (!m) return null;
  const major = Number(/^(\d+)/.exec(m[2]!.trim())?.[1] ?? NaN);
  return { pkg: m[1]!.trim(), version: m[2]!.trim(), major };
}

/**
 * `dumpsys window`: the system configuration, with its counters (` as.<n>`,
 * ` s.<n>`), so two equal texts mean nothing changed in between.
 */
export function globalConfiguration(dumpsys: string): string | null {
  return /^\s*mGlobalConfiguration=(.+)$/m.exec(dumpsys)?.[1]?.trim() ?? null;
}

/**
 * `logcat -b events`: the times Android rebuilt the app's activity (a new
 * WebView, a new page), each with the mask of what changed.
 */
export function relaunches(events: string, pkg = SHELL_PACKAGE): string[] {
  return events
    .split('\n')
    .filter(
      (l) => /wm_relaunch(_resume)?_activity/.test(l) && l.includes(`${pkg}/`)
    )
    .map((l) => l.trim());
}

/** Lines of a logcat that mean the app crashed or stopped responding. */
export function crashLines(logcat: string, pkg = SHELL_PACKAGE): string[] {
  const lines = logcat.split('\n');
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (/FATAL EXCEPTION/.test(l)) {
      const next = lines.slice(i, i + 3).join('\n');
      if (next.includes(pkg)) out.push(l.trim());
    }
    if (new RegExp(`ANR in ${pkg.replace(/\./g, '\\.')}`).test(l))
      out.push(l.trim());
  });
  return out;
}

/**
 * Permissions the APK may ask for (CLAUDE.md rule 5: camera, nothing that
 * reads the person; INTERNET only for the WebView's own https://localhost).
 * AndroidX adds its signature-only permission for unexported receivers.
 */
export const ALLOWED_PERMISSIONS = [
  'android.permission.CAMERA',
  'android.permission.INTERNET',
  `${SHELL_PACKAGE}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
];

/** `aapt2 dump permissions <apk>`: the names it lists. */
export function apkPermissions(aaptOut: string): string[] {
  const out = new Set<string>();
  for (const m of aaptOut.matchAll(
    /(?:uses-permission|permission)(?:-sdk-23)?: (?:name=')?([\w.]+)'?/g
  ))
    out.add(m[1]!);
  return [...out].sort();
}

/**
 * Maven groups (or group:artifact) whose licence is on the app's licences
 * list (apps/android-shell/static/licenses-android.txt). Anything else in
 * the release runtime classpath fails the build until it is added there.
 */
export const LICENSED_DEPENDENCIES: Array<{ match: RegExp; licence: string }> =
  [
    { match: /^androidx\./, licence: 'Apache-2.0 (AndroidX)' },
    { match: /^org\.jetbrains\.kotlinx?:/, licence: 'Apache-2.0 (Kotlin)' },
    {
      match: /^org\.jetbrains:annotations$/,
      licence: 'Apache-2.0 (JetBrains)',
    },
    { match: /^org\.jspecify:jspecify$/, licence: 'Apache-2.0 (JSpecify)' },
    {
      match: /^com\.google\.guava:listenablefuture$/,
      licence: 'Apache-2.0 (Guava)',
    },
  ];

/** group:artifact of every external module in `gradle dependencies` output. */
export function gradleModules(tree: string): string[] {
  const out = new Set<string>();
  for (const m of tree.matchAll(
    /^[|\\+\- ]*[+\\]--- ([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)(?::[^\s]+)?/gm
  ))
    out.add(`${m[1]}:${m[2]}`);
  return [...out].sort();
}

/** Modules of the tree that no licence entry covers. */
export function unlicensedModules(tree: string): string[] {
  return gradleModules(tree).filter(
    (mod) => !LICENSED_DEPENDENCIES.some((d) => d.match.test(mod))
  );
}
