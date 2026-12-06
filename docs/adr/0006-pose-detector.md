# ADR-0006: Chọn bộ nhận dạng tư thế của app — ML Kit hay MediaPipe Pose Landmarker

- Trạng thái: **Tiêu chí** viết và commit ở R07 bước a, **trước khi đo**. "Kết quả đo" và "Quyết định" điền ở R07
  bước d (chọn **tạm** `mp-full`, chờ xác nhận máy thật); phần tiêu chí không sửa sau khi thấy số. Chờ QC duyệt.
- Liên quan: MILESTONES M1-6, M1-7, M1-9 (sửa ở QC-R06), mục "Đóng M1", MT-7; QC-R06 ("Phân tích của QC" 1–3,
  "Quyết định PM" 1–2); ADR-0003 (TS core trên JS thread), ADR-0005 (phòng thử, phát lại); CLAUDE.md luật 5 (riêng tư),
  luật 7 (một nguồn sự thật).
- Chỉ dùng tài liệu chính thức (nguồn ở cuối).

## Bối cảnh

- Fixture và thước đo eval Node dùng landmark của **MediaPipe Pose Landmarker** (Python, model `pose_landmarker_full`,
  chế độ VIDEO). App Android chạy **ML Kit Pose Detection**. R06: cùng engine, cùng clip, MediaPipe đạt M1-6 dev
  (92%), ML Kit không đạt (77%, precision lỗi 52% so với 89%) vì điểm hông của ML Kit lệch có hệ thống.
- Theo tài liệu chính thức: ML Kit Pose Detection là **beta**, bản Android mới nhất `18.0.0-beta5` (07/08/2024), không
  được cập nhật trong các bản phát hành sau; ML Kit có thể chạy CPU ở các lần gọi đầu rồi mới chuyển sang cấu hình
  phần cứng tốt nhất. MediaPipe Pose Landmarker có cho Android, iOS, Web, Python; chế độ VIDEO "processes every frame in
  order and never drops frames", chế độ LIVE_STREAM "drops incoming frames when busy".

## Ứng viên

| Mã | Thư viện | Model | Cấu hình |
|---|---|---|---|
| `mlkit` | `com.google.mlkit:pose-detection:18.0.0-beta5` (bản base, như app hiện tại) | model base có sẵn trong SDK | `STREAM_MODE`; phát lại giữ chuỗi đầu vào của R06 (MediaImage → NV21 → Bitmap) |
| `mp-lite` | `com.google.mediapipe:tasks-vision:0.10.32` | `pose_landmarker_lite.task` float16, bản 1 | xem "Giao thức đo" |
| `mp-full` | `com.google.mediapipe:tasks-vision:0.10.32` | `pose_landmarker_full.task` float16, bản 1 (**cùng file** với fixture, cùng sha256) | xem "Giao thức đo" |

Không đưa model `heavy` và ML Kit `accurate` vào so sánh: prompt R07 chỉ định ba ứng viên trên; ML Kit accurate vẫn là
tuỳ chọn có sẵn trong màn Thử nghiệm.

**Vì sao `tasks-vision` 0.10.32, không phải bản mới nhất 1.3.0 (03/12/2026):** 0.10.32 là cùng đợt phát hành MediaPipe
với bản Python dùng để trích 31 fixture đầu (67 fixture sau dùng Python 1.3.0; model là cùng một file, sha256
`5134a3aa…11b1`). Bản Android 1.3.0 kéo thêm `com.google.ai.edge.litertlm:litertlm-android` (bộ chạy LLM, AAR ~21 MB)
và `tasks-core` ~34 MB; 0.10.32 chỉ có thư viện vision (~10 MB `.so` cho arm64). Nâng bản là việc riêng, có đo lại.

## Giao thức đo (cố định trước khi đo)

- **Cùng bộ clip:** toàn bộ dev của phát lại R06 (`tools/device/replay-clips.json`: 98 clip, 118 lượt, clip cắt 640 px).
  Không có holdout. Luật dữ liệu dành riêng cho holdout v3 giữ nguyên.
