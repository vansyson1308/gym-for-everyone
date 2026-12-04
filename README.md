# Gym for Everyone

**PT ảo miễn phí, mã nguồn mở, cho dân văn phòng tập tại nhà.**
Camera điện thoại theo dõi tư thế, đếm rep, chấm form; huấn luyện viên ảo nói tiếng Việt; avatar tự vẽ mô phỏng
động tác chuẩn. Không cần tài khoản, không quảng cáo, không gửi hình ảnh đi đâu cả.

> Trạng thái: **M0 — Nền móng** (đang phát triển). App hiện có màn hình chính tạm và mục "Thử nghiệm" với camera nhận
> diện tư thế. Lộ trình: [`docs/MILESTONES.md`](docs/MILESTONES.md).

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
