# ADR-0037: The Android package for Google Play is the web app in a Capacitor shell

- Status: **proposed, built in R33**, awaiting PM.
- Related: ADR-0016 (PWA offline), ADR-0007 (slim APK of the React Native app), ADR-0005 / ADR-0036 (device lab, shared AVD),
  R30 (health check, legal pages), R31 (licences page).
- Code: `apps/android-shell/`, `apps/web-demo/src/lib/shell.ts`, `apps/web-demo/vite.config.ts` (`GFE_SHELL`),
  `.github/workflows/android-shell.yml`, `tools/device/shell-{smoke.ts,smoke.sh,check.ts}`, `tools/device/shellLib.ts`.

## Context

The owner decided Android first (04/12/2026) and will open the Play Console account and make the upload key himself.
What works today is the web PWA in `apps/web-demo`: hash routes, MediaPipe Tasks Vision pose in the browser (model and wasm
same-origin under `models/` and `wasm/`, model sha256 checked at runtime), vi/en, health check before the first camera
workout, terms, privacy and licences pages, offline after the first load through its service worker, and a CSP that allows
only its own origin (`src/lib/csp.ts`). The React Native app in `example/` is a demo shell: Home's "Bắt đầu tập" is disabled
("sắp có"); it has the native camera and pose stack but none of the workout player, health check, legal or licences screens.

So the question is how to put the web app on Google Play without any secret in this round.

## Options

### (a) Trusted Web Activity (Bubblewrap / Android Browser Helper)

- Chrome (or another TWA browser) shows the live site full screen. Verification needs Digital Asset Links at the **origin
  root**: `https://vansyson1308.github.io/.well-known/assetlinks.json`. The project site lives under `/gym-for-everyone/`, so
  this needs a separate user-site repository (`vansyson1308/vansyson1308.github.io`) or a custom domain: owner steps, and the
  file must carry the SHA-256 of **Play's app signing key**, known only after the first upload.
- Online-first: the first start needs the network (about 35 MB of model and wasm); offline only after the service worker
  has cached it. Camera permission is Chrome's site permission for the origin plus Chrome's own Android CAMERA permission.
- Depends on the browser installed on the phone; if verification fails the user sees a browser URL bar.
- Smallest APK, updates without a store release, but a blocker for this round (owner steps before anything can be verified).

### (b) Capacitor Android, the built web app bundled offline  ← chosen

