# ADR-0007: APK chỉ mang bộ nhận dạng đã chọn (ML Kit nhanh)

- Trạng thái: Đề xuất ở R08, sau khi ADR-0006 vòng 2 chốt `mlkit` bằng số máy thật. **Sửa ở R10** (mục "R10" cuối
  file): bản phát hành đổi sang chỉ mang MediaPipe full, theo chuỗi rút gọn của ADR-0006 vòng 4. Chờ QC duyệt.
- Liên quan: ADR-0006 (chọn bộ nhận dạng, mục "Vòng 2"), ADR-0005 (phòng thử), QC-R07 "Phân tích" mục 6 (APK 94 MB vì
  mang cả ba ứng viên), CLAUDE.md luật 3 (license), luật 12 (không đổi tên package/Nitro module khi chưa có ADR).

## Bối cảnh

Từ R07 APK Android mang mọi ứng viên của ADR-0006 để đo chúng trên cùng một bản build:

| Thành phần | Dung lượng (nguồn) | Dùng cho |
|---|---|---|
| ML Kit Pose Detection base (`pose-detection`, model `pose_landmark_detector_lite_f16_inf.tflite` + model phát hiện người) | AAR 5,2 MB | `mlkit` |
| ML Kit Pose Detection accurate (`pose-detection-accurate`, model `pose_landmark_detector_full_f16_inf.tflite` 6,4 MB) | AAR 8,6 MB | `mlkit-accurate` |
| MediaPipe Tasks Vision 0.10.32 (`tasks-vision`, thư viện JNI cho mọi ABI) | AAR 19,7 MB | `mp-*` |
| `pose_landmarker_lite.task`, `pose_landmarker_full.task` | 5,8 MB + 9,4 MB | `mp-lite*`, `mp-full*` |

APK arm64 tăng từ 69,4 MB lên 94,0 MB ở R07. ADR-0006 vòng 2 (R08) chốt **`mlkit`**: mọi ứng viên MediaPipe trượt rõ C3
trên OPPO A38. Người dùng không bao giờ cần ba thành phần còn lại.

## Lựa chọn

1. **Xoá hẳn** mã MediaPipe, ML Kit accurate và các ứng viên khỏi repo. Gọn nhất, nhưng mất khả năng đo lại khi có máy
   nhanh hơn hoặc model mới (ADR-0006 đã phải mở lại một lần), và mất bằng chứng tái lập của R07–R08.
2. **Giữ mã nguồn, chỉ đóng gói khi được yêu cầu** bằng một cờ Gradle; bản mặc định (bản phát hành, bản CI, bản phòng
   thử khi chỉ đo `mlkit`) chỉ có ML Kit nhanh.
3. Tách thành module tải động (Play Feature Delivery). Không hợp: app phát hành dạng APK cài một lần (M6-6), không qua
   Play, và phức tạp hơn nhiều so với nhu cầu.

## Quyết định

Chọn **2**.

- Cờ `-PgfeDetectors=mlkit|all` trong `android/build.gradle`, mặc định **`mlkit`**:
  - `mlkit`: chỉ phụ thuộc `pose-detection`; không có `pose-detection-accurate`, `tasks-vision`, không tải model `.task`.
    Thư mục nguồn `android/src/mlkitOnly/java` chứa bản thay thế của `MediaPipePose` và `ExtraDetectors`: tạo chúng
    luôn ném lỗi rõ ràng ("pose model … is not in this build"), nên `initialize()`/`openReplay()` bị từ chối chứ không
    crash.
  - `all`: thêm hai thư viện, tải hai model (kiểm sha256 như R07), dùng `android/src/allDetectors/java` (bản thật).
  - Mã dùng chung (`android/src/main`) không nhắc tới kiểu nào của MediaPipe hay ML Kit accurate; chế độ chạy dùng enum
    riêng `MediaPipeMode`.
- Nitro: thêm `availableModels(): PoseModel[]` (Android: theo bản build; iOS: `['fast']`). Không đổi tên module hay
  package (luật 12). Màn Thử nghiệm chỉ cho chọn ứng viên có trong bản build; cài đặt cũ trỏ tới ứng viên không có thì
  dùng mặc định (`usableDetector`).
- Phòng thử chọn bản build theo kế hoạch đo (`replay.ts gradle-detectors`): `device.yml` theo `replay-clips.json`
  `detectors`, `test-lab.yml` theo stage. Chỉ đo `mlkit` thì dùng đúng bản phát hành; muốn đo lại ứng viên khác chỉ cần
  thêm nó vào danh sách, workflow tự build `all`.
- CI (`build-android`) chạy `tools/device/check-slim-apk.sh`: in dung lượng APK và **đỏ** nếu APK có thư viện/lớp
  MediaPipe, file `.task`, hay model ML Kit accurate.

## Hệ quả

- APK phát hành nhỏ hơn: `build-android` (arm64, run CI 47660806094, commit `f3952dd`) cho **63 079 832 byte (63,1 MB,
  60,2 MiB)**, so với 94,0 MB ở R07. Trong APK chỉ còn hai model ML Kit nhanh
  (`assets/mlkit_pose/pose_landmark_detector_lite_f16_inf.tflite`, `pose_person_detector_f16.tflite`); không có thư viện
  JNI, lớp hay model `.task` của MediaPipe Tasks. ML Kit nhanh tự mang file phiên bản `mediapipe-internal.properties`
  (không có mã), nên `check-slim-apk.sh` chỉ chặn MediaPipe **Tasks**.
