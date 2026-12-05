# ADR-0005: Phòng thử thiết bị — emulator, phát lại, Test Lab, nhật ký chẩn đoán

- Trạng thái: Đề xuất bởi builder ở R05 (milestone MT, theo `docs/qc/QC-R04.md`). Chờ QC duyệt.
- Liên quan: MILESTONES MT-1 → MT-8, M2-8 (ảnh màn hình), M6-1 (E2E); ADR-0003 (TS core trên JS thread);
  CLAUDE.md luật 5 (riêng tư) và luật 13 (cổng thiết bị).
- Viết trước khi code (R05 bước a). Chỉ dùng tài liệu chính thức; nguồn ở cuối.

## Bối cảnh

APK R04 (`83df34a`) khựng rồi đơ ngay khi mở camera trên Oppo A6 Pro (MediaTek, GPU Mali-G57, Android 15/ColorOS).
Tới R04, mọi kiểm thử chạy trên Node (TS core, eval fixture với landmark MediaPipe). Không ai chạy app như người
dùng trước khi APK tới tay anh Sơn. Hai lỗ hổng:

1. **Không có thiết bị trong vòng lặp.** Lỗi luồng/bộ nhớ/hiệu năng của camera chỉ lộ ra trên máy.
2. **Đo nhầm bộ phát hiện.** Eval đo trên landmark MediaPipe, còn app dùng ML Kit. Chưa từng đo khoảng cách này.

## Quyết định

Dựng "phòng thử" nhiều tầng. Mỗi tầng bắt một loại lỗi; không tầng nào thay được tầng trên nó.

| Tầng | Công cụ | Khi nào chạy | Bắt được | Không bắt được |
|---|---|---|---|---|
| 1. Node | Jest, `eval:fixtures` | mỗi PR (`ci.yml`) | logic TS core, luật form, schema nội dung | mọi thứ native |
| 2. `device-smoke` | Emulator API 34 x86_64 + KVM trên `ubuntu-latest`, Maestro, adb | mỗi PR (`device.yml`) | crash, ANR, đơ UI, rò bộ nhớ thô, luồng màn hình, quyền camera | hiệu năng thật (CPU/GPU emulator khác máy), camera HAL của hãng |
| 3. `device-replay` | Cùng emulator; MP4 → MediaCodec → **ML Kit cùng đường camera** → DemoSession | mỗi PR (`device.yml`) | độ chính xác đếm rep của **app thật** (ML Kit) so với nhãn và so với MediaPipe | đường camera HAL (khung từ video, không từ cảm biến), ánh sáng/nhiễu thật |
| 4. Test Lab | Firebase Test Lab, máy thật tầm trung–thấp | chạy tay + hằng đêm (`test-lab.yml`) | lỗi riêng hãng/chip (MediaTek, Mali), hiệu năng thật | camera thật có người tập (máy trong tủ, không ai đứng trước) |
| 5. Máy anh Sơn | APK arm64 từ `ci.yml` | sau khi tầng 2–3 xanh | trải nghiệm thật, ColorOS, người tập thật | — |

### Tầng 2 — `device-smoke`

- Build **release** x86_64 riêng (`-PreactNativeArchitectures=x86_64 -PgfeTestBuild=true`), JS đóng gói sẵn, không
  Metro. APK cho điện thoại vẫn là arm64 từ `ci.yml`, cờ test tắt.
- `reactivecircus/android-emulator-runner@v2`: bật KVM bằng udev rule (README), cache AVD + snapshot,
  `-camera-back emulated -camera-front emulated` (camera ảo của emulator cho khung chuyển động, không có người).
- Maestro: Home → Thử nghiệm → Camera demo → cấp quyền (hộp thoại thật, vì quyền bị thu hồi trước khi chạy) →
  Squat → Bắt đầu → chạy 5 phút → Dừng → Tổng kết → Quay lại. Bước cuối chứng minh UI còn phản hồi.
- Phát hiện lỗi: logcat (`FATAL EXCEPTION` mà dòng kế là `Process: com.gymforeveryone.app,`; `ANR in
  com.gymforeveryone.app`), `pidof` mỗi phút (tiến trình chết/khởi động lại), `dumpsys activity anr`.
