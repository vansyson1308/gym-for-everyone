# ADR-0006: Chọn bộ nhận dạng tư thế của app — ML Kit hay MediaPipe Pose Landmarker

- Trạng thái: **Vòng 1 (R07)**: tiêu chí commit trước khi đo; chọn **tạm** `mp-full`. QC-R07 mở lại ADR vì số máy
  thật: `mp-full` trượt MT-7 (6,9–8 khung/s, p95 187–263 ms). **Vòng 2 (R08)**: tiêu chí ở mục "Vòng 2", viết và commit
  trước khi đo; vòng 2 chốt `mlkit`. **Vòng 3 (R09, mục "Vòng 3") thay quyết định vòng 2**: QC-R08 cho thấy
  `mlkit` sinh rep ảo và lệch giữ 13,8 s ở đúng tốc độ khung máy thật đưa ra, và ngưỡng C3 cũ không gắn với độ chính
  xác. Vòng 3 chọn **`mp-full`** cho cả hai nền tảng, kèm chuỗi dự phòng; **chốt có điều kiện, xác nhận ở lần chạy máy
  thật cuối** (trước M6-6). Tiêu chí vòng 3 viết và commit ở R09 bước a, **trước mọi số đo của R09**. **Vòng 4 (R10,
  mục "Vòng 4")**: G2 siết, cổng G6 (phát lại bỏ khung thật), chuỗi dự phòng rút gọn `mp-full` GPU → CPU → hẹn giờ;
  viết trước mọi số đo của R10.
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

## Vòng 2 (R08) — tốc độ trên máy thật

Viết và commit ở R08 bước d, **trước mọi lần đo của vòng 2**. Lý do mở lại: QC-R07 (run 47639604851) đo trên OPPO A79 5G
và OPPO A38: `mp-full` camera 8,0 / 6,9 khung/s, suy luận p50/p95 116/187 và 142/210 ms; phát lại `mp-lite` chỉ nhanh hơn
`mp-full` 10–15 %; `mlkit` 18–39 khung/s, p95 30–74 ms. Emulator nhanh hơn máy thật khoảng 7 lần nên C3 emulator của
vòng 1 không đủ để chọn.

### Ứng viên vòng 2

| Mã | Model | Delegate | Bộ chuyển ảnh YUV → ARGB | Vai trò |
|---|---|---|---|---|
| `mlkit` | ML Kit base | (SDK tự chọn) | trong SDK | ứng viên, phương án rơi về |
| `mp-lite` | lite | CPU | `bulk` (R08) | ứng viên: CPU đã tối ưu đường ống |
| `mp-full` | full | CPU | `bulk` (R08) | ứng viên: CPU đã tối ưu đường ống |
| `mp-lite-gpu` | lite | GPU (`BaseOptions.Delegate.GPU`) | `bulk` | ứng viên |
| `mp-full-gpu` | full | GPU | `bulk` | ứng viên |
| `mp-lite-r07`, `mp-full-r07` | lite, full | CPU | `perPixel` (vòng lặp của R07) | **chỉ chẩn đoán**: đo phần tiết kiệm của bộ chuyển mới, không phải ứng viên |

- `bulk` và `perPixel` cho **cùng điểm ảnh** (cùng công thức BT.601, cùng phép xoay); `bulk` chép cả plane một lần thay
  vì gọi `ByteBuffer.get` 3 lần mỗi điểm ảnh, xoay bằng một vòng lặp riêng và dùng lại bitmap. Vì vậy `mp-lite` và
  `mp-full` vòng 2 phải cho landmark và số rep **giống hệt** vòng 1 trên emulator (kiểm ở `device-replay`).
- GPU: tạo `PoseLandmarker` với `Delegate.GPU` trên chính luồng gửi khung (theo mẫu chính thức). Tạo hoặc chạy lỗi thì
  tự rơi về CPU cùng model, ghi `GFE_DIAG` `gpu-fallback` và trường `fallback` trong `GFE_PERF`; app không crash.
- Cùng hợp đồng `PoseFrame`; chọn bằng `example/src/detectors.ts` (màn Thử nghiệm, manifest phát lại, `loop.json`).

### Giao thức đo vòng 2

- **C1, C2 (emulator)**: như vòng 1 (toàn bộ dev, 3 lần chạy, lần trung vị, cùng `scoreClip`), cho `mlkit`, `mp-lite`,
  `mp-full` ở commit đo. Không holdout.
