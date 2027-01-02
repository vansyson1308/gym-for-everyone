# Gym for Everyone

**PT ảo miễn phí, mã nguồn mở, cho dân văn phòng tập tại nhà.** · [English](#english)

Camera điện thoại theo dõi tư thế, đếm rep, nhận xét những gì nó thấy đủ rõ; huấn luyện viên ảo nói tiếng Việt; avatar
tự vẽ lại chuyển động của bạn. Không cần tài khoản, không quảng cáo, không gửi hình ảnh đi đâu cả.

## Xem nhanh

<p align="center">
  <img src="docs/showcase/showcase.gif" width="300" alt="Clip trưng bày: avatar push-up trên sàn, số đếm lên 1 ngay khi xong rep đầu và HLV đọc 'Một', thẻ sửa form có số đo, HLV đếm tới rep cuối, thẻ kết quả để chia sẻ, liên kết thách đấu">
</p>

- **Bản demo web:** https://vansyson1308.github.io/gym-for-everyone/ (điện thoại hoặc máy tính, không cài gì). Có thể
  "Thêm vào màn hình chính" như một ứng dụng; mở một lần khi có mạng là dùng được cả khi máy bay. Trên iPhone/iPad: mở
  bằng Safari, bấm nút Chia sẻ → "Thêm vào Màn hình chính" (trang sẽ nhắc cách làm sau buổi tập đầu tiên).
- **Nghe giọng HLV:** https://vansyson1308.github.io/gym-for-everyone/voice.html (từng câu của gói giọng VieNeu-TTS).
- **Clip đầy đủ, có tiếng:** [`docs/showcase/showcase.mp4`](docs/showcase/showcase.mp4) (dọc 1080×1920, 17,7 giây; GIF
  phía trên không có tiếng). Ảnh màn hình: [`docs/showcase/`](docs/showcase/).
- **Chia sẻ không lộ mặt:** sau buổi tập, tải thẻ kết quả (PNG) hoặc clip avatar 5–8 giây, chỉ có avatar vẽ lại từ toạ
  độ khớp, không có hình camera; kèm liên kết thách đấu kiểu `?c=squat-20x1` để bạn bè bấm là tập ngay.

Ba điểm mạnh:

1. **Một buổi tập có người dẫn.** Chọn bài và số hiệp → hình hướng dẫn đặt máy → kiểm tra khung hình → đếm ngược 3-2-1 →
   hiệp → nghỉ → hiệp sau → tổng kết. HLV nói tiếng Việt: đếm từng rep, nhắc giữa hiệp, báo nghỉ. Tạm dừng, nghỉ thêm,
   dừng sớm hoặc báo đau được ở mọi lúc; phần đã làm không mất. Riêng squat có bài học trước khi tập: động tác mẫu xem từ
   bốn phía (hình dựng bằng hình học, **chưa được huấn luyện viên duyệt**), nhóm cơ, và camera nhìn được gì.
2. **Đọc được từ 2–3 m, đếm từ rep đầu tiên, sửa form có số đo.** Xong rep đầu là con số lớn lên 1 và HLV đọc "Một";
   tổng kết chỉ tính rep đã được xác nhận; "đếm được", "quan sát đủ" và "đạt form" là ba số riêng.
   Mỗi lúc chỉ một lời nhắc, an toàn trước; lời sửa ghi số đo và mục tiêu (vd. "đo được 19° · nên ≤ 15°"). Nhận ra khi
   bạn chậm dần và nói rõ chậm bao nhiêu so với đầu hiệp.
3. **Riêng tư thật.** Mọi xử lý chạy trên máy: không tài khoản, không đám mây, hình ảnh không rời máy. Trang demo có test
   tự động ghi lại mọi yêu cầu mạng (cả khi offline) và báo lỗi nếu có yêu cầu nào ra ngoài nguồn của trang.

Bản demo có ba chế độ: **Tập** (buổi tập nhiều hiệp với camera của bạn, cùng model MediaPipe với app Android; hoặc phát
lại một buổi mẫu không cần camera), **Xem thử** (phát lại toạ độ khớp, xem từng rep) và **Chấm video** (video của bạn, xử
lý ngay trong trình duyệt, không tải lên).

Chạy demo tại máy:

```bash
yarn install
```

```bash
yarn workspace @gfe/web-demo build && yarn workspace @gfe/web-demo preview
```

Rồi mở http://localhost:4173. Dựng lại clip trưng bày (cần ffmpeg):

```bash
yarn showcase
```

## Tình trạng dự án

Số mới nhất, mỗi số kèm nguồn (cập nhật R35, 02/01/2027):

- **Đếm trên tập dev.** Bộ đếm (TypeScript, dùng chung cho app và web) với MediaPipe Pose Landmarker full đếm đúng chính xác
  46/48 clip lõi (squat, push-up, plank) ở tốc độ gốc, sai số 3/581 rep, 0 rep ảo: PM đo trên `main` @ `104f7db`, CI run
  51664099494 ([`docs/qc/QC-R23.md`](docs/qc/QC-R23.md) mục 3). Builder đo lại ở R30, cùng 46/48 và 0 rep ảo
  ([`docs/rounds/R30.md`](docs/rounds/R30.md) mục 4.1); các round sau không đổi bộ đếm.
- **App React Native trên emulator, video làm xấu đi (cổng G7):** 68/71 clip mọi bài, 0/55 rep ảo; trên 48 clip lõi, làm mờ
  41, làm tối 44, phân giải thấp 45, không sinh rep ảo (Device run 51664099539, [`docs/qc/QC-R23.md`](docs/qc/QC-R23.md) mục 3).
- **Tập kiểm tra niêm phong (holdout v4), đo một lần duy nhất:** 32/33 clip đếm đúng chính xác (squat 17/18, push-up 15/15),
  0 rep ảo trên 14 clip âm, plank lệch 0,33 s; run 50984246107, engine `3e3bbde`
  ([`docs/qc/QC-R19.md`](docs/qc/QC-R19.md), [`docs/MVP_CHECKLIST.md`](docs/MVP_CHECKLIST.md) A2, B4). Một lần đo kín trên 33 clip
  chưa phải độ chính xác ngoài đời thật. Sau lần đo đó, hai video plank của holdout đã bị builder mở ra ở R24, nên phần plank
  không còn được coi là kín ([`docs/rounds/R24.md`](docs/rounds/R24.md)).
- **Sửa form chưa được kiểm chứng.** Trên holdout v4 engine không báo lỗi push-up nào (0 lần báo, 0 lần báo sai), nên chưa tính
  được độ chính xác của lời sửa ([`docs/MVP_CHECKLIST.md`](docs/MVP_CHECKLIST.md) D3). Điểm form là luật của dự án. Bộ mẫu
  push-up trong clip là một clip mà bộ dữ liệu nguồn (Mendeley, CC BY 4.0) gắn nhãn "hông võng"; engine báo hông thấp ở mọi
  rep, khớp nhãn. Các nhãn lỗi squat của cùng bộ dữ liệu (nghiêng thân, cúi đầu, nhấc gót) engine chưa báo. Một clip khớp nhãn
  chưa phải là độ chính xác.
- **Chưa thử trên điện thoại thật**, chưa có người thật tập với camera thật ([`docs/MVP_CHECKLIST.md`](docs/MVP_CHECKLIST.md) F1–F3).
  Bản web chạy tự động trên Chromium, WebKit và Firefox (cỡ điện thoại và máy tính); WebKit trong phòng thử chỉ gần đúng Safari
  trên iPhone.
- **App Android cho Google Play:** bản web đóng gói bằng Capacitor, chạy không cần mạng (R33,
  [ADR-0037](docs/adr/0037-android-package.md)); trên emulator API 34: 8/8 bước đạt, 0 crash, 0 ANR (run 53235818169,
  [`docs/rounds/R33.md`](docs/rounds/R33.md) mục 5). **Chưa lên Google Play.** WebView của emulator chưa có Web Share, nên chia sẻ
  thẻ kết quả trong app chưa chạy. Hồ sơ cửa hàng: [`docs/store/`](docs/store/).
- **Giọng HLV chỉ có tiếng Việt** (giọng HLV VieNeu-TTS). Bản tiếng Anh của trang hiện chữ.
- **Chế độ camera của bản web chạy offline sau khi đã mở camera một lần khi có mạng** (lúc đó model và wasm, khoảng 21 MB, mới
  được lưu). App Android mang sẵn các tệp đó.
- Dữ liệu buổi mẫu và tab Xem thử là toạ độ khớp trích từ video công khai CC BY, chỉ có khung xương (nguồn ở trang "Nguồn
  dữ liệu" của demo và [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)).

Lộ trình: [`docs/MILESTONES.md`](docs/MILESTONES.md).

## Vì sao có dự án này

Thuê PT đắt, ra phòng gym ngại. Chỉ cần một chiếc điện thoại, một khoảng sàn nhỏ (có thể thêm ghế, tường, chai nước),
Gym for Everyone muốn mang lại ba cảm giác:

1. **Có người thật đang kèm mình** — HLV ảo nói tiếng Việt tự nhiên, đúng lúc, có tính cách và ký ức.
2. **Biết rõ mình tập thế nào** — rep hợp lệ, điểm form, biên độ, nhịp, thời gian giữ, cân đối trái/phải.
3. **Tập đúng và an toàn** — lỗi form được nhắc ngay, lời nhắc an toàn luôn ưu tiên.

Chi tiết sản phẩm: [`docs/SPEC.md`](docs/SPEC.md).

## Riêng tư

- Hình ảnh camera **chỉ xử lý trên máy**: không lưu, không upload.
- Không tài khoản, không analytics/telemetry. Dữ liệu tập lưu cục bộ, có xuất và xoá.
- Avatar tự vẽ, không dùng mặt người thật.

## Thử app trên Android (không cần cài công cụ)

1. Mở tab **Actions** của repo → chọn lần chạy **Android app** mới nhất (màu xanh) của nhánh cần thử.
2. Tải artifact **`gfe-android-shell-apks`** (file zip, cần đăng nhập GitHub) → giải nén ra `app-debug.apk`.
3. Chép APK vào điện thoại Android (Android 8.0 trở lên, Android System WebView 100 trở lên), cho phép "Cài ứng dụng không rõ
   nguồn gốc", cài đặt.

Đây là bản web trong vỏ Android (R33), bản thử nghiệm, chưa lên Google Play. Artifact cũ `gym-for-everyone-android-apk` của
workflow **CI** là app React Native, còn là vỏ: nút "Bắt đầu tập" chưa bấm được ([ADR-0037](docs/adr/0037-android-package.md)).

## Cấu trúc repo

| Thư mục | Nội dung |
|---|---|
| `/` (`src/`, `android/`, `ios/`, `nitrogen/`) | Thư viện native nhận diện tư thế `react-native-nitro-pose-exercises` (Apple Vision / ML Kit, Nitro Modules) |
| `example/` | **App Gym for Everyone** (React Native 0.85, VisionCamera v5, Skia, Reanimated 4) — giữ tên thư mục theo [ADR-0002](docs/adr/0002-repo-layout-storage-audio.md) |
| `packages/core` | `@gfe/core` — TypeScript thuần: hợp đồng dữ liệu tư thế, engine bài tập, chỉ số (từ M1) |
| `packages/coach` | `@gfe/coach` — Coach Brain: luật thoại, đạo diễn, ký ức (từ M3) |
| `content/` | Định nghĩa bài tập, câu thoại, motion clip (JSON/YAML) |
| `tools/` | Pipeline fixture, giọng nói (VieNeu), motion; công cụ kiểm tra i18n |
| `fixtures/` | Landmark JSON + nhãn để test (không chứa video) |
| `docs/` | Đặc tả, milestone, ADR, round log, phản hồi QC |

## Build từ mã nguồn

Yêu cầu: Node.js theo [`.nvmrc`](.nvmrc) (v24), Yarn 4 (đi kèm repo qua Corepack/`.yarn/releases`).
Android: JDK 17, Android SDK (API 36, NDK 27). iOS: macOS + Xcode + CocoaPods.

```bash
yarn install
```

```bash
yarn lint && yarn typecheck && yarn test
```

Chạy app ở chế độ dev (cần Metro):

```bash
yarn example start
```

```bash
yarn example android
```

Build APK release giống CI (JS đóng gói sẵn, chỉ `arm64-v8a`):

```bash
yarn example build:android
```

APK nằm ở `example/android/app/build/outputs/apk/release/app-release.apk`.

iOS (trên Mac):

```bash
cd example && bundle install && bundle exec pod install --project-directory=ios && cd ..
```

```bash
yarn example build:ios
```

Khi sửa file `*.nitro.ts` của thư viện native, chạy lại `yarn nitrogen`.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) chạy trên mọi PR vào `main`: `lint`, `typecheck`, `test`,
`build-library`, `build-android` (artifact APK), `build-ios` (artifact `.app` cho iOS Simulator, runner macOS `macos-26-intel`).
Repo **không** publish gì lên npm.

## Đóng góp

Mọi đóng góp đều quý: sửa lỗi, thêm bài tập, câu thoại tiếng Việt, góp ý phát âm, tài liệu.

- Đọc [`CONTRIBUTING.md`](CONTRIBUTING.md) và [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- Commit theo [Conventional Commits](https://www.conventionalcommits.org/) (tiếng Anh); tài liệu trong `docs/` viết tiếng Việt.
- Logic bài tập/HLV phải nằm trong TypeScript thuần (`packages/*`) và có test chạy trên Node.
- Chuỗi giao diện đi qua i18n (`example/src/i18n`), không hard-code — có test kiểm tra.
- Chỉ dùng code/dữ liệu có license MIT, BSD, Apache-2.0, Unlicense hoặc CC0 và đăng ký trong
  [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md). Không commit video, không dùng file Mixamo.
- App không đưa lời khuyên y tế. Nếu đau khi tập, hãy dừng lại và hỏi ý kiến bác sĩ.

## Giấy phép và ghi công

Mã nguồn theo giấy phép [MIT](LICENSE). Dự án là bản fork của
[react-native-nitro-pose-exercises](https://github.com/Gautham495/react-native-nitro-pose-exercises) của
Gautham Vijayan (MIT) — xem [`NOTICE`](NOTICE). README gốc của thư viện (tài liệu API native):
[`docs/upstream/README.library.md`](docs/upstream/README.library.md).

## English

**A free, open-source virtual personal trainer for people who work out at home.** The phone camera tracks your pose,
counts reps and comments on what it can see well enough; a virtual coach speaks Vietnamese; a hand-drawn avatar redraws
your movement. No account, no ads, and no images leave your device.

<p align="center">
  <img src="docs/showcase/showcase.gif" width="300" alt="Showcase clip: a push-up avatar on the floor, the count goes to 1 as the first rep ends and the coach says 'Một' (one), a form correction with its measurement, the coach counting to the last rep, a shareable result card and a challenge link">
</p>

- **Web demo:** https://vansyson1308.github.io/gym-for-everyone/ (phone or desktop, nothing to install; use the language
  button for English). It can be added to the home screen like an app and works offline after one visit online. On an
  iPhone or iPad: open it in Safari, tap Share → "Add to Home Screen" (the page shows these steps after the first workout).
- **Coach voice:** https://vansyson1308.github.io/gym-for-everyone/voice.html (every line of the VieNeu-TTS voice pack).
- **Full clip, with sound:** [`docs/showcase/showcase.mp4`](docs/showcase/showcase.mp4) (vertical 1080×1920, 17.7 s;
  the GIF above has no sound). Screenshots: [`docs/showcase/`](docs/showcase/).
- **Faceless sharing:** after a workout, save a result card (PNG) or a 5–8 s clip that shows only the avatar redrawn from
  joint coordinates, never the camera image, plus a challenge link such as `?c=squat-20x1` that starts the same workout.

Three strengths:

1. **A guided workout.** Pick an exercise and the number of sets → a picture of where to put the phone → a framing check
   → 3-2-1 → set → rest → next set → summary. The coach speaks Vietnamese: counts each rep, encourages mid-set, calls the
   rest. Pause, rest longer, end early or say that something hurts at any time; what you did is kept. The squat has a
   lesson first: a reference movement from four sides (built by geometry, **not reviewed by a coach yet**), the muscles,
   and what the camera can see.
2. **Readable from 2–3 m, counting from the first rep, corrections with numbers.** The large number goes to 1 as the
   first rep ends and the coach says "Một" (one); the summary counts confirmed reps only; "counted", "seen well enough" and
   "good form" are three separate numbers. One message at a time, safety first; a correction gives the measurement and the target
   (e.g. "19°, aim for ≤ 15°"). It notices when you slow down and says by how much against the start of the set.
3. **Private for real.** Everything runs on the device: no account, no cloud, images never leave it. The demo has an
   automated test that logs every network request (offline too) and fails if any request leaves the page's own origin.

Run the demo locally: `yarn install`, then `yarn workspace @gfe/web-demo build && yarn workspace @gfe/web-demo preview`,
and open http://localhost:4173. Rebuild the showcase clip with `yarn showcase` (needs ffmpeg).

**Project status** (updated in R35, 2 January 2027; each number with its source).

- **Development set:** the TypeScript counter (shared by the app and the web demo) with MediaPipe Pose Landmarker full counts
  46 of 48 core clips (squat, push-up, plank) exactly at native speed, 3 of 581 reps off, 0 phantom reps: measured by the PM
  on `main` @ `104f7db`, CI run 51664099494 ([`docs/qc/QC-R23.md`](docs/qc/QC-R23.md) section 3); the builder's R30 run
  gives the same 46/48 and 0 phantom reps ([`docs/rounds/R30.md`](docs/rounds/R30.md) 4.1), and no later round changed the
  counter.
- **React Native app on the emulator, degraded videos (gate G7):** 68 of 71 clips across all exercises, 0 of 55 phantom reps;
  on the 48 core clips blurred 41, darkened 44, low resolution 45, with no phantom rep (Device run 51664099539, QC-R23).
- **Sealed test set (holdout v4), measured once:** 32 of 33 clips counted exactly (squat 17/18, push-up 15/15), 0 phantom
  reps on 14 negative clips, plank off by 0.33 s; run 50984246107, engine `3e3bbde` ([`docs/qc/QC-R19.md`](docs/qc/QC-R19.md)).
  One sealed measurement on 33 clips is not real-world accuracy, and two of its plank videos were opened in R24, so the plank
  part is no longer sealed.
- **Form corrections are not validated:** on holdout v4 the engine raised no push-up fault at all (0 raised, 0 false), so
  their precision is unknown ([`docs/MVP_CHECKLIST.md`](docs/MVP_CHECKLIST.md) D3). Form scores follow the project's own
  rules (the push-up sample in the clip is one the source dataset, Mendeley CC BY 4.0, labels "hip sag", and the engine
  flags low hips on every rep, matching the label; the same dataset's squat fault labels are not yet flagged; one matching
  clip is not an accuracy figure).
- **Not tried on a real phone yet**, nor by a real person with a real camera (checklist F1–F3). The web demo is tested
  automatically in Chromium, WebKit and Firefox at phone and desktop sizes; WebKit only approximates Safari on iPhone.
- **Android app for Google Play:** the web app packaged with Capacitor, offline from the first start (R33,
  [ADR-0037](docs/adr/0037-android-package.md)); on an API 34 emulator 8 of 8 steps passed, 0 crashes, 0 ANRs (run
  53235818169). **Not on Google Play yet.** The emulator's WebView has no Web Share, so sharing the result card does not work
  in the app yet. Store listing files: [`docs/store/`](docs/store/).
- The coach voice (the VieNeu-TTS coach voice) is Vietnamese only. The web demo's camera mode works offline once the camera
  has been opened online (that is when the model and wasm, about 21 MB, are stored); the Android app carries those files.
  The sample data is joint coordinates from public CC BY videos (skeleton only).