- **Cùng engine và content:** đo trên một commit, trước bước tinh chỉnh e của R07. Engine hiện được chỉnh trên landmark
  MediaPipe full; đây là thiên lệch có chủ đích (một nguồn sự thật), ghi rõ ở đây chứ không giấu.
- **3 lần chạy mỗi lượt cho mỗi ứng viên**, chấm bằng cùng `scoreClip` với `eval:fixtures`; mỗi lượt lấy lần chạy trung vị
  (như R06).
- **MediaPipe trên máy:**
  - Một `PoseLandmarker` cho camera ở `RunningMode.LIVE_STREAM` (`detectAsync`, kết quả qua `resultListener`); một
    `PoseLandmarker` riêng cho phát lại ở `RunningMode.VIDEO` (`detectForVideo`, timestamp = thời điểm khung trong video).
  - `numPoses` 1; `minPoseDetectionConfidence`, `minPosePresenceConfidence`, `minTrackingConfidence` 0,5 (mặc định, giống
    lúc trích fixture); không xuất mặt nạ phân đoạn; delegate **CPU** (emulator không có GPU thật; GPU đo ở Test Lab).
  - Đầu vào: khung YUV_420_888 (camera và phát lại) → Bitmap ARGB_8888 bằng cùng một hàm (`YuvToArgb`), **xoay ngay
    trong bước chuyển** nên MediaPipe nhận ảnh đã dựng thẳng → `BitmapImageBuilder`. (Sửa trước khi đo: bản đầu ghi
    `ImageProcessingOptions.rotationDegrees`; xoay trong bước chuyển cho cùng kết quả mà không cần một lần xoay nữa trong
    MediaPipe, và toạ độ ra theo ảnh dựng thẳng giống ML Kit. Không đổi tiêu chí nào.)
  - Thời gian suy luận báo cáo (`inferenceMs`) của MediaPipe **gồm cả bước chuyển YUV→ARGB**, vì ML Kit cũng chuyển ảnh
    bên trong `process()`.
  - Landmark: `x`, `y` chuẩn hoá theo ảnh đã xoay, `z`, `v` = `visibility`. 33 điểm, cùng chỉ số với fixture.
- **Model:** tải lúc build từ `storage.googleapis.com/mediapipe-models/...` bản `1`, kiểm sha256, không commit.

## Tiêu chí (theo thứ tự ưu tiên)

### C1 — Độ chính xác (dev, lần chạy trung vị)

Đo trên các lượt đúng góc máy (`camera.view`/`altViews`), như M1-6.

| Chỉ số | Định nghĩa |
|---|---|
| C1a | Số điều kiện **phần đếm của "Đóng M1"** đạt trên dev, trên 5: (1) nhóm lõi squat + push-up + plank gộp ≥ 90% clip đếm đúng tuyệt đối; (2–4) squat, push-up, plank: **từng bài** 0 rep ảo trên clip âm và tổng sai số ≤ 5%; (5) plank: sai số giữ ≤ 1,5 s |
| C1b | Số clip nhóm lõi đếm đúng tuyệt đối |
| C1c | Precision lỗi push-up: mọi lần một luật push-up **có giọng** phát ra (như M1-7) |
| C1d | Tổng sai số tuyệt đối của nhóm lõi (rep) |
| C1e | (báo cáo) M1-6 gộp mọi bài: clip đúng, tổng sai số, rep ảo |

Xếp hạng theo thứ tự từ điển: C1a cao hơn → C1b cao hơn → C1c cao hơn → C1d thấp hơn.

### C2 — Độ ổn định

- C2a: chênh (max − min) của C1b khi chấm riêng từng lần chạy trong 3 lần.
- C2b: số lượt có số rep khác nhau giữa 3 lần chạy.
- C2 dùng để định nghĩa **hoà** ở C1 (dưới đây) và được báo cáo; không tự loại ứng viên.

### C3 — Hiệu năng