- `device-smoke` bỏ luồng Maestro `gpu-fallback.yaml` (bản phát hành không còn ứng viên GPU). Việc rơi về CPU vẫn còn
  trong mã của bản `all`.
- `device-replay` chỉ phát lại `mlkit` (1/3 thời gian của R07–R08). Bảng so sánh nhiều bộ nhận dạng chỉ có khi thêm ứng
  viên vào `detectors`.
- Công tắc "ML Kit chính xác cao" không còn trong bản phát hành.
- License: MediaPipe và hai model `.task` (Apache-2.0) không còn trong APK mặc định; NOTICE và
  `docs/ASSET_LICENSES.md` ghi rõ chúng chỉ có trong bản `-PgfeDetectors=all`. ML Kit giữ điều khoản Google APIs như
  trước.
- Fixture landmark `*.mp-lite|mp-full.landmarks.json.gz` đã commit giữ nguyên (dùng cho kiểm tra tương đương và đối
  chiếu); fixture `*.mlkit.landmarks.json.gz` cập nhật bởi `device-replay` như trước.

## R10 — bản phát hành chỉ mang MediaPipe full

Bối cảnh: ADR-0006 vòng 3 (R09) chọn `mp-full` làm bộ nhận dạng chung và đưa ML Kit ra khỏi chuỗi; vòng 4 (R10, mục 4)
rút chuỗi Android còn `mp-full-gpu` → `mp-full` (CPU) → chế độ hẹn giờ, `mp-lite` và `mlkit` giữ sau cờ build. Cơ chế cờ
của quyết định trên (lựa chọn 2) giữ nguyên; chỉ đổi **nội dung** bản mặc định.

- Cờ `-PgfeDetectors=mpfull|all`, mặc định **`mpfull`** (giá trị `mlkit` bỏ):
  - `mpfull`: phụ thuộc `tasks-vision` 0.10.32, tải **một** model `pose_landmarker_full.task` (sha256 như trước). Không có
    `pose-detection`, `pose-detection-accurate`, model lite. Thư mục nguồn `android/src/mpFullOnly/java` (đổi tên từ
    `mlkitOnly`) chứa bản thay thế của `MlKitPose` (lớp mới bọc ML Kit, tạo là ném lỗi "pose model … is not in this
    build") và `ExtraDetectors` (`models = [MPFULL]`).
  - `all`: thêm hai thư viện ML Kit và model lite; `android/src/allDetectors/java` có `MlKitPose` thật.
  - `MediaPipePose` chuyển vào `android/src/main` (cả hai bản đều có MediaPipe). Nó từ chối model bản build không mang
    (lite trong bản `mpfull`) **trước khi** tạo luồng hay tài nguyên nào.
  - Mã dùng chung không import `com.google.mlkit` hay `com.google.android.gms` (test `tools/device/__tests__/slimApk.test.ts`).
- App: `DEFAULT_DETECTOR = 'mp-full-gpu'` (`example/src/detectors.ts`). Rơi GPU → CPU đã có trong `MediaPipePose` từ R08
  (ghi `GFE_DIAG`). Chế độ hẹn giờ và bộ điều khiển runtime chọn mắt xích theo f_op **chưa làm** (ngoài phạm vi R10). Cài
  đặt cũ trỏ tới `mlkit`/`mp-lite` rơi về mặc định (`usableDetector`).
- Manifest thư viện: `<uses-native-library android:name="libOpenCL.so" android:required="false"/>` (từ Android 12 app chỉ
  thấy thư viện native công khai của nhà sản xuất khi khai báo; không bắt buộc, máy không có OpenCL dùng CPU).
- Phòng thử: `replay.ts gradle-detectors` trả `mpfull` khi mọi id là `mp-full`, `mp-full-gpu` hoặc `mp-full-r07`, nên
  `device-replay` (đo `mp-full`) build đúng bản phát hành. Stage Test Lab `final` (chỉ chạy một lần trước M6-6) đổi sang
  hai mắt xích `mp-full-gpu`, `mp-full`.
- CI: `check-slim-apk.sh` **đỏ** khi APK thiếu `assets/gfe_models/pose_landmarker_full.task` hoặc
  `lib/*/libmediapipe_tasks_vision_jni.so`, hay có model lite, model ML Kit (`mlkit_pose/`) hoặc lớp
  `com/google/mlkit/vision/pose`. Job `dev-gates` của `mp-lite` bỏ (`mediapipe` giữ làm tham chiếu, hồ sơ `apple-vision`
  giữ).
- Hệ quả: APK phát hành mang thư viện JNI MediaPipe (mọi ABI trong AAR, build CI chỉ arm64) và model full 9,4 MB thay cho
  ML Kit; dung lượng mới ghi ở round log R10 từ `build-android`. NOTICE và `docs/ASSET_LICENSES.md` cập nhật. Luồng Maestro
  `gpu-fallback.yaml` không đưa lại: `device-smoke` chạy mặc định `mp-full-gpu`, việc rơi về CPU trên trình giả lập (nếu
  có) hiện trong logcat `GFE_DIAG`.

## Nguồn

- Android Gradle Plugin, source sets: https://developer.android.com/build/build-variants#sourcesets
- ML Kit Pose Detection (Android, base và accurate là hai thư viện riêng):
  https://developers.google.com/ml-kit/vision/pose-detection/android
- MediaPipe Pose Landmarker (Android): https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/android
- `<uses-native-library>`: https://developer.android.com/guide/topics/manifest/uses-native-library-element