- Capacitor 9.2.1 (npm `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, all MIT, released 22/12/2026).
  Its template: AGP 9.4.1, Gradle 9.8.2, Java 21, `minSdk 26`, `compileSdk`/`targetSdk 37`. Google Play requires
  `targetSdk ≥ 36` for new apps and updates since 31/08/2026 (Play Console Help, "Target API level requirements"); 37 meets it.
  The CLI needs Node ≥ 24; the repository's `.nvmrc` is 24.13.0.
- The page is served by the app itself from `https://localhost` (`WebViewLocalServer` over `shouldInterceptRequest`): a
  secure context, so `getUserMedia`, `crypto.subtle` (the model's sha256 check) and `wasm-unsafe-eval` work as on the web;
  `.wasm` gets `application/wasm`; Range requests are answered. Nothing is fetched from the network at runtime.
- Camera: `BridgeWebChromeClient.onPermissionRequest` maps the page's `VIDEO_CAPTURE` request to Android's runtime CAMERA
  permission, asks with the system dialog, and grants or denies the page's request; a third-party origin is always denied.
  So the flow is: the page's own explanation and health check → `getUserMedia` → Android's dialog → frames.
  Android shows no app-written rationale in that dialog (the Vietnamese explanation is the page's own, before the call);
  after "Don't allow" the page's help text points to the phone's settings (`ANDROID_APP_STRINGS` in `i18n.ts`).
- Performance: Android System WebView is Chromium, the same engine as Chrome for Android; WebGL2 and wasm SIMD are there
  from WebView 91. The app sets `android.minWebViewVersion = 100` and shows `app-error.html` below it (vi/en: update
  Android System WebView; Capacitor has one `errorPath`, so the same page says "could not open this page" for a load error). The page's existing GPU → CPU → timer fallback (ADR-0006 round 4) is unchanged.
- The web demo's own build, with one build flag (`GFE_SHELL=android`): same base `./` (the hash router needs no base),
  output `dist-android/`, **no service worker** (every file is in the APK; a worker would keep a second 35 MB copy and offer
  "new version" banners the store already handles), no CI-only `measure.html`, and MediaPipe's non-SIMD wasm (11 MB) left out
  because WebView ≥ 100 never loads it. The GitHub Pages build is unchanged (checked in R33: `sw.js` and `measure.html` still
  emitted, the worker registration only in that build).
- Bigger package (about 24 MB of page files before compression), updates only through the store. Both fine for v1.

### (c) Finish the React Native app

- Would reuse the native camera and pose stack (VisionCamera, MediaPipe on device), the better long-term path for
  performance. But every screen the web app has would have to be written again in React Native: guided workout player,
  rest and effort, health check, legal and licences pages, history, share card, voice. Estimate: 6 to 10 builder rounds plus
  device-lab work (M2 to M6 of `docs/MILESTONES.md`), i.e. weeks, before anything is worth uploading.

## Decision

(b). It ships what works today, offline from the first start, with no owner step and no secret before the first build,
and the emulator can test the whole path in CI. (a) needs owner steps before it can even be verified and is online-first;
(c) is weeks away. The RN app stays the long-term native path; this shell does not block it.

Details:

1. **App id `com.gymforeveryone.web`** (the RN app is `com.gymforeveryone.app`), name "Gym for Everyone", `versionName` from
   `apps/android-shell/package.json` (0.9.0), `versionCode` 1 unless `-PgfeVersionCode=<n>` (CI passes the run number when
   it signs with the upload key). Play needs a larger `versionCode` for every upload.
2. **Permissions:** `CAMERA` (and `uses-feature camera required=false`: phones without a camera install it and use the
   no-camera sample), `INTERNET` only because the WebView loads `https://localhost` through the network stack; the page's CSP
   (`connect-src 'self'`) keeps everything on that origin, and links to other sites open in the browser. AndroidX adds its
   signature-only `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. CI fails on any other permission (`shell-check.ts permissions`).
3. **No backup:** `allowBackup="false"` and data extraction rules that exclude everything: workout history, the health
   check date and settings that the page keeps stay on the phone, as the privacy page says.
4. **Back button:** system Back goes back in the WebView's history (the hash routes), and leaves the app only from the
   first screen (`MainActivity`).
5. **Icon and launch screen** drawn from `brand/icon.svg` as an adaptive vector icon on `#0B1220`; Capacitor's default
   icons and splash images are removed.
6. **Signing:** only from the environment (`GFE_UPLOAD_KEYSTORE`, `GFE_UPLOAD_KEYSTORE_PASSWORD`, `GFE_UPLOAD_KEY_ALIAS`,
   `GFE_UPLOAD_KEY_PASSWORD`). Without them the release AAB is unsigned; CI checks it is. The CI step that signs with the
   owner's upload key runs only when the secret `GFE_UPLOAD_KEYSTORE_BASE64` exists and never on a pull request. For the
   emulator CI signs the release APK with a key it makes and deletes in the same step.
7. **Licences:** the APK adds Capacitor Android (MIT) and AndroidX / Kotlin libraries (Apache-2.0); they are appended to the
   app's `licenses.txt` (linked from the Licences page). CI prints the release runtime classpath and fails on a module that no
   licence entry covers (`shell-check.ts deps`). The Licences page itself still lists the web components only.
8. **No Gradle cache** for this build: the repository's 10 GB hold the replay clips (ADR-0036); it downloads Gradle and
   its libraries each run (a few minutes).
9. **Files leave through Android's own screens** (`FilesPlugin.java`, called by `lib/share/androidFiles.ts`): a WebView has no
   Web Share and ignores blob downloads, so "Chia sẻ" opens the share sheet (`ACTION_SEND`, the file through a FileProvider
   limited to `cache/shared/`) and "Tải về" and the history export open the system "save" screen (`ACTION_CREATE_DOCUMENT`).
   Neither needs a storage permission on any supported Android; shared files stay in the
   cache for a day (an app may read them late) and go at the next start or share after that, a saved one only until it is
   written; "delete everything" on the privacy page removes them all at once. Written here instead
   of adding `@capacitor/share` and `@capacitor/filesystem`: one class, no new dependency or licence, no wider file access.
10. **CI** (`android-shell.yml`, every PR): build the page for the shell, `cap sync`, debug APK, unsigned release AAB,
   throwaway-signed release APK; checks (permissions, telemetry, licences, AAB unsigned, sizes); then on the shared AVD
   (API 34, front camera `emulated`): home renders, the no-camera sample counts to 5/5, "Thử ngay 5 squat" shows the health
   check before any camera dialog, Android's CAMERA dialog is denied (the page names the phone's settings) and, after "Thử lại",
   allowed, the result card goes to the share sheet and is saved byte for byte, "delete everything"
   leaves no copy in the cache, a broken page shows the load error, camera frames reach the page and the precheck shows,
   Back stays in the app; and the release APK starts to its home page. Fails on a crash, an ANR or a CSP violation.

## Consequences

- One product on two surfaces: every change to `apps/web-demo` is in the next app build; the web's Playwright suite stays the
  main test of the page, the emulator smoke test covers what differs (WebView, permission dialog, offline assets, Back).
- Updates reach users only through Play releases (no service worker in the app).
- Open point, not a blocker for the first internal test: the privacy page describes the browser; an Android paragraph (same
  facts: on-device, nothing sent, no
  backup) needs the owner's approval of the wording.
- The RN app (`example/`) and its CI jobs are untouched.