- Emulator (phát lại, chỉ so tương đối): suy luận p50/p95 (trung vị của các lượt), fps phát lại; báo cáo tỉ lệ so với
  `mlkit`. **Điều kiện cần** trên emulator: suy luận p95 ≤ 80 ms và fps phát lại ≥ 15. Ứng viên không qua được ngay trên
  CPU x86 của runner thì gần như chắc chắn không qua trên máy tầm trung–thấp → **trượt C3**.
- Máy thật (Test Lab, nếu có secrets): ngưỡng MT-7 trên mọi máy thử — suy luận p95 ≤ 80 ms, fps phát hiện ≥ 15, độ trễ
  JS p95 ≤ 100 ms, 0 khung đứng > 700 ms, bộ nhớ tăng ≤ 30 MB sau 5 phút. Có số máy thật thì số máy thật quyết định C3.

### C4 — Chi phí và rủi ro (báo cáo; dùng khi hoà)

Dung lượng app tăng thêm (thư viện + model, arm64), license, tình trạng bảo trì (bản mới nhất, ngày), có cho iOS không,
**riêng tư** (thư viện có gửi dữ liệu sử dụng không, tắt bằng cách nào — luật 5).

## Luật chọn (cố định trước khi đo)

1. Loại các ứng viên trượt C3.
2. Trong các ứng viên còn lại, chọn ứng viên đứng đầu theo C1.
3. **Hoà** khi hai ứng viên có cùng C1a, |chênh C1b| ≤ max(1, C2a của ứng viên nào lớn hơn) và |chênh C1c| ≤ 10 điểm %.
   Khi hoà: ưu tiên ứng viên chạy được **cả Android và iOS và cùng họ model với fixture** (MediaPipe Pose Landmarker).
   Nếu vẫn hoà (lite với full): chọn ứng viên có suy luận p95 thấp hơn (C3), vì rủi ro lớn nhất còn lại là hiệu năng trên
   chip yếu (QC-R06 mục 3).
4. Nếu Test Lab còn `BLOCKED`: chọn **tạm** theo C1, C2 và C3 trên emulator, ghi "chờ xác nhận máy thật". Ứng viên không
   được chọn giữ code sau cờ build, chưa xoá.
5. Sau khi chọn: bước e của R07 (tinh chỉnh) chỉ chạy trên landmark của ứng viên đã chọn. Số cuối round lấy từ commit cuối
   cho cả ba ứng viên (để so sánh), nhưng quyết định chỉ dựa trên lần đo của giao thức trên.

## Kết quả đo

Đo theo giao thức trên ở commit `1827c6b` (run Device 47616858791, artifact `device-replay-9b85908…`: sha merge ref
của PR), trước mọi tinh chỉnh của bước e. 354 lượt (118 lượt × 3 ứng viên) × 3 lần chạy, lần nào cũng có báo cáo và
thấy người; không crash, không ANR. Bảng do `tools/device/replay.ts` in tự động (`adrScores`, `chooseDetector`).

### C1, C2, C3 (emulator)

| Ứng viên | C1a (lõi ≥90% · squat · push-up · plank · giữ) | C1b clip lõi đúng | C1c precision lỗi push-up | C1d sai số lõi | C1e mọi bài: clip đúng · sai số · rep ảo | C2a (C1b từng lần) | C2b | C3 suy luận p50 / p95 | C3 khung/s | C3 emulator |
|---|---|---|---|---|---|---|---|---|---|---|
| `mlkit` | 3/5 (✗ ✓ ✓ ✓ ✗) | 38/48 | 19/38 = 50% | 15/583 | 52/71 · 28/807 · 0 | 4 (41, 38, 37) | 17 | 11 / 14 ms (×1,00) | 74,2 (×1,00) | qua |
| `mp-lite` | 4/5 (✗ ✓ ✓ ✓ ✓) | 42/48 | 11/16 = 69% | 8/583 | 62/71 · 11/807 · 0 | 0 (42, 42, 42) | 0 | 20 / 23 ms (×1,68) | 43,1 (×0,58) | qua |
| `mp-full` | 4/5 (✗ ✓ ✓ ✓ ✓) | 43/48 | 17/18 = 94% | 6/583 | 64/71 · 8/807 · 0 | 0 (43, 43, 43) | 0 | 28 / 32 ms (×2,27) | 31,9 (×0,43) | qua |