- **C1, C2 của ứng viên GPU**: emulator không chạy được GPU delegate (tài liệu chính thức: "emulator chỉ dùng được cho
  task không dùng GPU delegate"), nên ứng viên GPU **mượn C1, C2 của bản CPU cùng model** (`mp-full-gpu` ← `mp-full`)
  khi qua **kiểm tra tương đương GPU** trên **cả hai** máy thật, ở mọi clip của bộ máy thật mà nó phát lại ở bước
  "chốt":
  1. không rơi về CPU (`fallback` rỗng);
  2. landmark so với fixture emulator của bản CPU (`fixtures/<bài>/<clip>.<mp-lite|mp-full>.landmarks.json.gz`), khớp
     khung theo thời gian, 12 khớp vai–khuỷu–cổ tay–hông–gối–cổ chân thấy được (v ≥ 0,5) ở cả hai bên: lệch trung bình
     mỗi khung có **trung vị ≤ 0,01 và p95 ≤ 0,03** (đơn vị toạ độ chuẩn hoá), số khung lệch có/không người **≤ 2 %**
     (`landmarkDrift` trong `tools/device/testLabLib.ts`);
  3. số rep mỗi clip **bằng** số rep của bản CPU trên emulator (lần trung vị, cùng commit).

  Không qua thì C1 của ứng viên GPU là "chưa xác minh" và ứng viên **không được chọn** ở vòng 2.
- **C3 (máy thật, Test Lab)**: hai máy mặc định `model=OP573DL1,version=34` (OPPO A79 5G) và `model=OP5759L1,version=34`
  (OPPO A38). Mỗi lần chạy là **một** execution mỗi máy, gộp kịch bản 1 (camera) và 2 (phát lại).
  - Camera: mỗi ứng viên một đoạn camera trong `loop.json`, màn camera demo, bài squat.
  - Phát lại: bộ clip máy thật trong `tools/device/replay-clips.json` `testLab.clips` (Mendeley dev + DVIDS: squat,
    push-up có 1 clip lỗi hông, plank; không MM-Fit), chế độ VIDEO, mọi khung.
  - Hai bước, tiết kiệm hạn mức (5 lượt máy thật/ngày):
    - **Lọc** (`screen`, 1 lần chạy = 2 lượt): mọi ứng viên 60 s camera + phát lại 1 clip push-up; cả 2 ứng viên chẩn
      đoán `-r07`. Ứng viên **trượt rõ** trên ít nhất một máy (camera hoặc phát lại: < 12 khung/s, hoặc p95 > 96 ms,
      tức lệch ngưỡng quá 20 %, hoặc có khung đứng > 700 ms, hoặc GPU rơi về CPU) bị loại ở C3, không vào bước chốt.
    - **Chốt** (`final`, 1 lần chạy = 2 lượt): mọi ứng viên không trượt rõ, luôn gồm `mlkit`; **300 s camera** mỗi ứng
      viên + phát lại toàn bộ bộ clip máy thật. Danh sách `final` cập nhật bằng một commit sau bước lọc, theo đúng luật
      này. Nếu ước lượng thời gian (`estimateMinutes` với tốc độ đo ở bước lọc) vượt 45 phút thì tách thành hai lần
      chạy.
  - **Chỉ bước chốt cho được kết quả "đạt C3".**
- `inferenceMs` của MediaPipe vẫn **gồm cả bước chuyển ảnh** (như vòng 1, vì ML Kit cũng chuyển ảnh trong `process()`);
  thời gian từng bước (chuyển, xoay, bitmap, `MPImage`, suy luận, hậu xử lý) ghi riêng trong `GFE_PERF` để giải thích.
- Ghi chú: camera Test Lab có thể không thấy người (máy đặt trên giá). Khi không có người, MediaPipe chỉ chạy model phát
  hiện, không chạy model landmark, nên số camera có thể lạc quan; vì vậy **phát lại (có người) cũng phải đạt**.

### Tiêu chí vòng 2

- **C1, C2, C4 và luật chọn: giữ nguyên như vòng 1**, cộng thêm luật C1 của ứng viên GPU ở trên.
- **C3 chỉ tính trên máy thật**, trên **mỗi** máy trong hai máy, ở bước chốt:
  - Camera 300 s: khung phát hiện/giây (trung vị theo từng giây, bỏ giây đầu) **≥ 15**, suy luận p95 **≤ 80 ms**, **0**
    khung đứng > 700 ms, không rơi về CPU.
  - Phát lại: **mọi clip** của bộ máy thật đều có khung phát hiện/giây ≥ 15, suy luận p95 ≤ 80 ms, 0 khung > 700 ms,
    không rơi về CPU.
  - Đạt C3 = đạt cả camera và phát lại trên cả hai máy. Độ trễ JS p95, bộ nhớ (MT-7) được báo cáo, không thuộc C3 vòng 2.
- **C3 emulator chỉ còn để báo cáo**: QC-R07 cho thấy emulator nhanh hơn máy thật khoảng 7 lần, nên qua ngưỡng trên
  emulator không nói lên được gì về máy tầm thấp–trung.

### Luật chọn vòng 2

1. Loại ứng viên trượt C3 (máy thật) và ứng viên GPU có C1 "chưa xác minh".
2. Trong các ứng viên còn lại, chọn theo C1 rồi luật hoà của vòng 1 (mục "Luật chọn" 2–3).
3. **Không ứng viên MediaPipe nào qua C3 → chốt `mlkit`**, kể cả khi `mlkit` cũng trượt một phần C3 (khi đó ghi rõ
   MT-7 trượt ở đâu).
4. Không còn quyết định "tạm" theo emulator: nếu hết hạn mức Test Lab trước bước chốt thì quyết định để ngỏ, chờ ngày
   sau, ghi rõ trong round log.
5. Quyết định chốt bỏ chữ "tạm"; `DEFAULT_DETECTOR` đổi theo; một ADR nhỏ quyết định gỡ các ứng viên không dùng khỏi APK.

### Kết quả vòng 2

**Bước lọc trên máy thật** (Test Lab, run `47655269478`, commit `3fcaeaa`, chỉ OPPO A38 `OP5759L1`, 1 lượt; QC đã dùng
4 lượt cùng ngày nên không chạy được máy thứ hai). Camera 60 s mỗi ứng viên (squat, máy đặt trên giá, có thể không thấy
người); phát lại `pushup-mendeley-s002-bad-side` (476 khung).

| Ứng viên | Camera: phát hiện/s | Camera: suy luận p50 / p95 ms | Camera: khung > 700 ms | Phát lại: khung/s | Phát lại: p95 ms | Phát lại: khung > 700 ms | Rơi về CPU | Bước lọc |
|---|---|---|---|---|---|---|---|---|
| `mlkit` | 10,9 | 57 / 157 | 2 | 30,3 | 32 | 0 | — | (luôn vào bước chốt) |
| `mp-lite` | 5,9 | 136 / 223 | 0 | 6,6 | 211 | 1 | — | trượt rõ |
| `mp-full` | 7,9 | 117 / 168 | 0 | 5,5 | 250 | 1 | — | trượt rõ |
| `mp-lite-gpu` | 10,9 | 79 / 113 | 0 | 9,8 | 106 | 1 | không | trượt rõ |
| `mp-full-gpu` | 10,9 | 80 / 110 | 0 | 9,0 | 110 | 1 | không | trượt rõ |
| `mp-full-r07` (chẩn đoán) | 5,9 | 153 / 201 | 0 | 4,3 | 299 | 1 | — | — |
| `mp-lite-r07` (chẩn đoán) | không đo | — | — | 5,2 | 252 | 1 | — | — |

Tách thời gian từng bước (p50 ms, máy A38): bộ chuyển `bulk` mới tốn 9–11 ms/khung (camera) so với 37 ms (camera) và
51–53 ms (phát lại) của bộ chuyển R07, tức tiết kiệm khoảng 30–40 ms/khung. Phần còn lại gần như toàn bộ là suy luận của
model: CPU 103–121 ms (camera) và 124–156 ms (phát lại); GPU khoảng 60 ms. Các bước xoay, tạo bitmap, `MPImage` và hậu
xử lý đều dưới 2 ms. Vì vậy `lite` chỉ nhanh hơn `full` khoảng 10–20 %: chi phí nằm ở suy luận (và bước chuyển ảnh ở
R07), không ở kích thước model. GPU giảm suy luận khoảng một nửa nhưng vẫn không đạt ngưỡng 80 ms p95 và 15 khung/s.

Kiểm tra tương đương GPU (cùng run): `mp-lite-gpu` lệch trung vị / p95 = 0,0056 / 0,0213, `mp-full-gpu` 0,0037 / 0,0172,
0 khung lệch có/không người, không rơi về CPU, nghĩa là đạt trên A38. Không dùng tới vì cả hai đã trượt rõ C3.

Ghi chú về camera: cả `mlkit` lẫn hai bản GPU đều dừng ở 10,9 khung/s, dù camera được yêu cầu dải [30, 30] fps (logcat:
`fpsRange=[30, 30]`). Số khung vào bộ xử lý bằng số khung phát hiện (bỏ 0–3 khung), nên giới hạn nhiều khả năng nằm ở đường
xử lý (khung camera được giữ tới khi phát hiện xong mới trả lại, `frame.dispose()` sau `detect`), chưa phải ở camera;
chưa có phép đo tách riêng để khẳng định. Phát lại không có giới hạn này (ML Kit
30,3 khung/s). Mỗi lần phát lại MediaPipe có đúng 1 khung > 700 ms: khung đầu, gồm cả thời gian tạo model (GPU 8,1–8,6 s,
CPU 0,8–1,2 s).

**C1, C2 (emulator, toàn bộ dev)**: xem bảng do `device-replay` sinh ra cho commit đo, ghi trong `docs/rounds/R08.md`.
Không cần cho quyết định vì không ứng viên MediaPipe nào còn lại sau C3.

**Bước chốt** (`final`, chỉ `mlkit`, 300 s camera + toàn bộ bộ clip máy thật trên cả hai máy): báo cáo C3/MT-7 của
`mlkit`, không đổi quyết định. Số liệu và số lượt Test Lab đã dùng ghi trong round log.

### Quyết định vòng 2

**Chốt `mlkit` (ML Kit Pose Detection base, chế độ stream). Bỏ chữ "tạm".**

1. Luật chọn vòng 2, mục 1: mọi ứng viên MediaPipe (`mp-lite`, `mp-full`, `mp-lite-gpu`, `mp-full-gpu`) trượt rõ C3 ở
   bước lọc trên OPPO A38 (khung/s < 12 hoặc p95 > 96 ms, ở cả camera và phát lại), nên bị loại. Theo giao thức, trượt
   rõ trên một máy là đủ để loại, không cần máy thứ hai.
2. Luật chọn vòng 2, mục 3: không ứng viên MediaPipe nào qua C3, nên chốt `mlkit`. Quyết định này không phụ thuộc kết quả
   C3 của chính `mlkit`, nên mục 4 (để ngỏ khi hết hạn mức) không áp dụng: phần đã có là số máy thật.
3. `mlkit` cũng chưa đạt C3 trên A38 ở bước lọc (camera 10,9 khung/s, p95 157 ms, 2 khung đứng). MT-7 vì vậy chưa đạt:
   số 300 s trên hai máy của bước chốt ghi trong round log R08. Hướng xử lý (round sau, cần đo): trả khung camera ngay
   sau khi chép dữ liệu thay vì giữ tới hết suy luận, xem lại khoảng đứng lúc khởi động.
4. `DEFAULT_DETECTOR = 'mlkit'` trong `example/src/detectors.ts`. Các ứng viên khác ra khỏi APK theo ADR-0007
   (`docs/adr/0007-slim-apk.md`); mã nguồn giữ lại sau cờ `-PgfeDetectors=all` để có thể đo lại.

## Vòng 3 (R09) — một họ model cho cả hai nền tảng, chuỗi dự phòng, vùng hỗ trợ đo được

Viết và commit ở R09 bước a, **trước mọi số đo của R09**. Phần "Kết quả vòng 3" điền sau khi đo; tiêu chí, lưới mô
phỏng, giá trị L, seed và cách tính f_min không sửa sau khi thấy số.

### Bối cảnh vòng 3

- QC-R08 lấy mẫu thưa landmark xuống tốc độ máy thật đưa ra (A38 ~10,9 khung/s). Ở mức đó `mlkit` chỉ đạt 38–40/48
  clip lõi và sinh 3 rep ảo trên `neg-mmfit-w16-rest1`. Bản export đã commit còn lệch giữ plank 13,8 s. Lựa chọn của
  vòng 2 dựa trên tốc độ phát lại mà điện thoại không đạt được.
- Ngưỡng C3 vòng 1–2 (≥ 15 khung/s, suy luận p95 ≤ 80 ms) do PM đặt tay, không gắn với độ chính xác (QC-R08 "Quyết định
  PM" mục 2). C3 vòng 3 lấy từ MT-7 mới.
- QC-R08 "Bổ sung sau phản biện": anh Sơn yêu cầu tính cho mọi máy Android và iOS, không chỉ hai máy OPPO. Nguyên tắc
  mới là "vùng hỗ trợ đo được": định nghĩa vùng bằng thông số đo được (khung/s thật f_op, nhiễu landmark, bộ khớp của
  nguồn), chứng minh độ chính xác trong cả vùng bằng mô phỏng có kiểm soát (G1–G5), để app tự đo trên máy người dùng và
  chọn chế độ. Ra ngoài vùng thì chuyển chế độ an toàn, không đếm sai.

### Quyết định vòng 3

1. **`mp-full` (MediaPipe Pose Landmarker full, cùng file `.task` với fixture, sha256 `5134a3aa…11b1`) là bộ nhận dạng
   chung cho Android và iOS.** iOS chuyển từ Apple Vision sang MediaPipe theo ADR-0008 (đề xuất, spike ở R10).
2. **Chuỗi dự phòng Android:** GPU (`mp-full-gpu`) → CPU full (`mp-full`) → CPU lite (`mp-lite`) → **chế độ hẹn giờ**
   (HLV đếm theo nhịp và thời gian, không chấm rep, nói rõ cho người tập). iOS: MediaPipe full (GPU Metal hoặc CPU,
   ADR-0008) → Apple Vision (bảng khớp riêng, R09 bước c) → chế độ hẹn giờ.
3. **ML Kit ra khỏi chuỗi** (QC-R08 "Bổ sung" mục 2): rep ảo ở 10 khung/s, nhiễu cao hơn `mp-full` ~1,5 lần, plank lệch
   13,8 s. Không đo lại ở R09. Code và landmark export giữ lại để tham chiếu; gỡ khỏi bản phát hành ở R10.
4. **Luật cho mọi mắt xích** (cả mắt xích đầu):
   - Mắt xích chỉ được dùng khi **tự đạt G2 và G5** với **hồ sơ nhiễu riêng** của nó (landmark export của chính nó, mục
     "Hồ sơ của từng mắt xích"), và chỉ khi **f_op của nó trên máy đang chạy ≥ f_min**.
   - Mắt xích trượt **G3** (precision lỗi push-up < 80%) vẫn dùng được để đếm, nhưng **tắt mọi luật lỗi form có giọng**
     (chỉ đếm rep). Ví dụ: `mp-lite` có precision push-up 69% ở R07.
   - Không mắt xích nào đạt điều kiện → chế độ hẹn giờ.
   - Chỉ đổi mắt xích **giữa hai hiệp**, có độ trễ chống dao động (bộ điều khiển runtime, R10).
5. **Chốt có điều kiện, xác nhận ở lần chạy máy thật cuối** (trước M6-6, ma trận MT-11). Căn cứ đến lúc đó: số máy thật
   R08 (A38 `mp-full-gpu` suy luận p50 59 ms, p95 88 ms), cổng dev G1–G5 trên mô phỏng, chuỗi dự phòng ở mục 2. Nếu lần
   chạy cuối cho thấy một máy từ tầng A38 trở lên không chạy được chế độ đếm, ADR này mở lại.

### Hồ sơ của từng mắt xích

| Mắt xích | Landmark dùng cho G1–G5 | Ghi chú |
|---|---|---|
| `mp-full-gpu` (Android) | export `mp-full` (CPU, emulator) | Emulator không chạy được GPU delegate. R08 đo trên A38: landmark GPU lệch so với CPU trung vị 0,0037, p95 0,0172, cùng số rep. Nhiễu G5 σ = 0,004 phủ phần lệch trung vị; phần lệch p95 ghi là rủi ro, kiểm ở lần chạy cuối |
| `mp-full` CPU (Android) | export `mp-full` | |
| `mp-lite` CPU (Android) | export `mp-lite` | Báo qua cùng G2, G3, G5 |
| MediaPipe full iOS | export `mp-full` (cùng file model) | Số iOS thật chỉ có khi có phát lại iOS (MT-9, R10) |
| Apple Vision (iOS) | `mp-full` với hồ sơ `apple-vision` (bỏ khớp Vision không có, bỏ z) | Chỉ mô phỏng **bộ khớp**, không mô phỏng nhiễu riêng của Vision; số thật chờ phát lại iOS (R10) |
| Fixture Python `mediapipe` | `<id>.landmarks.json` | Chuẩn tham chiếu, báo cáo cùng bảng |

### Mô phỏng nhịp thật (lưới chốt trước)

`yarn eval:fixtures` mô phỏng đường ống camera của app:

- **Camera** đưa khung đều ở C khung/s, C ∈ **{30; 15}** (15 là khi camera tự hạ trong phòng tối). Khung thứ k đến lúc
  τ_k = t_0 + k·(1000/C) + j_k, với j_k phân bố đều trong **±20 % khoảng cách khung** (`--jitter 0.2`), độc lập từng
  khung.
- **Bộ nhận dạng** nhận một khung thì **bận L ms**. Khung đến lúc bận bị bỏ. Hết bận thì nhận **khung đến tiếp theo**
  (khung mới nhất thắng, không có hàng đợi). Đây là đường ống hiện tại của app (khung camera được giữ tới khi phát hiện
  xong) và cũng là hành vi của chế độ LIVE_STREAM ("drops incoming frames when busy"). Vì vậy khung/s phát hiện rơi vào
  các mức C/n: 30, 15, 10, 7,5, 6, 5.
- Mỗi khung camera mang landmark của **khung nguồn gần nhất theo thời gian** trong clip. Không nội suy, không bịa tư thế.
  Nếu khung nguồn trùng khung vừa xử lý thì bỏ qua (máy thật không bao giờ đưa hai lần cùng một ảnh). `t` đưa vào core
  là thời điểm của khung nguồn, đúng như timestamp cảm biến (R09 bước e).
- **Seed cố định 1–10** (`--seeds 1-10`), bộ sinh số ngẫu nhiên `mulberry32`. Seed quyết định dao động và nhiễu.

**Giá trị L, lấy từ số máy thật đã có (không đặt tay):**

| Mức khung/s phát hiện | Camera C | L (ms) | Nguồn của L |
|---|---|---|---|
| 15 | 30 | 59 | A38, R08, `mp-full-gpu` camera, bước `infer` p50 59,1 ms: đường ống bất đồng bộ (R10) chỉ còn suy luận trong chu kỳ |
| 15 | 15 | 59 | như trên, camera tự hạ 15 khung/s |
| 10 | 30 | 78 | A38, R08, `mp-full-gpu` camera, tổng p50 `copy` 0,4 + `yuv` 17,2 + `bitmap` 1,2 + `mpimage` 0,1 + `infer` 59,1 + `post` 0,1 ≈ 78 ms: đường ống hiện tại (quan sát 10,9 khung/s) |
| 7,5 | 30 | 113 | A38, R08, `mp-full` CPU camera, tổng p50 0,2 + 9,1 + 0,8 + 0,0 + 103,3 + 0,0 ≈ 113 ms (quan sát 7,9 khung/s) |
| 7,5 | 15 | 78 | GPU, đường ống hiện tại, camera tự hạ 15 khung/s |
| 5 | 30 | 187 | A79 5G, R07 (QC-R07, run 47639604851), `mp-full` CPU camera suy luận p95 187 ms |
| 5 | 15 | 142 | A38, R07, `mp-full` CPU camera suy luận p50 142 ms (bộ chuyển `perPixel`), camera 15 khung/s |

`--fps <mức>` chạy mọi cặp (C, L) của mức đó; một mức **đạt** khi mọi cặp của nó đạt. `--camera-fps` và `--busy-ms`
cho phép chạy một cặp bất kỳ (chỉ để chẩn đoán, không thay lưới).

**Nhiễu** (G5): Gauss có seed, độ lệch chuẩn σ, cộng độc lập vào `x` và `y` đã chuẩn hoá của mỗi khớp ở mỗi khung đưa
vào core (`--noise σ`). Ô chỉ báo cáo: AR(1) (`--noise-ar1`, hệ số tương quan giữa hai khung liên tiếp ρ = 0,8, cùng σ
biên) và σ = 0,006. **Không chỉnh tham số theo ô chỉ báo cáo.**

### Cổng dev (QC-R08 "Bổ sung" mục 6, chấm trên `mp-full`)

Nhóm lõi như "Đóng M1": squat + push-up đúng setup (48 lượt chấm rep) và plank (giữ). "Lõi đúng" = số lượt rep lõi đếm
đúng tuyệt đối. **p10 qua 10 seed** = giá trị **thứ 2 từ dưới lên** (9/10 seed đạt ít nhất mức đó). "Seed xấu nhất" =
giá trị tệ nhất trong 10 seed.

| Cổng | Điều kiện đạt |
|---|---|
| **G1** tốc độ gốc (mọi khung, không nhiễu) | lõi ≥ 44/48; **từng bài** (mọi bài có clip đúng setup) 0 rep ảo trên clip âm và tổng sai số ≤ 5%; plank lệch giữ ≤ 1,5 s. Kèm bảng leave-one-subject-out |
| **G2** mô phỏng nhịp, 10 seed, ở mức 15 và 10 khung/s, mỗi mức tính riêng | lõi đúng p10 ≥ 43/48; rep ảo (mọi bài) và lệch giữ plank tính theo **seed xấu nhất**: 0 rep ảo, giữ ≤ 1,5 s; tổng sai số lõi ≤ 5% ở seed thứ 2 xấu nhất |
| **G3** | precision lỗi push-up (luật có giọng, như M1-7) ≥ 80% ở tốc độ gốc **và** ở 10 khung/s (gộp 10 seed) |
| **G4** | 3 lần phát lại trên emulator (`device-replay`, `runs: 3`) cho cùng số rep ở mọi lượt |
| **G5** nhiễu σ ∈ {0,002; 0,004} × mức {15; 10} khung/s × 10 seed | ở **mọi ô**: 0 rep ảo (seed xấu nhất), lõi p10 ≥ 42/48. Ô chỉ báo cáo: AR(1) và σ = 0,006. Hồ sơ `apple-vision` chạy cùng bảng; plank phải đo được (lệch ≤ 1,5 s) hoặc bị chặn có lý do |

**f_min** = mức thấp nhất trong {15; 10; 7,5; 5} khung/s sao cho **mức đó và mọi mức cao hơn** đều đạt các tiêu chí G2.
Tính riêng cho từng mắt xích. Mức 7,5 và 5 chạy và báo cáo cùng bảng G2 để xác định f_min.

Tham số mới của bộ đếm (hệ số k của sàn nhiễu trong phiên, R09 bước d) được chọn trên dữ liệu có chuyển động và
commit **kèm bảng leave-one-subject-out trước khi chạy G2/G5**.

### C3 vòng 3 (theo MT-7, máy thật, chỉ ở lần chạy cuối)

Trên mọi máy của ma trận MT-11: camera 5 phút không đơ, phát lại đếm khớp CI ±1 rep; **f_op** (khung/s camera đưa vào
core) ≥ f_min của mắt xích đang chạy, hoặc app tự chuyển chế độ hẹn giờ đúng luật; độ trễ timestamp cảm biến → sự kiện
p95 ≤ 250 ms; độ trễ JS p95 ≤ 100 ms; 0 khung đứng > 700 ms; bộ nhớ tăng ≤ 30 MB sau 5 phút; lần chạy xấu nhất 0 rep
ảo; mọi máy từ tầng A38 trở lên chạy **chế độ đếm**. Bỏ ngưỡng "suy luận p95 ≤ 80 ms": suy luận chậm chỉ có hại qua f_op
và độ trễ, mà hai thứ đó đã đo trực tiếp.

### Việc kế tiếp (R10, ngoài phạm vi R09)

- Android: nhả khung camera ngay sau khi chép, chuyển đổi khung N+1 trong lúc suy luận khung N (worker bất đồng bộ),
  chứng minh nguyên nhân mức trần 10,9 khung/s bằng số đo trước khi sửa (QC-R08 "Quyết định PM" mục 4).
- Dòng `<uses-native-library android:name="libOpenCL.so" android:required="false"/>` trong manifest; ghi delegate GPU
  thực tế, `Build.SOC_MODEL` (API ≥ 31; máy cũ hơn ghi `Build.HARDWARE`).
- MediaPipe iOS (ADR-0008: spike SPM, runner macOS arm64); phát lại iOS trong CI (MT-9).
- Bộ điều khiển runtime (MT-10): thăm dò máy lần đầu (tạo GPU trên A38 mất ~8 s nên không dùng luật "sau 3 s khởi
  động"), kiểm GPU bằng ảnh avatar có sẵn so với CPU, theo dõi f_op và nhiệt, hạ mắt xích giữa hai hiệp.
- Gỡ ML Kit khỏi bản phát hành, đổi `DEFAULT_DETECTOR` sang chuỗi MediaPipe và đóng gói lại APK (ADR-0007 sửa theo),
  kiểm trang bộ nhớ 16 KB. Cho tới lúc đó bản phát hành vẫn như ADR-0007; `device-replay` của R09 đo `mp-full` bằng bản
  `-PgfeDetectors=all` (G4).

### Chọn k (sàn nhiễu trong phiên, R09 bước d)

`minAmplitude` hiệu lực = min(max(giá trị content, k × sàn nhiễu), 50% biên độ ROM). Sàn nhiễu đo trong tư thế bắt đầu
(cổng tư thế đạt ≥ 1 s, trước khi bộ tập bắt đầu; `packages/core/src/noise.ts`). Vượt 50% ROM → `SIGNAL_TOO_NOISY`, app
chuyển chế độ hẹn giờ; bộ đo mô phỏng đúng hợp đồng này (rep sau sự kiện không được tính, `evalLib` `timerModeAt`).

**Luật chọn (chốt trước khi quét, giữ nguyên cho cả hai lần quét):** dữ liệu là clip dev ở tốc độ gốc của bốn bản xuất
(`mediapipe` Python, `mp-full`, `mp-lite`, `mlkit`): chuyển động thật, nhiễu bộ nhận dạng thật; không dùng ô mô phỏng của
G2/G5, không dùng holdout. Trong các k không gây rep ảo trên clip âm nào, lấy **k lớn nhất** mà số clip rep đúng (mọi bài,
đúng setup, cộng bốn bộ nhận dạng; k là một hằng số chung) bằng mức tốt nhất. Leave-one-subject-out: áp luật khi bỏ
từng người tập, chấm trên người đó.

#### Lần 1 (commit `62f9cec`): σ̂ từ sai phân bậc hai, k = 40 — G5 trượt, thay

σ̂ = 1,4826 × trung vị |phần dư so với đường thẳng qua hai mẫu kề| / √1,5. Lưới {0; 4; …; 128}. Kết quả quét:

| k | mediapipe: clip rep đúng · lõi · rep ảo | mp-full: clip rep đúng · lõi · rep ảo | mp-lite: clip rep đúng · lõi · rep ảo | mlkit: clip rep đúng · lõi · rep ảo | tổng clip rep đúng | tổng lõi | tổng rep ảo |
|---|---|---|---|---|---|---|---|
| 0 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 4 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 6 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 8 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 10 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 12 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 16 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 21 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 24 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 32 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 40 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 59/71 · 40/48 · 0 | 261/284 | 176/192 | 0 |
| 48 | 67/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 65/71 · 45/48 · 0 | 57/71 · 40/48 · 0 | 256/284 | 176/192 | 0 |
| 64 | 67/71 · 46/48 · 0 | 65/71 · 44/48 · 0 | 64/71 · 44/48 · 0 | 55/71 · 40/48 · 0 | 251/284 | 174/192 | 0 |
| 80 | 66/71 · 46/48 · 0 | 64/71 · 44/48 · 0 | 62/71 · 44/48 · 0 | 55/71 · 40/48 · 0 | 247/284 | 174/192 | 0 |
| 96 | 65/71 · 46/48 · 0 | 64/71 · 44/48 · 0 | 61/71 · 43/48 · 0 | 55/71 · 40/48 · 0 | 245/284 | 173/192 | 0 |
| 128 | 63/71 · 45/48 · 0 | 62/71 · 43/48 · 0 | 61/71 · 43/48 · 0 | 52/71 · 39/48 · 0 | 238/284 | 170/192 | 0 |

k = 40 (LOSO: 40 cho 11/12 người, 48 khi bỏ `mmfit-w16`; tổng trên người bỏ ra 256/284, lõi 176/192, 0 rep ảo). Từ 0 tới
40 kết quả như nhau trên dữ liệu thật.

**Vì sao thay (đo ở CI run 47711439867, dev-gates `mp-full`):** G5 trượt nặng: lõi p10 = 40/40 ở σ 0,002 (15 khung/s
camera 15; 10 khung/s) và 31/29/29 ở σ 0,004. Chẩn đoán (ô σ 0,004, 15 khung/s camera 30, 10 seed, 480 lượt chạy clip
lõi): k = 40 → 367/480 đúng, 111 thiếu rep, **0** lần chuyển chế độ hẹn giờ; k = 0 → 445/480. Rep mất vì ngưỡng bị đẩy
lên, không phải vì chế độ hẹn giờ. Gốc: bộ lọc One Euro làm nhiễu mượt theo thời gian. Với cùng một biên độ lắc,
sai phân bậc hai nhỏ trên nhiễu thật (tương quan giữa các khung) và lớn trên nhiễu trắng. σ̂ không cùng đơn vị với
ngưỡng (một biên độ của tín hiệu), nên k chọn trên clip thật lớn gấp khoảng 10 lần mức cần với nhiễu trắng. Đây là lỗi
thiết kế của bộ ước lượng, không phải của k. **Ghi rõ: thay đổi dưới đây được làm sau khi thấy G5 lần 1, nên G5 lần 2
không còn "mù".** k lần 2 vẫn chọn bằng cùng luật trên cùng dữ liệu dev, không nhìn ô G2/G5.

#### Lần 2 (bản cuối): sàn = biên độ đỉnh–đỉnh của nhiễu, k = 1

- **Bộ ước lượng.** Lấy biên độ đỉnh–đỉnh của tín hiệu sau lọc trong mỗi cửa sổ 500 ms của tư thế bắt đầu, sau khi trừ
  đường xu hướng bình phương tối thiểu. Sàn là trung vị của các biên độ đó. Đơn vị là biên độ, cùng đơn vị với ngưỡng
  và với quy tắc content (3 × p99 đỉnh–đỉnh). Test `is in excursion units` kiểm hai nhiễu cùng biên độ ±1, một ở 15 Hz,
  một ở 2,5 Hz: sàn chênh nhau không quá 25%.
- **Thời điểm dừng đo.** Nhiễu lớn hơn giá trị content làm bộ đếm rời tư thế nghỉ ngay. Bản đầu dừng đo ở đó, nên sàn
  không bao giờ vượt được content và `SIGNAL_TOO_NOISY` không thể xảy ra. Bản cuối dừng đo khi bộ tập bắt đầu: một rep
  được đếm, hoặc tín hiệu đi quá nửa ROM tính từ mức trung vị của tư thế bắt đầu. Sau khi sàn đã có, rời tư thế nghỉ
  quá ngưỡng sàn vừa đặt cũng dừng đo, để cử động chậm không làm loãng sàn.
- **Lưới** {0; 1; 1,5; 2; 2,5; 3; 4; 5; 6; 8; 10; 12; 16} (`yarn noisek:fixtures`). Bảng dưới chạy lại trên fixture
  `mp-full` cuối (xuất từ `device-replay` của commit `1f04bd9`, xem R09 mục 5) và `minAmplitude` theo quy tắc 3 × nhiễu;
  k không đổi so với lần quét trên fixture cũ:

| k | mediapipe: clip rep đúng · lõi · rep ảo | mp-full: clip rep đúng · lõi · rep ảo | mp-lite: clip rep đúng · lõi · rep ảo | mlkit: clip rep đúng · lõi · rep ảo | tổng clip rep đúng | tổng lõi | tổng rep ảo |
|---|---|---|---|---|---|---|---|
| 0 | 67/71 · 45/48 · 0 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 58/71 · 40/48 · 0 | 260/284 | 176/192 | 0 |
| 1 | 67/71 · 45/48 · 0 | 68/71 · 46/48 · 0 | 67/71 · 45/48 · 0 | 58/71 · 40/48 · 0 | 260/284 | 176/192 | 0 |
| 1.5 | 67/71 · 45/48 · 0 | 67/71 · 45/48 · 0 | 66/71 · 44/48 · 0 | 59/71 · 41/48 · 0 | 259/284 | 175/192 | 0 |
| 2 | 66/71 · 45/48 · 0 | 66/71 · 45/48 · 0 | 64/71 · 44/48 · 0 | 56/71 · 38/48 · 0 | 252/284 | 172/192 | 0 |
| 2.5 | 64/71 · 45/48 · 0 | 65/71 · 45/48 · 0 | 63/71 · 43/48 · 0 | 56/71 · 38/48 · 0 | 248/284 | 171/192 | 0 |
| 3 | 63/71 · 45/48 · 0 | 63/71 · 45/48 · 0 | 62/71 · 43/48 · 0 | 53/71 · 38/48 · 0 | 241/284 | 171/192 | 0 |
| 4 | 61/71 · 44/48 · 0 | 61/71 · 44/48 · 0 | 60/71 · 43/48 · 0 | 51/71 · 37/48 · 0 | 233/284 | 168/192 | 0 |
| 5 | 59/71 · 42/48 · 0 | 57/71 · 40/48 · 0 | 57/71 · 42/48 · 0 | 49/71 · 37/48 · 0 | 222/284 | 161/192 | 0 |
| 6 | 55/71 · 41/48 · 0 | 53/71 · 38/48 · 0 | 53/71 · 38/48 · 0 | 45/71 · 35/48 · 0 | 206/284 | 152/192 | 0 |
| 8 | 52/71 · 40/48 · 0 | 49/71 · 38/48 · 0 | 48/71 · 36/48 · 0 | 45/71 · 35/48 · 0 | 194/284 | 149/192 | 0 |
| 10 | 49/71 · 40/48 · 0 | 49/71 · 38/48 · 0 | 46/71 · 35/48 · 0 | 44/71 · 34/48 · 0 | 188/284 | 147/192 | 0 |
| 12 | 49/71 · 40/48 · 0 | 48/71 · 38/48 · 0 | 46/71 · 35/48 · 0 | 42/71 · 32/48 · 0 | 185/284 | 145/192 | 0 |
| 16 | 48/71 · 39/48 · 0 | 45/71 · 36/48 · 0 | 43/71 · 33/48 · 0 | 34/71 · 26/48 · 0 | 170/284 | 134/192 | 0 |

k chọn trên toàn bộ dev: **1**

| Người tập bỏ ra | k chọn trên phần còn lại | Clip rep đúng phần còn lại | Người bỏ ra (k đó): clip rep đúng · lõi · rep ảo | Người bỏ ra (k cuối): clip rep đúng · lõi |
|---|---|---|---|---|
| mendeley-s001 | 1 | 244/268 | 16/16 · 16/16 · 0 | 16/16 · 16/16 |
| mendeley-s002 | 1 | 240/260 | 20/24 · 20/24 · 0 | 20/24 · 20/24 |
| mendeley-s003 | 1.5 | 256/276 | 3/8 · 3/8 · 0 | 5/8 · 5/8 |
| mendeley-s004 | 1 | 245/268 | 15/16 · 15/16 · 0 | 15/16 · 15/16 |
| mendeley-s007 | 1 | 252/276 | 8/8 · 8/8 · 0 | 8/8 · 8/8 |
| mendeley-s010 | 1 | 244/268 | 16/16 · 16/16 · 0 | 16/16 · 16/16 |
| mendeley-s013 | 1 | 250/272 | 10/12 · 10/12 · 0 | 10/12 · 10/12 |
| mendeley-s016 | 1 | 250/268 | 10/16 · 10/16 · 0 | 10/16 · 10/16 |
| mmfit-w05 | 1 | 238/260 | 22/24 · 12/12 · 0 | 22/24 · 12/12 |
| mmfit-w16 | 1 | 192/216 | 68/68 · 28/28 · 0 | 68/68 · 28/28 |
| mmfit-w19 | 1 | 212/232 | 48/52 · 24/24 · 0 | 48/52 · 24/24 |
| mmfit-w20 | 1 | 238/260 | 22/24 · 12/12 · 0 | 22/24 · 12/12 |

LOSO (tổng trên người bỏ ra, 4 bộ nhận dạng): clip rep đúng 258/284 · lõi 174/192 · rep ảo 0 · k chọn: 1, 1.5

**k = 1** (`NOISE_K`). Nghĩa là: ngưỡng hiệu lực = max(giá trị content, biên độ lắc điển hình đo trong phiên). Từ 1,5 trở
lên mất clip (ở 1,5: một clip lõi trên `mp-full`, một trên `mp-lite`, `mlkit` được thêm một; tổng giảm 1; từ 2 mất
thêm clip bài không lõi). LOSO chọn
1 cho 11/12 người, 1,5 khi bỏ `mendeley-s003` (người đó mất 2 clip ở 1,5).

Hệ quả: với nhiễu của `mp-full` thật, sàn hầu như không vượt giá trị content (giá trị content đã là 3 × p99 đỉnh–đỉnh).
Sàn chỉ đẩy ngưỡng lên trên máy nhiễu hơn. Chế độ hẹn giờ bật khi biên độ lắc vượt nửa ROM (squat gối: nhiễu toạ độ
khoảng 0,09 trở lên, test `emits SIGNAL_TOO_NOISY`).

Giới hạn còn lại:
1. Nhiễu cực lớn (vượt cả nửa ROM trong một cửa sổ) làm dừng đo trước khi có sàn, nên giữ giá trị content. Bộ điều
   khiển runtime ở R10 xử lý trường hợp này.
2. Sàn chỉ có khi tư thế bắt đầu kéo dài ≥ 1,5 s sau khi cổng đạt.

### Kết quả vòng 3

Đo ở R09 bước f, sau commit sửa cuối của core và fixture `mp-full` làm mới (bản cắt phát lại đã sửa, R09 mục 4). Số cổng từ
job `dev-gates` của CI run 47733235452 trên commit `dce2e17` (`yarn eval:fixtures --gates --detector <id> [--profile
apple-vision]`; bộ đo tất định theo seed, khớp lần chạy cục bộ). G4 từ `device-replay` của Device run 47733235497. Bảng đầy đủ:
`docs/rounds/R09.md` mục 4.

| Mắt xích (hồ sơ) | G1 lõi · sai số · rep ảo · giữ | G2 p10 ở 15 (cam 30 / cam 15) · 10 | f_min | G3 gốc / 10 khung/s | G4 | G5 σ 0,002 | G5 σ 0,004 | Luật vòng 3 |
|---|---|---|---|---|---|---|---|---|
| `mp-full` | 46/48 · 2/582 · 0 · 0,3 s ✓ | 46 / 45 · 45 ✓ | **5** | 100% / 100% ✓ | ✓ (46, 46, 46; 0 lượt lệch) | ✓ | **✗** rep ảo 2–3 (`neg-mmfit-w16-rest1`, push-up) | chưa đủ điều kiện (G5) |
| `mp-full` + hồ sơ `apple-vision` | trùng `mp-full`; plank đo qua `foot_index → ankle`, giữ ≤ 0,5 s | trùng | **5** | ✓ | — (chưa có phát lại iOS) | ✓ | **✗** như trên | chưa đủ điều kiện (G5) |
| `mp-lite` | 45/48 · 16/582 · 0 · 0,3 s ✓ | 45 / 44 · 44 ✓ | **7,5** | 73% / 70% **✗** | — | **✗** (w16-rest1 push-up 3, w19-rest1 squat 2) | **✗** | không dùng (G5); nếu đạt G5 sau này thì vẫn tắt luật lỗi có giọng (G3) |
| `mediapipe` (fixture Python, tham chiếu) | 45/48 · 4/582 · 0 · 0,3 s | 44 / 43 · 43 | 7,5 | 94% / 94% | — | ✓ | ✗ | — |

- **f_min = 5 khung/s** cho `mp-full` (mức thấp nhất của lưới; p10 43 ở cả hai cặp, sát ngưỡng); **7,5** cho `mp-lite`
  (mức 5 trượt ở cặp camera 30 / L 187, p10 42). Trên fixture cũ (CI run 47717716917, `1f04bd9`) `mp-full` có f_min 7,5;
  thay đổi đến từ fixture làm mới sau khi đã thấy số cũ (ghi rõ ở R09 mục 4).
- **G5 chưa đạt** ở mọi mắt xích MediaPipe, cùng một nguyên nhân: trên `neg-mmfit-w16-rest1` (người nằm sấp đung đưa rồi hạ
  thấp thật), nhiễu σ = 0,004 làm hai lần đung đưa nông thành cặp chu kỳ xác nhận hiệp. Lõi p10 đạt ở mọi ô (44–45 ≥ 42).
  Theo luật vòng 3 mục 4, **chưa mắt xích nào đủ điều kiện**; app giữ nguyên như ADR-0007 tới khi sửa (R10, đề xuất trong
  round log R09 mục 10) và đo lại G5.
- Sàn nhiễu trong phiên (k = 1) không đổi G5: ô σ = 0,004 với k = 0 cho cùng kết quả (chẩn đoán, không commit).
- G5 lần 2 không mù (xem "Chọn k").
- Quyết định 1–3 và 5 của vòng 3 giữ nguyên; xác nhận ở lần chạy máy thật cuối.

## Vòng 4 (R10) — G2 siết, G6 phát lại bỏ khung thật, chuỗi dự phòng rút gọn

Viết và commit ở R10 **trước mọi số đo G1–G6 của R10** (QC-R09 "Quyết định PM" mục 5–7). Lưới mô phỏng, giá trị L,
seed, hồ sơ nhiễu và mọi điều kiện của vòng 3 không nêu dưới đây giữ nguyên.

### Quyết định vòng 4

1. **G2 siết.** Lõi đúng p10 ≥ **max(43; G1 − 2)**, với G1 là số lõi đúng ở tốc độ gốc **trên cùng commit và cùng
   hồ sơ**. Các điều kiện khác của G2 (rep ảo và giữ theo seed xấu nhất, sai số ≤ 5% ở seed thứ 2 xấu nhất) không đổi.
   Code: `tools/fixtures/gates.ts` `g2MinCoreP10`, test trong `tools/fixtures/__tests__/simulate.test.ts`. Với G1 = 46 của
   R09 ngưỡng là 44, nên f_min của R09 tính lại là 7,5 (QC-R09).
2. **G6 — phát lại bỏ khung thật.** `device-replay` có chế độ chỉ đưa cho bộ nhận dạng các khung mà đường ống camera
   sẽ đưa:
   - camera ảo 30 khung/s chạy trên thời gian video: nhịp k lấy khung video gần nhất với t_0 + k·33,3 ms, không dao
     động; nhịp trùng khung vừa lấy thì bỏ;
   - bộ nhận dạng nhận một khung thì **bận L ms theo thời gian video**; khung đến lúc bận bị bỏ; hết bận thì nhận khung
     đến tiếp theo (khung mới nhất thắng, không hàng đợi);
   - mức 15 / 10 / 7,5 khung/s dùng L = 59 / 78 / 113 ms, đúng các cặp camera 30 của lưới vòng 3;
   - timestamp đưa vào bộ nhận dạng (MediaPipe VIDEO) và vào core là thời điểm của khung trong video.
   Việc chọn khung chỉ phụ thuộc thời gian video, nên G6 tất định; chứng minh bằng 3 lần chạy ở một mức. Khác mô phỏng
   landmark ở chỗ bộ nhận dạng thật chỉ thấy các khung được chọn (bộ theo dấu và bộ lọc của MediaPipe chạy trên chuỗi
   thưa), thay vì lấy mẫu thưa landmark đã tính trên mọi khung.
   - Chạy trên `mp-full`, nhóm lõi (squat, push-up đúng setup; plank) và **mọi clip âm**, 1 lần mỗi mức.
   - **Đạt ở 10 khung/s:** lõi đúng ≥ **G1 − 2**; **0 rep ảo** trên mọi lượt chấm của clip âm; lệch giữ plank ≤ 1,5 s.
     Mức 15 và 7,5 báo cáo cùng bảng.
   - Kèm bảng so với mô phỏng landmark cùng cặp (camera 30, L, không dao động, không nhiễu), liệt kê từng clip có số rep
     khác nhau.
3. **f_min chính thức** = mức thấp nhất sao cho mức đó và mọi mức cao hơn **đạt cả G2 lẫn G6**. G6 chỉ có các mức
   15, 10, 7,5, nên f_min chính thức không thấp hơn 7,5.
4. **Chuỗi dự phòng Android rút gọn:** `mp-full-gpu` → `mp-full` (CPU) → **chế độ hẹn giờ**. `mp-lite` và `mlkit` ra
   khỏi chuỗi; code giữ sau cờ build (`-PgfeDetectors=all`), không có trong bản phát hành. Job `dev-gates` của `mp-lite`
   bỏ; `mediapipe` (fixture Python) giữ làm tham chiếu; hồ sơ `apple-vision` giữ. Luật mắt xích của vòng 3 mục 4 áp
   cho hai mắt xích còn lại.
5. G5 trên dev từ nay là kiểm tra hồi quy; phép đo quyết định là holdout v3 có nhiễu (QC-R09 mục 3). Tham số mới của bộ
   đếm chọn ở nhiễu thiết kế σ ∈ {0,003; 0,005} và commit cùng bảng leave-one-subject-out trước khi chạy G5 và G6
   (ADR-0010).

### Đường ống camera Android (R10 phần C)

**Bối cảnh.** R09 đo trên emulator: cảm biến → sự kiện p95 195 ms trong khi suy luận p95 36 ms và JS 17 ms; khoảng
~140 ms chưa giải thích. Cách cũ (`hold`): frame processor gọi `detectPoseAndroid`, hàm này giữ `ImageProxy` tới khi
nhận dạng xong (chuyển ảnh + LIVE_STREAM + chờ kết quả). Tài liệu chính thức:
- CameraX `ImageAnalysis`, `STRATEGY_KEEP_ONLY_LATEST`: "Caches only the latest image in a single-frame buffer. New
  frames overwrite unprocessed ones."; "Close the ImageProxy … so CameraX can deliver subsequent frames."
  (https://developer.android.com/media/camera/camerax/analyze).
- VisionCamera v5 `Frame`: "Frames have to be disposed (see dispose()) to free up the memory, otherwise the producing
  pipeline might stall."; "if that pool is full, the pipeline stalls and subsequent frames will be dropped."; nên
  dispose "ideally as quickly as possible" (https://visioncamera.margelo.com/docs/frame-output ,
  https://visioncamera.margelo.com/docs/a-frame ,
  https://visioncamera.margelo.com/api/react-native-vision-camera/hybrid-objects/Frame).

Giả thuyết: giữ khung suốt lúc nhận dạng làm camera giao khung thưa hơn (khoảng cách timestamp cảm biến giữa hai khung
tới frame processor dài ra), và khung tới JS đã cũ một phần thời gian chờ.

**Quyết định (cách mới `worker`, mặc định từ R10):**
1. Frame processor chuyển YUV → bitmap thẳng đứng trên luồng camera, rồi **trả khung ngay** (`frame.dispose()` ngay
   sau lời gọi native).
2. Bitmap vào **ô chờ sâu 1**; luồng nhận dạng riêng lấy từ ô. Khung đến khi ô còn khung chưa lấy thì **thay** khung
   cũ (đếm `replaced` trong GFE_PERF). Không có hàng đợi.
3. **Hai bitmap luân phiên**: luồng camera không bao giờ ghi vào bitmap đang được nhận dạng.
4. Lời gọi trả kết quả mới nhất đã xong (nếu có) cùng timestamp cảm biến của **khung tạo ra nó**
   (`cameraPoseTimestampNs`), nên độ trễ cảm biến → sự kiện tính đúng khung.
5. `hold` giữ lại sau `setCameraPipeline(false, …)` chỉ để đo so sánh; `fakeBusyMs` làm bộ nhận dạng bận thêm (chỉ đo).

**Cách đo.** Job `camera-pipeline` (docs/TESTING.md): hold và worker, mỗi cách bận thêm 0 / 60 / 120 ms, 60 s mỗi đoạn
trên emulator. Bảng: khung tới frame processor mỗi giây, khoảng cách timestamp cảm biến trung bình, f_op, khung bị từ
chối và bị thay, tách độ trễ: cảm biến → frame processor, chờ runner, lời gọi native, trả về → JS, JS → sự kiện, cộng
bước native chuyển ảnh / chờ trong ô / suy luận. Chỉ là số emulator; không suy ra máy thật. Máy thật đo ở lần Test Lab
cuối (luật 13).

**Khác:** manifest khai báo `<uses-native-library android:name="libOpenCL.so" android:required="false"/>` trong
`<application>` (từ API 31 thư viện native của nhà sản xuất không mở mặc định; `required="false"`: dùng nếu có, chạy được
nếu không; https://developer.android.com/guide/topics/manifest/uses-native-library-element). GFE_DIAG
`detector-delegate` ghi delegate thật đang chạy và SoC (`Build.SOC_MODEL` từ API 31, nếu không có thì `Build.HARDWARE`).

### Kết quả vòng 4 (R10)

Đo sau commit tham số `271effa` (ADR-0010). Số mô phỏng: CI run 47798925675 trên `857dcf3` (job `dev-gates` mp-full
146559670085, apple-vision 146559670103, mediapipe 146559670052), chạy lại tại máy trên code hiện tại cho số giống hệt.
Số phát lại thật: Device run 47798925368 trên `857dcf3` (commit hợp nhất PR `19ccc88`).

**G6** (`yarn eval:fixtures --g6`, fixture `mp-full-g6-<mức>` commit ở `79e8264`; gốc mô phỏng = fixture `mp-full` đã
commit; G1 = 46 nên ngưỡng lõi ≥ 44):

| Mức | Camera / L | Clip | Phát lại thật (lõi · rep ảo · giữ) | Mô phỏng landmark | G6 | G2 | Clip đếm khác nhau (nhãn: thật / mô phỏng) |
|---|---|---|---|---|---|---|---|
| 15 | 30 / 59 ms | 76 | 44/48 · 0 · 0,4 s | 46/48 · 0 · 0,4 s | đạt | đạt | squat-mendeley-s001-good (18: 19 / 18); squat-mendeley-s002-good (14: 13 / 14) |
| 10 | 30 / 78 ms | 76 | 44/48 · 0 · 0,3 s | 46/48 · 0 · 0,3 s | đạt | đạt | pushup-mendeley-s016-bad (17: 15 / 17); squat-mendeley-s016-bad (12: 11 / 12) |
| 7,5 | 30 / 113 ms | 76 | 44/48 · 0 · 0,5 s | 46/48 · 0 · 0,5 s | đạt | đạt | pushup-mendeley-s016-bad (17: 15 / 17); squat-mendeley-s002-good (14: 13 / 14) |

- **G6 đạt ở 10 khung/s, sát ngưỡng** (44 = ngưỡng 44). **f_min chính thức = 7,5** (7,5; 10; 15 đạt cả G2 lẫn G6; G6
  không có mức 5).
- Tất định: mỗi mức chạy 3 lần mỗi clip; 76/76 clip có 3 mã băm landmark giống nhau ở cả ba mức (báo cáo
  `device-replay`, artifact 16053195377).
- Khung đưa bộ nhận dạng / khung giải mã: 0,630 (15), 0,421 (10), 0,315 (7,5).

**Phát lại tốc độ gốc không giống nhau giữa các lần chạy CI** (phát hiện khi so G6 với mô phỏng):
- Fixture `mp-full` đã commit (`d7ee306`) lấy từ Device run 47717716919 (`1f04bd9`). Run 47733235497 (`dce2e17`) cho
  landmark giống hệt trên 98/98 clip so được.
- Run 47761454385 (`b92d143`, so với `dce2e17` chỉ đổi tài liệu; cùng kế hoạch phát lại, cùng sha256 video) khác 21/98
  clip. Run 47771187046 (`e890c8a`) và 47798925368 (`857dcf3`) giống nhau 114/114 và khác fixture đã commit 68/114.
- Mỗi clip chỉ có **hai phiên bản**: ở run `b92d143` mọi clip trùng một trong hai (77 trùng bản đã commit, 51 trùng bản
  sau, 30 trùng cả hai vì hai bản giống nhau), không có bản thứ ba. Hai bản xuất hiện **trong cùng một shard** (cùng một
  emulator), nên không phải do máy chủ runner khác nhau. Cùng bộ giải mã `c2.goldfish.h264.decoder` (kiểm tra ở shard 9)
  và cùng delegate `cpu`. Trong một lần chạy, 3 lần lặp mỗi clip luôn giống hệt nhau.
- Hai bản lệch nhau từ 1 đơn vị ở chữ số thập phân thứ 4 (khung đầu tiên lệch), rồi lớn dần theo bộ theo dấu của chế độ
  VIDEO (`squat-mendeley-s003-good`: trung vị 0,034, p90 0,14, lớn nhất 0,58, đơn vị toạ độ chuẩn hoá, |dx| + |dy| lớn
  nhất mỗi khung). **Nguyên nhân chưa tìm ra.**
- Ảnh hưởng tới số đếm: chỉ 2 clip lõi. Bản sau đếm `squat-mendeley-s001-good` 19 (nhãn 18) và `squat-mendeley-s002-good`
  13 (nhãn 14), nên **G1 trên bản sau là 44/48** (sai số lõi 4/582), so với 46/48 trên bản đã commit. Báo cáo
  `device-replay` cùng run cũng cho app 44/48.
- G6 chấm lại với gốc mô phỏng là bản `mp-full` của **cùng run** (ngưỡng 44 − 2 = 42): thật 44/48 ở cả ba mức, mô phỏng
  44 / 44 / 44; khác nhau ở 10 khung/s: `pushup-mendeley-s016-bad` (thật 15 / mô phỏng 17), `squat-mendeley-s002-good`
  (14 / 13); ở 15: không clip nào; ở 7,5: `pushup-mendeley-s016-bad` (15 / 17), `squat-mendeley-s016-bad` (12 / 11).
  Fixture đã commit **không bị thay**; cổng vẫn chấm trên bản đã commit.

**Đường ống camera Android** (job `camera-pipeline`, emulator, delegate thật `cpu` sau khi tạo GPU lỗi; SoC
"AOSP ranchu"; bỏ 5 s đầu mỗi đoạn; hai run trọn vẹn: A = 47785248283 trên `2c648b4`, B = 47798925368 trên `857dcf3`):

| Cách, bận giả | Khung tới frame processor / s (A; B) | Khoảng timestamp cảm biến TB (ms) | Khoảng > 50 ms | f_op (A; B) |
|---|---|---|---|---|
| hold, 0 ms | 18,9; 15,4 | 53,0; 64,9 | 37%; 44% | 17,2; 13,7 |
| hold, 60 ms | 10,8; 7,3 | 92,6; 137,7 | 96%; 92% | 10,4; 6,6 |
| hold, 120 ms | 6,8; 6,8 | 147,3; 147,5 | 97%; 96% | 6,6; 6,5 |
| worker, 0 ms | 29,9; 29,8 | 33,5; 33,5 | 0%; 0% | 28,9; 28,1 |
| worker, 60 ms | 29,8; 29,8 | 33,5; 33,6 | 0%; 0% | 11,8; 11,6 |
| worker, 120 ms | 29,8; 29,9 | 33,6; 33,5 | 0%; 0% | 6,8; 6,8 |

- **Trần khung/s (giả thuyết đúng trên emulator):** khi giữ khung (`hold`), camera giao khung thưa theo thời gian bận
  (khoảng cách timestamp cảm biến 53–65 → 93–138 → 147 ms); khi trả khung ngay (`worker`), camera giao đủ ~30 khung/s,
  khoảng 33,5 ms, không khoảng nào > 50 ms, bất kể bận. Khung worker thay trong ô mỗi đoạn (A; B): 0; 8 ở bận 0,
  970; 977 ở 60 ms, 1239; 1239 ở 120 ms.
- **f_op trước → sau:** bận 60 ms 10,4 / 6,6 → 11,8 / 11,6; bận 120 ms 6,6 / 6,5 → 6,8 / 6,8; bận 0 ms 17,2 / 13,7 →
  28,9 / 28,1. Với worker ở bận 60 và 120 ms, f_op ≈ 1000 / (suy luận + bận) (B: 1000 / 83,8 = 11,9; 1000 / 144,6 =
  6,9): giới hạn là bộ nhận dạng, không còn là camera; ở bận 0, f_op 28–29 sát 30 khung/s của camera. Hold dao động
  nhiều giữa hai run (17,2 và 13,7 ở bận 0); worker ổn định. Chỉ là số emulator, không suy ra máy thật.
- **Tách độ trễ, hold bận 0** (trung vị / p95, ms; A; B): `arrive` 0,0 / 7,8; 0,0 / 10,9 · `wait` 1 / 6; 1 / 9 · `call`
  47 / 119; 55 / 167 · `toJs` 9 / 20; 9 / 20 · `core` 0 / 0 · `sensorLag` 68,9 / 152,5; 81,6 / 226,8 · trong `call`:
  `infer` 38,1 / 100,9; 43,5 / 139,2. Cộng p95 các phần (`arrive` + `wait` + `call` + `toJs`) được 153–207 ms, khớp
  `sensorLag` p95 152,5–226,8 ms: không còn khoảng trống chưa giải thích, và phần lớn nằm trong lời gọi nhận dạng (suy luận
  dưới tải camera p95 101–139 ms, so với 20–26 ms (trung vị theo bài) khi phát lại cùng `mp-full` trong `device-replay` R10; phần còn lại của
  `call` là chuyển ảnh và chờ kết quả LIVE_STREAM), rồi giao cho JS (p95 20 ms). Số 195 ms của R09 đo trên ML Kit (bản
  phát hành lúc đó); ML Kit không còn trong bản build R10 nên không đo lại được trên cùng bộ nhận dạng.
- **Giới hạn của `arrive` trên emulator:** log GFE_DIAG `sensor-clock` (`5fff620`, run 47808200372 trên `6e4239a`): các
  kết quả biết đồng hồ có tuổi khung lúc tới frame processor −3,1; −1,3; +12,6 ms, và đồng hồ monotonic ≈ realtime (lệch
  < 0,001 ms, emulator chưa ngủ). Timestamp "cảm biến" của camera emulator gần như trùng lúc giao khung, nên emulator
  **không đo được** độ trễ chụp → frame processor; máy thật đo ở lần Test Lab cuối.
- **Worker chưa có `sensorLag`:** ở cả hai run, không kết quả worker nào xác định được đồng hồ (luật chọn đồng hồ yêu cầu
  tuổi khung trong [−5 ms; 5 s]). Kết quả đầu tiên của mỗi phiên cũng không xác định được (log: tSensor sớm hơn lúc JS đọc
  2,4–3,8 s). Log chỉ có tuổi lúc JS đọc, chưa có tuổi lúc tới frame processor, nên chưa kết luận được vì sao. Ước tính
  bằng tổng các phần đo riêng (không phải số đo đầu–cuối): chuyển ảnh 3,7 + chờ trong ô 0,1 + suy luận 22,6 + giao JS 10
  ≈ 36 ms trung vị ở bận 0.
- **Crash:** run 47808200372 (`6e4239a`, chỉ thêm log so với `857dcf3`) app chết ở đoạn 3 (hold, bận 120 ms) sau 173 s:
  SIGSEGV trên luồng JS (`mqt_v_js`), PC nằm trong vùng heap (`scudo:primary`), khung kế là `libworklets.so` rồi Hermes.
  Hai run trọn vẹn trước không crash. Run trên `79e8264` (Device 47812503640) chết sau 185 s, lúc chuyển từ đoạn 3 sang đoạn 4
  (worker), với dấu khác: JS exception `[Worklets] Failed to deserialize CustomSerializable … HybridObject
  "WorkletQueueFactory" was cached, but the reference got destroyed!` khi màn camera gắn lại và `useAsyncRunner` tạo worklet
  runtime mới (lần thứ 4 trong phiên). Kể từ `2c648b4`: 2/4 run chết, hai dấu khác nhau, cả hai có `react-native-worklets`
  trên luồng JS. Nguyên nhân gốc chưa xác định; không sửa đoán khi chưa tái hiện ổn định (round log R10 mục 4.10, 8, 10).
- GPU: emulator không tạo được delegate GPU (`MediaPipeException … Calculator::Open() …`), chuỗi dự phòng chuyển sang CPU
  đúng thiết kế (GFE_DIAG `gpu-fallback`, rồi `detector-delegate` `cpu`).

## Nguồn (tài liệu chính thức)

- MediaPipe Pose Landmarker — tổng quan, Android, iOS:
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/android ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/ios
- ML Kit Pose Detection (Android): https://developers.google.com/ml-kit/vision/pose-detection/android
- ML Kit release notes: https://developers.google.com/ml-kit/release-notes
- Phiên bản `tasks-vision`: Google Maven, `com/google/mediapipe/tasks-vision/maven-metadata.xml` (dl.google.com).
- MediaPipe — cấu hình, GPU delegate, luồng: https://ai.google.dev/edge/mediapipe/solutions/setup_android ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/android (mục "Configuration options",
  "Prepare data"); ví dụ chính thức `mediapipe-samples/examples/pose_landmarker/android` (`PoseLandmarkerHelper.kt`:
  bắt `RuntimeException` khi tạo bằng GPU rồi báo lỗi).
- `MediaImageBuilder` chỉ nhận ảnh RGBA_8888 (Javadoc `com.google.mediapipe.framework.image.MediaImageBuilder`).
- Firebase Test Lab — hạn mức gói Spark (5 lượt máy thật/ngày): https://firebase.google.com/docs/test-lab/usage-quotas-pricing ;
  game loop, `--scenario-numbers`: https://firebase.google.com/docs/test-lab/android/game-loop ;
  `gcloud firebase test android run`: https://cloud.google.com/sdk/gcloud/reference/firebase/test/android/run
- QC-R08 (`docs/qc/QC-R08.md`), nhất là mục "Bổ sung sau phản biện"; MILESTONES MT-7, MT-10, MT-11 (sửa ở QC-R08).
- MediaPipe Pose Landmarker — chế độ LIVE_STREAM bỏ khung khi bận: trang Android và iOS ở trên.

## Sửa ở R23: app và bộ phát lại có thể chết, và chế độ hẹn giờ

**1. Bế tắc của bộ dọn rác với luồng khung hình của camera (ANR ở `device-smoke`, lần chạy đầu của `9cea582`).** Trace của hệ thống
(artifact 17632103030) cho thấy từ 05:58:00.945 ART báo mỗi 10 giây "Thread not suspended … com.margelo.camera.frame", kéo dài 160 giây, CPU
của app 0,1 %, rồi mới tới ANR. Vision Camera 5.1.0 gắn `@FastNative` cho 14 hàm JNI gọi ngược vào JS. Hàm loại này không cho ART dừng luồng, nên khi nó
chờ thì bộ dọn rác chờ theo và mọi luồng Java đứng lại. App vá bản 5.1.0, bỏ `@FastNative` ở cả 14 tệp (`.yarn/patches`, `9c796b8`), có test
giữ bản vá. (Bản đầu của mục này viết "đúng như bản 5.2.0" là sai: 5.2.0 chỉ bỏ ở 3 tệp. R24 bỏ bản vá, xem mục "Sửa ở R24".) Còn một khả năng chưa loại: nếu luồng khung hình tự chờ mãi vì lý do khác thì hình camera
vẫn đứng, nhưng cả app không đứng theo nữa.

**2. Bộ giải mã phát lại (`ReplayDecoder`).** Có hai lỗi khác nhau:

- *Tranh chấp trong code của app:* `next()` chạy sau `close()` thì ném `IllegalStateException`. Nay hai hàm dùng chung một khoá, và `next()`
  sau khi đóng trả về "hết". Chỉ ảnh hưởng bản dựng phòng thử; app người dùng không phát lại video.
- *Dịch vụ giải mã của emulator chết:* SIGSEGV trong `C2GoldfishAvcDec::removePts`. Bộ giải mã của app báo lỗi vì dịch vụ kia đã mất. Nay nó mở
  lại, giải mã từ đầu tới khung cuối đã trả, kiểm thời điểm của khung đó rồi đọc tiếp (tối đa 3 lần mỗi clip); số lần mở lại in ở mỗi shard (`replay decoder restarts: N`).

Job `replay-decoder` chạy test lặp trên emulator ở mọi PR: 300 lần mở, đọc, và đóng trong lúc `next()` đang chạy.

**3. Chưa sửa, chờ PM:** `react-native-worklets` 0.9.1 đôi khi làm app sập trên luồng JS (SIGABRT/SIGSEGV, khoảng 3 trong 50 lần chạy từ R10).
Bản 0.9.3 sửa đúng chỗ trong vết sập. Đổi thư viện nằm ngoài R23. *Sửa ở R24, xem mục dưới.*

**4. Chế độ hẹn giờ vì máy chậm nay tự thoát.** Trước R23, máy chậm dưới `F_MIN` quá 2 giây thì cả phần còn lại của hiệp chạy bằng hẹn giờ, dù
máy đã nhanh lại. Nay máy nhanh lại đủ 2 giây (`LOW_FPS_MS`, cùng độ dài với lúc vào) thì app đếm tiếp. Trong lúc hẹn giờ, app không kết hiệp hay đọc số
theo số đếm, và thông báo nêu tốc độ thấp đã gây ra nó. Khoảng thời gian không đếm được cộng vào "camera bỏ lỡ" ở phần tổng kết (ADR-0033).
Chế độ hẹn giờ vì khớp rung quá nhiều (`noisy`) vẫn giữ tới hết hiệp như cũ. Các ngưỡng không đổi.

## Sửa ở R24: thư viện camera thay cho bản vá (QC-R23 mục 5.2)

`react-native-vision-camera` và các gói đi kèm lên 5.2.5, `react-native-worklets` lên 0.9.3, bỏ bản vá của app. Mỗi lỗi có commit sửa của chính tác giả:

| Lỗi | Commit chính thức | Có từ bản |
|---|---|---|
| `@FastNative` ở 3 trong 14 hàm gọi ngược vào JS | vision-camera `d4760a05` (#4102, Nitro 0.36.3) | 5.2.0 |
| `@FastNative` ở mọi hàm còn lại: "fix ANR in Frame Output `std::recursive_mutex`" | vision-camera `8103cb97` (#4112, Nitro 0.36.4) | 5.2.1 |
| CameraX hết luồng để chạy | vision-camera `1a69f290` (#4218) | 5.2.4 |
| App sập trên luồng JS lúc đóng: hàm từ xa sống lâu hơn module | worklets `2951eb065a` (#9789) | 0.9.3 |
| Cùng chỗ đó: kiểm rồi mới dùng trong hàm huỷ | worklets `a8aab0c3a7` (#9790) | 0.9.3 |

Đếm trong mã đã cài: 5.1.0 có 14 tệp `@FastNative`, 5.2.0 có 11, từ 5.2.1 có 0. `nativeDeps.test.ts` giữ phiên bản tối thiểu và con số 0 đó.

**Đo:** lần chạy 51729105335 (`361c6f8`) dựng một APK rồi chạy `camera-pipeline` 50 lượt trên 10 máy ảo: 50 đạt, 0 lần sập, 0 ANR, 0 lần "Thread not suspended". QC đòi
10 lượt liền; với tỉ lệ sập cũ khoảng 3 trên 50, 10 lượt sạch vẫn xảy ra 54 % số lần chỉ nhờ may, còn 50 lượt sạch thì 4,5 %. Workflow tạm đã gỡ. **Giới hạn:** máy ảo x86_64,
camera giả; máy thật chờ lần Test Lab cuối. 5.2.5 kéo theo CameraX 1.7.0-rc02, một bản ứng viên, không phải bản chính thức.
