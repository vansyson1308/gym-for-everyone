# Gym for Everyone

**PT ảo miễn phí, mã nguồn mở, cho dân văn phòng tập tại nhà.** · [English](#english)

Camera điện thoại theo dõi tư thế, đếm rep, chấm form; huấn luyện viên ảo nói tiếng Việt; avatar tự vẽ mô phỏng
động tác chuẩn. Không cần tài khoản, không quảng cáo, không gửi hình ảnh đi đâu cả.

## Xem nhanh

<p align="center">
  <img src="docs/showcase/showcase.gif" width="300" alt="Clip trưng bày: số rep lớn, nhịp từng rep, cảnh báo đang chậm lại, tổng kết có một lời sửa kèm số đo">
</p>

- **Bản demo web:** https://vansyson1308.github.io/gym-for-everyone/ (điện thoại hoặc máy tính, không cài gì).
- **Clip đầy đủ:** [`docs/showcase/showcase.mp4`](docs/showcase/showcase.mp4) (dọc 9:16, 22 giây). Ảnh màn hình:
  [`docs/showcase/`](docs/showcase/).

Ba điểm mạnh:

1. **Đọc được từ 2–3 m.** Một con số lớn là số rep đã xác nhận; rep đang chờ xác nhận hiện riêng, viền nét đứt. Kèm nhịp
   từng rep (hạ · dừng · lên), biên độ và một câu HLV ngắn.
2. **Sửa form có số đo.** Mỗi lúc chỉ một lời nhắc, an toàn trước; lời sửa ghi số đo và mục tiêu (vd. "22°, nên ≤ 15°").
   Nhận ra khi bạn chậm dần và nói rõ chậm bao nhiêu so với đầu hiệp.
3. **Riêng tư thật.** Mọi xử lý chạy trên máy: không tài khoản, không đám mây, hình ảnh không rời máy. Trang demo có test
   tự động ghi lại mọi yêu cầu mạng và báo lỗi nếu có yêu cầu nào ra ngoài nguồn của trang.

Bản demo có ba chế độ: **Xem thử** (phát lại toạ độ khớp, không cần camera), **Tập thử** (camera của bạn, cùng model
MediaPipe với app Android) và **Chấm video** (video của bạn, xử lý ngay trong trình duyệt, không tải lên).

Chạy demo tại máy:

```bash
yarn install
```

```bash
yarn workspace @gfe/web-demo build && yarn workspace @gfe/web-demo preview
```

Rồi mở http://localhost:4173. Dựng lại clip trưng bày: `yarn showcase` (cần ffmpeg).

## Tình trạng dự án

- **Mới đo trên tập dev.** Bộ đếm (TypeScript, dùng chung cho app và web) đếm đúng chính xác 47/48 clip lõi (squat,
  push-up, plank) ở tốc độ gốc với MediaPipe Pose Landmarker full, 0 rep ảo
  ([`docs/rounds/R11.md`](docs/rounds/R11.md), [`docs/qc/QC-R11.md`](docs/qc/QC-R11.md)). Video phòng tối và video mờ
  làm mất rep (38/48 và 37/48), không sinh rep ảo.
- **Tập kiểm tra niêm phong (holdout) chưa đo** trên engine hiện tại. Số dev không phải độ chính xác ngoài đời thật.
- **App mobile chưa phát hành.** Trang demo web là bản trưng bày.
- Dữ liệu tab Xem thử là toạ độ khớp trích từ video công khai CC BY, chỉ có khung xương (nguồn ở trang "Nguồn dữ liệu"
  của demo và [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)).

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

1. Mở tab **Actions** của repo → chọn lần chạy **CI** mới nhất (màu xanh) của nhánh cần thử.
2. Tải artifact **`gym-for-everyone-android-apk`** (file zip, cần đăng nhập GitHub) → giải nén ra `app-release.apk`.
3. Chép APK vào điện thoại Android (64-bit, Android 8.0 trở lên), cho phép "Cài ứng dụng không rõ nguồn gốc", cài đặt.

APK này ký bằng khoá debug, chỉ dùng để thử nghiệm.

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
`build-library`, `build-android` (artifact APK), `build-ios` (artifact `.app` cho iOS Simulator, runner macOS `macos-15-intel`).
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
counts reps and scores form; a virtual coach speaks Vietnamese; a hand-drawn avatar shows each move. No account, no
ads, and no images leave your device.

<p align="center">
  <img src="docs/showcase/showcase.gif" width="300" alt="Showcase clip: a large rep count, tempo per rep, a slowing-down warning and a set summary with one measured correction">
</p>

- **Web demo:** https://vansyson1308.github.io/gym-for-everyone/ (phone or desktop, nothing to install; add `?lang=en`
  after `#/preview` for English, or use the language button).
- **Full clip:** [`docs/showcase/showcase.mp4`](docs/showcase/showcase.mp4) (vertical 9:16, 22 s). Screenshots:
  [`docs/showcase/`](docs/showcase/).

Three strengths:

1. **Readable from 2–3 m.** One large number is the confirmed rep count; a rep still being confirmed is shown apart, in a
   dashed box. Tempo per rep (down · hold · up), range of motion and one short coach line.
2. **Form corrections with numbers.** One message at a time, safety first; a correction gives the measurement and the
   target (e.g. "22°, aim for ≤ 15°"). It notices when you slow down and says by how much against the start of the set.
3. **Private for real.** Everything runs on the device: no account, no cloud, images never leave it. The demo has an
   automated test that logs every network request and fails if any request leaves the page's own origin.

Run the demo locally: `yarn install`, then `yarn workspace @gfe/web-demo build && yarn workspace @gfe/web-demo preview`,
and open http://localhost:4173. Rebuild the showcase clip with `yarn showcase` (needs ffmpeg).

**Project status.** Measured on the development set only: the TypeScript counter (shared by the app and the web demo)
counts 47 of 48 core clips (squat, push-up, plank) exactly at native speed with MediaPipe Pose Landmarker full, with 0
phantom reps ([`docs/rounds/R11.md`](docs/rounds/R11.md), [`docs/qc/QC-R11.md`](docs/qc/QC-R11.md)); dark and blurred
videos lose reps (38/48 and 37/48) but add none. The sealed test set has not been measured on the current engine, so
these numbers are not real-world accuracy. The mobile app is not released; the web demo is a showcase. The preview
data is joint coordinates from public CC BY videos (skeleton only).