- C1a ✗ đầu tiên: nhóm lõi gộp chưa tới 90% ở **cả ba** ứng viên (mp-full 43/48 = 89,6%, thiếu 1 clip). ✗ cuối của
  `mlkit`: sai số giữ plank lớn nhất 13,8 s (> 1,5 s).
- C2: hai ứng viên MediaPipe cho **cùng một kết quả** ở cả 3 lần chạy (chế độ VIDEO tất định); ML Kit lệch giữa các lần
  ở 17 lượt.
- C3 emulator: cả ba qua điều kiện cần (p95 ≤ 80 ms, ≥ 15 khung/s). Số đo là CPU x86 của runner, chạy song song 16
  emulator; chỉ dùng để so tương đối.
- C3 máy thật: **BLOCKED** — Test Lab chưa có secrets (`test-lab.yml`: `secrets-check` xanh, `test-lab` bị bỏ qua).

### M1-6 / M1-7 dev theo từng ứng viên (app, trung vị 3 lần; ngoặc là min–max)

| Ứng viên | Clip đếm đúng | Tổng sai số | Rep ảo / clip âm | Giữ lệch lớn nhất | M1-6 | Precision lỗi | Recall nhãn rõ | Nhãn nhẹ | M1-7 |
|---|---|---|---|---|---|---|---|---|---|
| Eval fixture (MediaPipe full, Python) | 65/71 = 92% | 7/807 = 0,9% | 0/28 | 0,3 s | đạt | 16/18 = 89% | 1/1 | 1/5 | đạt |
| `mlkit` | 52/71 = 73% (75–76%) | 28/807 = 3,5% | 0/28 | 13,8 s | chưa | 19/38 = 50% | 1/1 | 2/5 | chưa |
| `mp-lite` | 62/71 = 87% (87–87%) | 11/807 = 1,4% | 0/28 | 0,3 s | chưa | 11/16 = 69% | 1/1 | 1/5 | chưa |
| `mp-full` | 64/71 = 90% (90–90%) | 8/807 = 1,0% | 0/28 | 0,3 s | đạt | 17/18 = 94% | 1/1 | 1/5 | đạt |

### Nhiễu theo bộ nhận dạng (`yarn noise:fixtures --detector <id>`, p99 đỉnh–đỉnh trong 1 s lúc nghỉ)

| Bài · tín hiệu | MediaPipe (Python) | `mp-full` (app) | `mp-lite` (app) | `mlkit` (app) |
|---|---|---|---|---|
| squat side · knee (°) | 6,5 | 7,0 | 4,3 | 24,6 |
| squat front · hipHeight (rest) | 0,035 | 0,036 | 0,033 | 0,056 |
| push-up side · shoulderLift (rest) | 0,034 | 0,036 | 0,050 | 0,036 |
| lunge side · knee (°) | 9,9 | 14,8 | 19,7 | 17,3 |
| sit-up side · headHip (°) | 5,8 | 5,9 | 10,8 | 10,5 |
| sit-up side · hip (°) | 4,7 | 5,6 | 10,6 | 9,4 |
| lateral-raise front · armRaise (°) | 7,7 | 7,7 | 8,2 | 7,5 |

`mp-full` trên máy cho nhiễu gần như bằng fixture Python (cùng file model); chênh lớn nhất là lunge (14,8° so với 9,9°).

### C4 — chi phí và rủi ro

