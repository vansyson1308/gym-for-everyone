# ADR-0003: TS core chạy trên JS thread, native chỉ trả landmark

- Trạng thái: Chấp nhận (PM duyệt ở QC-R02, 05/12/2026). Đề xuất bởi builder ở R02.
- Liên quan: SPEC §4 (kiến trúc), §5 (hợp đồng `PoseFrame`), §6 (chỉ số); MILESTONES M1 (AC M1-1, M1-9); ADR-0001, ADR-0002.

## Bối cảnh

Upstream đếm rep và chấm form trong Swift/Kotlin (hai bản logic song song, mỗi bản ~700 dòng). Luật vàng số 7 yêu cầu
logic bài tập nằm trong TypeScript core thuần (`packages/core`), một nguồn sự thật cho cả iOS và Android, test được bằng
Node. PM chốt ở brief R02: native chỉ trả `PoseFrame`; builder chọn nơi chạy TS core với ràng buộc:

1. Camera giữ nguyên fps (không được làm chậm luồng camera/preview).
2. Độ trễ từ frame tới sự kiện rep ≤ 150 ms.
3. Có cách đo trên máy thật cho M1-9.

Luồng dữ liệu có sẵn (VisionCamera v5 + react-native-worklets 0.9):

- `useFrameOutput({ onFrame })` chạy worklet trên luồng frame của camera.
- `useAsyncRunner()` chạy worklet trên một luồng nền riêng; khi đang bận thì `runAsync` trả `false` và frame bị bỏ
  (camera không bị chặn).
- `scheduleOnRN(fn, data)` từ bất kỳ worklet runtime nào đẩy dữ liệu (đã serialize) sang JS thread của React Native.

## Các lựa chọn

### A. Chạy TS core trong worklet (luồng async runner), chỉ gửi sự kiện về JS

- Ưu: không phải chuyển 33 landmark mỗi frame qua luồng; độ trễ thấp nhất (bỏ một bước nhảy luồng).
- Nhược:
  - `ExerciseEngine` là class có trạng thái (bộ lọc One Euro, gate, tracker). Worklet runtime không chia sẻ heap với JS,
    nên mọi class/hàm của core phải được "workletize": thêm chỉ thị `'worklet'` vào code core, hoặc đóng gói engine
    thành worklet object. Cả hai cách đều làm `packages/core` phụ thuộc vào plugin Babel của react-native-worklets.
    Điều này trái tinh thần luật 7: TS thuần, test bằng Node.
  - Muốn đổi bài, đổi ngôn ngữ, đọc `summary()` đều phải nhảy luồng ngược lại.
  - Lỗi trong worklet khó debug hơn trên máy thật.

### B. Chạy TS core trên JS thread với tần số giới hạn và backpressure (chọn)

- Worklet frame: ghi `tFrame = Date.now()`, giao frame cho async runner. Async runner bận thì bỏ frame.
- Async runner:
  - gọi `detectPoseAndroid/IOS(frame)` (đồng bộ, native);
  - cập nhật shared value để vẽ khung xương (Skia, luồng UI);
  - nếu JS không còn kết quả đang chờ và đã qua ≥ 33 ms kể từ lần gửi trước, gửi `{pose, tFrame, tDetected}` sang JS
    bằng `scheduleOnRN`. Có watchdog 500 ms phòng khi JS không xác nhận.
- JS thread:
  - `poseFrameFromDetector` → `ExerciseEngine.process` → sự kiện → UI và cue;
  - xác nhận (nhả cờ bận) sau khi xử lý xong.
- Ưu:
  - `packages/core` giữ nguyên là TS thuần, chạy y hệt trong Jest, trong `yarn eval:fixtures` và trên máy thật. Một
    nguồn sự thật.
  - Tối đa một kết quả "đang bay" tới JS, nên JS bận (render, GC) chỉ làm mất kết quả cũ chứ không dồn hàng đợi.
    Độ trễ không tăng dần theo thời gian.
  - Camera và vẽ khung xương không phụ thuộc JS thread.
- Nhược:
  - Thêm một bước nhảy luồng (ước tính vài ms, đo được: xem "Cách đo").
  - Engine nhận ≤ 30 kết quả/giây. Đủ cho bài tập: rep nhanh nhất trong catalog ~600 ms, `minPhaseMs` 100 ms.
  - Phần đo thời gian của engine dùng `tFrame` (lúc frame tới worklet), không dùng lúc JS nhận, nên tốc độ (velocity),
    tempo và thời gian giữ không bị méo bởi độ trễ nhảy luồng.

### C. Gửi landmark về JS mỗi frame, không giới hạn

Loại: khi JS bận, hàng đợi `scheduleOnRN` dồn lên, độ trễ tăng không giới hạn.

## Quyết định

Chọn **B**.

### Native

- Native (Kotlin ML Kit, Swift Apple Vision) chỉ còn `initialize(model)`, `release()`, `isReady()`, `model`,
  `detectPoseAndroid(frame)` và `detectPoseIOS(frame)`. Hai hàm detect trả `NativePose | undefined`:
  33 landmark thứ tự MediaPipe `{x,y,z,v}`, `width`, `height`, `mirrored`, `inferenceMs`.