- Bằng chứng: ảnh màn hình đặt tên ổn định (`01-home.png` … `12-back-to-experiments.png`, `minute-NN.png`; phần
  ảnh của M2-8 làm sớm), video màn hình (`screenrecord` tối đa 180 s một đoạn nên quay 2 đoạn), `dumpsys gfxinfo`
  (reset lúc bấm "Bắt đầu"), `dumpsys meminfo` đầu/cuối, `device-report.md`.

### Tầng 3 — `device-replay` (chế độ phát lại)

- **Hợp đồng nguồn khung** ở tầng native (`src/NitroPoseExercises.nitro.ts`): `frameSource: 'camera' | 'replay'`,
  `openReplay(path)`, `nextReplayFrame()`, `closeReplay()`. iOS hiện trả lỗi rõ ràng; cùng hợp đồng sẽ được cài bằng
  AVAssetReader sau.
- Android: `MediaExtractor` + `MediaCodec` (ByteBuffer, `COLOR_FormatYUV420Flexible`) → `getOutputImage()` cho
  `Image` YUV_420_888, đúng định dạng camera đưa vào ML Kit. Khung camera và khung phát lại cùng đi qua **một** hàm
  `detectImage` → `InputImage.fromMediaImage` → `PoseDetector.process`. Góc xoay lấy từ metadata video.
- JS: `runReplayClip` đưa từng khung qua `poseFrameFromDetector(..., 'mlkit')` và `DemoSession` y như camera demo.
- Kích hoạt: extra `gfeReplay=<manifest.json>` khi mở app. `MainActivity` chỉ chuyển extra này cho JS khi
  `BuildConfig.GFE_TEST_BUILD`; JS kiểm tra thêm cờ `gfe.testBuild` trong manifest. Bản cho người dùng không có
  màn phát lại và không đọc extra.
- Báo cáo `replay-<id>.json` + `replay-done.json` ghi vào `getExternalFilesDir()/device-lab` (bộ nhớ riêng của app;
  adb đọc được không cần root). CI kéo về, in bảng: nhãn, rep app đếm (ML Kit), rep eval đếm (MediaPipe), chênh.
- Clip: Mendeley Multi-View Fitness (CC BY 4.0, đã đăng ký), tập dev, nhìn ngang, có nhãn. Tải lúc chạy, kiểm tra
  sha256, cache `actions/cache` theo khoá băm sha256 (không tải lại khi đã có cache), giãn cách ≥ 30 s, xoá sau job.
  Không commit video, không upload video làm artifact.
- Phát lại **không** đi qua camera HAL, ISP, tự động phơi sáng hay giới hạn buffer của camera: không thay được tầng 4–5
  cho lỗi đơ camera.

### Tầng 4 — Firebase Test Lab

- `test-lab.yml`: `workflow_dispatch` + lịch hằng đêm, **không** chạy mỗi PR (hạn mức Spark: 5 lượt máy thật và 10
  lượt máy ảo mỗi ngày).
- Loại test **game loop** (`--type=game-loop`): bản test khai báo intent filter `com.google.intent.action.TEST_LOOP`;
  kịch bản 1 = camera smoke tự chạy, kịch bản 2 = phát lại. Clip gửi bằng `--other-files`, báo cáo lấy bằng
  `--directories-to-pull`.
- Xác thực: `google-github-actions/auth` với service account JSON trong secrets. Quyền tối thiểu theo tài liệu CI của
  Firebase. Thiếu secrets → job tự bỏ qua, round log ghi `BLOCKED`. Hướng dẫn anh Sơn: `docs/TESTING.md#test-lab`.
- Chọn máy: `gcloud firebase test android models list`, ưu tiên chip MediaTek/GPU Mali tầm trung–thấp, ≥ 2 máy.

### Nhật ký chẩn đoán trong app (MT-6)

- Log xoay vòng cục bộ: 2 tệp × 512 KB trong `filesDir` (≤ 1 MB). Mỗi dòng một JSON: thời gian, loại sự kiện, số và
  chuỗi ngắn (≤ 300 ký tự). **Không** frame, ảnh, landmark.