| | `mlkit` | `mp-lite` | `mp-full` |
|---|---|---|---|
| Dung lượng (APK arm64, số đo trên APK CI) | `libxeno_native.so` 10,3 MB + `assets/mlkit_pose` 12,3 MB (gồm cả bản accurate) | `libmediapipe_tasks_vision_jni.so` 10,3 MB + dex ~2,5 MB + model 5,8 MB | như lite, model 9,4 MB |
| APK arm64 cả gói | trước R07 (`f0c69d5`): 69,4 MB | sau R07 (`1827c6b`, đủ ba ứng viên): 94,0 MB (+24,5 MB) | |
| License | điều khoản ML Kit / Google APIs (miễn phí, không mã nguồn) | Apache-2.0 (thư viện và model; NOTICE, ASSET_LICENSES) | Apache-2.0 |
| Bảo trì | Pose Detection **beta**, bản cuối `18.0.0-beta5` (07/08/2024) | `tasks-vision` đang phát hành (bản mới nhất 1.3.0, 03/12/2026; app dùng 0.10.32) | như lite |
| iOS | có SDK (beta); app iOS hiện dùng Apple Vision | có SDK iOS chính thức | có SDK iOS chính thức |
| Cùng họ model với fixture | không | cùng họ, khác model | **cùng file model** (cùng sha256) |
| Riêng tư (luật 5) | ghi log qua `datatransport` | ghi log qua `datatransport` | như lite |

Riêng tư: cả hai thư viện kéo `com.google.android.datatransport`; manifest của app gỡ backend gửi đi (`cct`) và CI kiểm
APK bằng `tools/device/check-no-telemetry.sh` (`aapt2 dump xmltree`). Frame không rời máy ở cả ba ứng viên.

## Quyết định

**Chọn `mp-full` (MediaPipe Pose Landmarker, model full) làm bộ nhận dạng của app trên Android — TẠM, chờ xác nhận máy
thật** (luật chọn mục 4: Test Lab còn BLOCKED).

Áp luật đã commit:

1. Loại theo C3: không ứng viên nào trượt C3 trên emulator.
2. Đứng đầu C1: `mp-full` (C1a 4 = `mp-lite` 4 > `mlkit` 3; C1b 43 > 42).
3. Hoà? `mp-full` với `mp-lite`: cùng C1a, |chênh C1b| = 1 ≤ max(1, 0), nhưng |chênh C1c| = 94% − 69% = 25 điểm > 10
   → **không hoà**. Không cần dùng C4.
4. Test Lab BLOCKED → quyết định tạm. Khi có số máy thật: nếu `mp-full` trượt MT-7 trên máy thử, theo cùng luật thì
   chọn ứng viên kế tiếp qua C3 (`mp-lite`, C1a 4 > `mlkit` 3).

Hệ quả:

- Bản app mặc định dùng `mp-full` (`example/src/detectors.ts` `DEFAULT_DETECTOR`), cả camera (LIVE_STREAM) và phát
  lại (VIDEO). ML Kit và `mp-lite` giữ nguyên code, chọn được trong màn Thử nghiệm và bằng `-PgfePoseModels`; chưa xoá.
- Bước e (tinh chỉnh) của R07 chỉ dùng landmark `mp-full` trên máy (`fixtures/**/<id>.mp-full.landmarks.json.gz`).
  Số cuối round lấy từ commit cuối cho cả ba ứng viên để so sánh, nhưng quyết định chỉ dựa trên lần đo trên.
- iOS: MediaPipe Pose Landmarker có SDK iOS; app iOS hiện dùng Apple Vision. Chuyển iOS sang MediaPipe là việc riêng,
  có ADR/đo riêng; chưa làm ở R07.
- Rủi ro còn lại: `mp-full` chậm hơn ML Kit ×2,3 trên emulator. Đây là rủi ro lớn nhất cho máy tầm trung–thấp (QC-R06
  mục 3); cần Test Lab (MT-5, MT-7) trước khi bỏ chữ "tạm".
- Khi quyết định thành chính thức: cân nhắc bỏ ML Kit và model không dùng khỏi APK (tiết kiệm ~22 MB ML Kit + 5,8 MB
  lite), bằng ADR riêng.

## Nguồn (tài liệu chính thức)

- MediaPipe Pose Landmarker — tổng quan, Android, iOS:
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/android ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/ios
- ML Kit Pose Detection (Android): https://developers.google.com/ml-kit/vision/pose-detection/android
- ML Kit release notes: https://developers.google.com/ml-kit/release-notes
- Phiên bản `tasks-vision`: Google Maven, `com/google/mediapipe/tasks-vision/maven-metadata.xml` (dl.google.com).