- Toàn bộ logic đếm rep, luật form, posture gate trong Swift/Kotlin đã bị xoá.
- Bảng map Apple Vision 19 khớp → MediaPipe nằm ở `packages/core/src/appleVision.ts`. Test `nativeMapping.test.ts`
  đọc bảng trong `ios/NitroPoseExercises.swift` và so khớp; bảng ML Kit trong Kotlin cũng được kiểm.
  `neck`/`root` không có điểm MediaPipe tương ứng nên bị bỏ. Upstream map `neck` vào 10 (`mouth_right`) và `root` vào
  33 (ngoài mảng), đều sai.
- Android không còn clamp toạ độ vào [0,1]. Khớp ra ngoài mép ảnh giữ vị trí thật, và core quyết định dựa vào
  `v` (visibility).
- `t` và `src` do JS gắn (`poseFrameFromDetector`). Timestamp của VisionCamera khác đơn vị giữa hai nền tảng, nên dùng
  `Date.now()` ở worklet cho nhất quán.

### Model ML Kit

- Mặc định: model base (`pose-detection`).
- Công tắc "Model chính xác cao" (màn Thử nghiệm) gọi `initialize('accurate')`, dùng `AccuratePoseDetectorOptions`
  (`pose-detection-accurate`). Cả hai model đều đóng gói trong APK, nên APK tăng thêm. Số đo nằm ở round log R02
  (so kích thước APK debug trên CI trước/sau).
- iOS: Apple Vision chỉ có một model. Công tắc chỉ được ghi nhận, không đổi gì.

## Cách đo trên máy thật (M1-9)

Màn camera demo có bảng "Đo hiệu năng" (bật/tắt ở màn Thử nghiệm). Bảng cập nhật mỗi giây, cửa sổ 300 mẫu gần nhất.

Các mốc thời gian (`Date.now()`, ms):

| Mốc | Ý nghĩa |
|---|---|
| `tFrame` | frame tới worklet `onFrame` |
| `tDetected` | native detector trả kết quả (`inferenceMs` = thời gian trong detector, đo bằng đồng hồ native) |
| `tJs` | JS thread nhận kết quả |
| `tEvent` | `ExerciseEngine.process` xong; sự kiện REP_DONE/FORM_FAULT có sẵn cho UI |

Bảng hiển thị:

- **Frame → sự kiện** (`tEvent − tFrame`): trung bình và p95. **Tiêu chí M1-9: p95 ≤ 150 ms.**
- Tách phần: nhận diện (`inferenceMs`), chuyển luồng (`tJs − tDetected`), core (`tEvent − tJs`).
- **Sự kiện rep: p95** riêng cho các frame sinh ra REP_DONE, và số rep đã đo.
- Tần số: số kết quả core xử lý mỗi giây, và số lần detector chạy mỗi giây.
- Model đang dùng.

Kịch bản đề xuất cho anh Sơn:

1. Thử nghiệm → bật bảng đo (mặc định đã bật).
2. Vào camera demo, chọn Squat, đặt máy nghiêng 2,5 m, tập 20 rep.
3. Bấm Dừng: màn kết quả giữ nguyên bảng đo. Chụp màn hình.
4. Lặp lại với "Model chính xác cao" bật.
5. Ghi tên máy, phiên bản Android, độ sáng phòng.

Giới hạn của phép đo:

- `tFrame` là lúc frame tới worklet, không phải lúc cảm biến chụp. Độ trễ cảm biến → worklet (thường 1–2 frame,
  khoảng 30–60 ms) không nằm trong số đo. Nếu QC muốn tính cả phần này, so `frame.timestamp` với đồng hồ hệ thống sẽ
  được thêm ở M1-9 sau khi xác định đơn vị timestamp trên từng nền tảng.
- Độ trễ cảm nhận (thấy mình đứng lên → số rep đổi trên màn hình) có thêm một frame render, khoảng 16 ms. Có thể kiểm
  bằng quay slow-motion bằng máy thứ hai.

## Hệ quả

- `packages/core` không import React Native, không cần plugin worklets. toàn bộ test Node chạy trực tiếp trên engine thật.
- Camera fps không phụ thuộc engine. Khi detector chậm hơn camera, async runner bỏ frame. Đã có số "nhận diện
  khung/giây" để thấy điều này.
- Upstream `src/config/*.ts` và 41 preset `*_CONFIG` bị xoá khỏi thư viện, chuyển sang `content/exercises/*.json`.
  Gói vẫn giữ tên `react-native-nitro-pose-exercises` và tên Nitro module `NitroPoseExercises` (luật 12), không publish.
- Nếu M1-9 đo p95 > 150 ms trên máy tầm trung, phương án dự phòng:
  1. Giảm độ phân giải frame đưa vào ML Kit (resizer có sẵn).
  2. Chuyển sang A chỉ cho phần đếm rep, giữ core TS bằng cách bundle core thành worklet. Việc này cần ADR mới.