- Nội dung: model máy, chip, Android, định dạng phân tích đã chọn, fps, lỗi bộ phát hiện, các lần JS đứng > 2 s.
- "Chia sẻ nhật ký" (vi/en): chỉ khi người dùng bấm; mở share sheet hệ thống qua `FileProvider`. Không gửi tự động.
- Cùng các dòng đó in ra logcat (`GFE_DIAG {json}`), cùng số đo hiệu năng mỗi giây (`GFE_PERF {json}`), để
  `tools/device` đọc trong CI.

### Số đo hiệu năng (MT-4)

App tự đo, mỗi giây một mẫu: khung camera tới frame processor, số lần phát hiện, khung bị bỏ, thời gian suy luận,
độ trễ JS (từ phát hiện tới JS xử lý xong), số lần kết quả tới JS cách nhau > 700 ms. `tools/device/perf.ts` gộp giá
trị thô (phân vị thật, không trung bình của phân vị). Emulator chỉ báo cáo để so giữa các commit; ngưỡng tuyệt đối áp
trên máy thật (Test Lab, máy anh Sơn).

## Lý do

- Emulator + KVM trên runner Linux công khai miễn phí cho repo public và đủ nhanh cho API 34 x86_64
  (README android-emulator-runner). Máy thật chỉ có ở Test Lab (hạn mức) và ở anh Sơn (chậm, tốn công).
- Phát lại là cách duy nhất đo **ML Kit của app** trên clip có nhãn mà không cần người đứng trước máy.
- Game loop của Test Lab không cần viết test instrumentation; một intent và một tham số `scenario` là đủ.

## Hệ quả

- Mỗi PR thêm 2 job emulator (~20–35 phút song song). Cache AVD và cache clip giữ thời gian chạy ổn định.
- Bản test (cờ Gradle) có thêm màn phát lại và intent filter game loop; bản người dùng không có.
- Luật 13 trong CLAUDE.md: không giao APK khi `device-smoke` và `device-replay` chưa xanh trên đúng commit đó.
- Emulator không chứng minh được hết lỗi đơ trên Oppo: MT-7 (máy anh Sơn) vẫn là cổng cuối.

## Nguồn (tài liệu chính thức)

- Android: tăng tốc emulator (KVM) — https://developer.android.com/studio/run/emulator-acceleration
- Android: dòng lệnh emulator, `-camera-back` — https://developer.android.com/studio/run/emulator-commandline
- Android: ANR — https://developer.android.com/topic/performance/vitals/anr
- Android: `dumpsys` (gfxinfo, meminfo) — https://developer.android.com/tools/dumpsys
- Android: `adb` (screenrecord, screencap, am start) — https://developer.android.com/tools/adb
- Android: CameraX phân tích ảnh — https://developer.android.com/media/camera/camerax/analyze
- Android: `MediaCodec` — https://developer.android.com/reference/android/media/MediaCodec
- Android: bộ nhớ riêng của app — https://developer.android.com/training/data-storage/app-specific
- Android: `FileProvider`, gửi dữ liệu — https://developer.android.com/reference/androidx/core/content/FileProvider ,
  https://developer.android.com/training/sharing/send
- ML Kit Pose Detection (Android, hướng dẫn ảnh vào, "throttle calls to the detector") —
  https://developers.google.com/ml-kit/vision/pose-detection/android
- VisionCamera v5 — https://visioncamera.margelo.com (và JSDoc của `useFrameOutput`, `FrameOutputOptions`,
  `Constraint` trong package 5.x)
- Maestro — https://docs.maestro.dev
- android-emulator-runner — https://github.com/ReactiveCircus/android-emulator-runner (README)
- Firebase Test Lab: game loop — https://firebase.google.com/docs/test-lab/android/game-loop ; gcloud —
  https://firebase.google.com/docs/test-lab/android/command-line ; CI —
  https://firebase.google.com/docs/test-lab/android/continuous ; hạn mức —
  https://firebase.google.com/docs/test-lab/usage-quotas-billing ; máy có sẵn —
  https://firebase.google.com/docs/test-lab/android/available-testing-devices
- GitHub Actions: runner hosted — https://docs.github.com/en/actions/using-github-hosted-runners/using-github-hosted-runners/about-github-hosted-runners ;
  cache — https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/caching-dependencies-to-speed-up-workflows ;
  secrets — https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions
- google-github-actions/auth — https://github.com/google-github-actions/auth (README)
