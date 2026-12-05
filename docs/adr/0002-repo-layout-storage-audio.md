# ADR-0002: Bố cục repo, lưu trữ cục bộ, thư viện audio

- Trạng thái: Chấp nhận (PM duyệt ở QC-R01, 05/12/2026). Đề xuất bởi builder ở R01.
- Liên quan: SPEC §4 (kiến trúc, bố cục repo mục tiêu), §9 (giọng nói), §12 (nền tảng); ADR-0001.

## Bối cảnh

M0 cần chốt ba việc trước khi M1–M3 xây lên trên:

1. Bố cục repo: thư mục `example/` của template thư viện có nên đổi tên thành app thật (vd. `apps/mobile`) hay giữ.
2. Lưu trữ cục bộ cho cài đặt, lịch sử buổi tập, ký ức HLV (SPEC §4 để mở "SQLite hoặc MMKV").
3. Thư viện audio để phát clip VieNeu, ghép slot số liệu, giảm tiếng hiệu ứng khi nói (ducking), và TTS hệ thống dự phòng.

Ràng buộc: offline-first, không telemetry, license MIT/BSD/Apache-2.0, chạy được với React Native 0.85 New Architecture
(Fabric + TurboModules/Nitro), Android trước, iOS chỉ build Simulator trên CI.

## Quyết định

### 1. Bố cục repo — giữ `example/`, thêm workspace `packages/*`

```
/                    thư viện native pose `react-native-nitro-pose-exercises` (giữ tên package, Nitro module)
/example             app "Gym for Everyone" (workspace `gym-for-everyone-app`) — GIỮ TÊN THƯ MỤC
/packages/core       @gfe/core   — TS thuần: hợp đồng PoseFrame, engine bài tập, metrics (M1)
/packages/coach      @gfe/coach  — TS thuần: Coach Brain (M3)
/content/{exercises,coach,motion}   dữ liệu (JSON/YAML), không phải workspace
/tools/{fixtures,voice,motion,i18n,lib}  script chạy trên máy dev/CI (Node; Python khi cần)
/fixtures            landmark JSON + nhãn (không video)
```

- **Giữ tên thư mục `example/`** cho hết v1. Lý do: `react-native-builder-bob`, `react-native-monorepo-config`
  (Metro), `react-native.config.js` (autolink thư viện gốc qua `..`), Podfile, Gradle settings, turbo và CI của template
  đều giả định `example/`. Đổi tên tốn công, dễ hỏng build iOS mà ta không có Mac để thử, và không mang lại giá trị cho
  người dùng. Tên hiển thị/định danh đã đổi ở nơi người dùng thấy: app id `com.gymforeveryone.app`, tên app
  "Gym for Everyone", workspace `gym-for-everyone-app`, component `GymForEveryone`.
- Giữ tên project Xcode/scheme `NitroPoseExercisesExample` (chỉ đổi bundle id + display name). Đổi tên project Xcode
  khi có Mac/CI iOS ổn định (ghi nợ kỹ thuật).
- `packages/core`, `packages/coach`: package `private`, trỏ thẳng `src/index.ts` (không build bước riêng). Metro, Jest
  (`moduleNameMapper`) và `tsc` (`paths`) đều đọc nguồn TS. Không được import React Native trong hai package này.
- `yarn example …` và `yarn app …` đều trỏ tới workspace app.
- Root package `react-native-nitro-pose-exercises` đặt `private: true` để không thể publish nhầm lên npm.

### 2. Lưu trữ cục bộ — MMKV cho khoá–giá trị, SQLite cho lịch sử

| Dữ liệu | Kho | Lý do |
|---|---|---|
| Cài đặt (ngôn ngữ, HLV, âm lượng, rung), cờ onboarding, ký ức HLV dạng khoá–giá trị (`memory.*`, `coach.*`) | **react-native-mmkv** (v4, MIT, dựa trên Nitro) | Đồng bộ, rất nhanh, cùng hệ Nitro đang dùng; hợp với blackboard của Coach Brain |
| Lịch sử buổi tập, từng hiệp/rep, kỷ lục, chuỗi ngày, dữ liệu cho biểu đồ tiến bộ | **@op-engineering/op-sqlite** (MIT) | Truy vấn tổng hợp theo tuần/bài, migration có phiên bản, xuất JSON dễ |

- Cả hai được bọc sau interface TS trong `packages/core` (vd. `KeyValueStore`, `HistoryRepository`) có bản in-memory
  để test trên Node. UI và Coach Brain chỉ thấy interface.
