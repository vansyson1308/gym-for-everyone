# ADR-0006: Chọn bộ nhận dạng tư thế của app — ML Kit hay MediaPipe Pose Landmarker

- Trạng thái: **Tiêu chí** viết và commit ở R07 bước a, **trước khi đo**. Phần "Kết quả đo" và "Quyết định" điền ở
  R07 bước d; không sửa phần tiêu chí sau khi thấy số. Chờ QC duyệt.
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

_(Điền ở R07 bước d.)_

## Quyết định

_(Điền ở R07 bước d.)_

## Nguồn (tài liệu chính thức)

- MediaPipe Pose Landmarker — tổng quan, Android, iOS:
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/android ,
  https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/ios
- ML Kit Pose Detection (Android): https://developers.google.com/ml-kit/vision/pose-detection/android
- ML Kit release notes: https://developers.google.com/ml-kit/release-notes
- Phiên bản `tasks-vision`: Google Maven, `com/google/mediapipe/tasks-vision/maven-metadata.xml` (dl.google.com).