- Thời điểm cài: M2 (M2-5 lưu lịch sử, xuất/xoá dữ liệu). Ở M0 lựa chọn ngôn ngữ chưa được lưu (ghi rõ trên màn hình Cài đặt).
- "Xoá toàn bộ dữ liệu" = xoá file SQLite + `clearAll()` MMKV. Không mã hoá ở v1 (dữ liệu không nhạy cảm, không rời máy);
  xem lại nếu thêm dữ liệu sức khoẻ chi tiết.
- Phương án bị loại: chỉ MMKV (lịch sử lớn dần, khó truy vấn); chỉ SQLite (cài đặt/ký ức đọc đồng bộ mỗi frame không tiện);
  WatermelonDB/Realm (nặng, thừa cho app không đồng bộ đám mây); AsyncStorage (chậm, bất đồng bộ).

### 3. Audio — react-native-audio-api, TTS hệ thống dự phòng

- **Phát clip và ghép slot:** `react-native-audio-api` (Software Mansion, MIT) — API kiểu Web Audio: giải mã sẵn clip
  vào `AudioBuffer`, lên lịch phát nối tiếp chính xác tới mili-giây (ghép "còn" + "ba" + "rep"), `GainNode` để
  ducking nhạc/hiệu ứng khi HLV nói, nhiều nguồn đồng thời. Hỗ trợ New Architecture.
- **TTS dự phòng** khi thiếu clip: `react-native-tts` (MIT) dùng engine TTS của hệ điều hành (giọng tiếng Việt có sẵn
  trên đa số máy Android; iOS có giọng vi-VN). Chỉ dùng khi thiếu clip trong voice pack.
- Hàng đợi ưu tiên, cooldown, ngắt lời nằm trong TS (`packages/coach` + audio engine mỏng ở app) để test được trên Node;
  lớp native chỉ phát âm thanh.
- **Spike bắt buộc đầu M3** (trước khi viết audio engine): đo độ trễ ghép slot trên máy anh Sơn, kiểm tra phát song
  song với camera + Skia không làm tụt fps, kiểm tra kích thước APK tăng thêm. Nếu không đạt → phương án B:
  `expo-audio` (MIT, cần thêm expo-modules-core) hoặc module Nitro tự viết bọc `AudioTrack`/`AVAudioEngine`; khi đó viết ADR mới.
- Phương án bị loại: `react-native-sound` (ít bảo trì, không lên lịch chính xác), `react-native-track-player`
  (thiết kế cho nhạc nền/playlist, không hợp ghép câu ngắn).

### 4. Các quyết định nhỏ đi kèm M0

- **Điều hướng:** M0 dùng navigator tự viết (stack trong state + nút Back Android) để không thêm native dependency khi
  chưa cần. Chọn thư viện điều hướng (dự kiến React Navigation native-stack, MIT) ở M2 khi có luồng tập thật.
- **i18n:** tự viết (`example/src/i18n`): từ điển `vi` là nguồn khoá, `en` bắt buộc đủ khoá và placeholder (test),
  `t(key, params)` thuần TS. Mặc định `vi` bất kể ngôn ngữ máy. Cân nhắc `i18next` nếu cần số nhiều/định dạng phức tạp.
- **Kiểm tra chuỗi hard-code:** test `tools/i18n` quét JSX trong `example/src` bằng TypeScript compiler API.
- **APK thử nghiệm:** CI build biến thể `release` (JS đóng gói sẵn, không cần Metro), ký bằng `debug.keystore` của repo,
  chỉ `arm64-v8a`. Chỉ để thử nội bộ, không phân phối; ký số thật ở M6 (M6-4).
- **iOS CI:** build `Release` cho `iphonesimulator`, `CODE_SIGNING_ALLOWED=NO`, zip `.app` làm artifact.

## Hệ quả

- Tài liệu/CI tiếp tục nhắc `example/`; người mới cần đọc README để biết đó là app thật.
- Cần thêm 3 native dependency ở M2–M3 (MMKV, op-sqlite, audio-api) + 1 dự phòng (react-native-tts): mỗi lần thêm phải
  cập nhật `docs/ASSET_LICENSES.md`, kiểm tra build Android/iOS trên CI.
- Logic lưu trữ/âm thanh test được trên Node qua interface + bản in-memory/giả lập.
- Tên Xcode project cũ còn lại là nợ kỹ thuật nhỏ, không ảnh hưởng người dùng.
