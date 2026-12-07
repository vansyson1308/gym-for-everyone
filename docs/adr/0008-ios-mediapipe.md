# ADR-0008: iOS chuyển sang MediaPipe Pose Landmarker full; Apple Vision chỉ làm dự phòng cuối

- Trạng thái: **Đề xuất** (bản khung, R09). Spike ở R10; ADR thành "Chấp nhận" hoặc "Bỏ" theo tiêu chí ở cuối file.
- Liên quan: ADR-0006 vòng 3 (một họ model cho hai nền tảng, chuỗi dự phòng), QC-R08 mục "Bổ sung sau phản biện" (mục 1
  của phần "sai hoặc thiếu", mục 1 và 5 của "Quyết định PM"), MILESTONES M1-9, MT-9, MT-10, MT-11.

## Bối cảnh

- App iOS hiện chạy **Apple Vision** (`VNDetectHumanBodyPoseRequest`, 19 khớp), đổi sang chỉ số MediaPipe theo
  `packages/core/src/appleVision.ts`. Vision không có gót (`heel`) và mũi chân (`foot_index`). Vì vậy:
  - plank `kneeClearance` cần `foot_index`: red-team của QC-R08 mô phỏng Apple Vision trên fixture, plank lệch **82,2 s**;
  - `squat.heelsLifting` không đo được, `calf-raise` không chạy được.
- Fixture, eval Node và mọi ngưỡng của core được đo trên landmark **MediaPipe Pose Landmarker full**. Android đã chạy
  cùng model (ADR-0006). Giữ iOS trên Vision nghĩa là hai nguồn sự thật cho độ chính xác (trái luật 7).
- Hiện trạng code iOS (`ios/NitroPoseExercises.swift`, đọc ở R09; sửa ở R10):
  - Mỗi khung tạo một `VNDetectHumanBodyPoseRequest` mới và một `VNImageRequestHandler`, gọi `perform` **đồng bộ** trên
    luồng frame processor.
  - `inferenceMs` đo bằng `CFAbsoluteTimeGetCurrent()`.
  - Từ R09, `t` của `PoseFrame` lấy từ timestamp của khung (VisionCamera `frame.timestamp`), không còn `Date.now()`.
  - CI iOS chỉ build simulator (`build-ios`), không có phát lại, không có số đo.

## Quyết định đề xuất

1. iOS dùng **MediaPipe Pose Landmarker full** (`pose_landmarker_full.task`, cùng file và sha256 với fixture và Android).
   Camera ở chế độ `.liveStream` (`detectAsync`, kết quả qua `liveStreamResultHandler`); phát lại ở chế độ `.video`
   (`detect(videoFrame:timestampInMilliseconds:)`, timestamp tăng dần). Đầu vào: `MPImage(pixelBuffer:)` từ
   `CMSampleBufferGetImageBuffer` của khung VisionCamera.
2. Delegate: thử GPU (Metal, `Delegate.gpu`) rồi CPU (`Delegate.cpu`, mặc định trên iOS). Hành vi rơi về như Android
   (ADR-0006 vòng 2), ghi `GFE_DIAG`.
3. **Apple Vision chỉ là dự phòng cuối** trước chế độ hẹn giờ: khi MediaPipe không tạo được hoặc f_op < f_min. Vision chạy
   với **bảng khớp riêng** (core, R09 bước c): bài hoặc luật cần khớp Vision không có thì bị chặn hoặc tắt, có lý do.
4. Cùng hợp đồng `PoseFrame`, cùng TS core, cùng `eval:fixtures`. Fixture theo nguồn của app iOS được chấm bằng
   `eval:fixtures` (MT-9).

## Rủi ro đã biết

| Rủi ro | Bằng chứng | Hệ quả |
|---|---|---|
| **CocoaPods dừng ở 1.0.1, bản 1.3.0 chỉ có SPM** | API trunk CocoaPods (`trunk.cocoapods.org/api/v1/pods/MediaPipeTasksVision`, đọc 06/12/2026): bản cuối `1.0.1` (11/11/2026). Trang cài đặt iOS chính thức chỉ hướng dẫn SPM (`from: "1.3.0"`), không còn nhắc CocoaPods. Blog CocoaPods: trunk chuyển sang chỉ đọc, ngày dự kiến 02/12/2026, "no new versions or pods will be added to trunk" | Pod `MediaPipeTasksVision` sẽ không có bản mới. Dùng 1.0.1 qua CocoaPods thì lệch bản với Android (`tasks-vision` 0.10.32) và không nâng được. Dùng SPM thì phải đưa gói Swift vào một dự án React Native dựng bằng CocoaPods |
| **Helper `spm_dependency` của React Native cảnh báo lỗi link** | `node_modules/react-native/scripts/cocoapods/spm.rb` (RN 0.85.3) in: "Pod … is using swift package(s) … with static linking, this might cause linker errors. Consider using USE_FRAMEWORKS=dynamic" | Có thể phải chuyển sang `USE_FRAMEWORKS=dynamic`; ảnh hưởng mọi pod khác (Nitro, VisionCamera). Phải thử ở spike |
| **Không có slice simulator x86_64** | Trang cài đặt iOS: "supports 64-bit iOS simulators (`arm64` on Apple Silicon) and devices (`arm64`). Intel (`x86_64`) simulators … are not supported" | Job `build-ios` và phát lại iOS phải chạy trên runner macOS **arm64** (Apple Silicon) |
| **App tăng khoảng 40 MB chưa nén** | Ước lượng của QC-R08 (thư viện MediaPipe Tasks + model full 9,4 MB); chưa đo | Đo ở spike (kích thước `.app` và IPA) |
| Mức iOS tối thiểu | Trang cài đặt: "iOS device or simulator with at least iOS 15.0"; Podfile của app: iOS 16 | Không chặn. Ma trận MT-11 cần máy yếu nhất cho iOS 16 (A11) |
| Không có máy iOS thật trước lần chạy cuối | Test Lab iOS cần IPA ký (có thể cần Apple Developer Program); anh Sơn quyết khi tới bước đó | Hiệu năng iOS thật chỉ có ở lần chạy cuối; trước đó dựa vào phát lại iOS trên simulator arm64 (chỉ so tương đối) |

## Hiện trạng đường iOS (đọc ở R09, chưa sửa)

Đọc `ios/NitroPoseExercises.swift` (`detectPoseIOS`) ở commit R09; chưa chạy trên máy iOS nào (CI không có phát lại iOS).

- **Suy luận đồng bộ trong worklet:** `VNImageRequestHandler.perform([request])` chạy ngay trên luồng của async runner
  VisionCamera và chặn tới khi có kết quả; khung đến lúc đó bị bỏ (`dropFramesWhileBusy`).
- **Tạo request mới cho mỗi khung:** `VNDetectHumanBodyPoseRequest()` và `VNImageRequestHandler` được tạo lại mỗi lần gọi,
  không tái dùng giữa các khung. Chi phí tạo chưa đo.
- **Thời gian suy luận** đo bằng `CFAbsoluteTimeGetCurrent()` (đồng hồ treo tường, có thể nhảy khi đồng bộ giờ). Nên đổi sang
  đồng hồ đơn điệu ở R10.
- **Timestamp:** từ R09, `PoseFrame.t` lấy từ `frame.timestamp` của VisionCamera (giây, đồng hồ host của
  `CMSampleBuffer`) đổi ra ms. `GfeDevice.sensorClocksMs()` trả `CACurrentMediaTime()` (cùng đồng hồ host) cho cả hai
  trường, để đo độ trễ cảm biến → sự kiện như Android. Phần này được test logic trên Node và build qua job `build-ios` của CI
  (simulator); chưa chạy trên máy iOS.
- Sửa ở R10 cùng spike MediaPipe iOS: tái dùng request, đo trên đồng hồ đơn điệu, cân nhắc chuyển suy luận ra hàng đợi riêng.

## Kế hoạch spike (R10)

1. Nhánh riêng. Thêm `MediaPipeTasksVision` (SPM, bản 1.3.0, khớp bản Android nếu R10 nâng Android lên 1.3.0) qua
   `spm_dependency` trong podspec của module. Thử lần lượt link tĩnh rồi `USE_FRAMEWORKS=dynamic`.
2. CI: job `build-ios` chuyển sang runner macOS arm64; build Debug và Release cho simulator arm64.
3. Viết `detectPoseIOS` bằng `PoseLandmarker` (`.liveStream` cho camera, `.video` cho phát lại), đổi landmark sang
   `PoseFrame` như Android. Tạo landmarker một lần, không tạo mỗi khung.
4. Phát lại iOS trong CI (MT-9): `AVAssetReader` → cùng bộ nhận dạng → cùng TS core; chạy bộ clip dev; xuất landmark
   `<id>.ios-mp-full.landmarks.json.gz`; chấm bằng `eval:fixtures --detector ios-mp-full`.
5. Đo kích thước `.app` trước và sau.

**Tiêu chí chấp nhận** (tất cả):

- Build Debug và Release xanh trên runner arm64, không cảnh báo link chưa giải quyết.
- Phát lại iOS trên simulator: landmark so với export `mp-full` Android lệch trung vị ≤ 0,01, p95 ≤ 0,03 (cùng phép đo
  `landmarkDrift` của ADR-0006 vòng 2); cổng G1 của ADR-0006 vòng 3 đạt trên export iOS.
- App tăng ≤ 60 MB chưa nén.
- Không gửi dữ liệu ra ngoài (luật 5): kiểm như Android, không có thư viện ghi log gửi đi.

**Tiêu chí bỏ** (một trong các điều sau, sau tối đa một round spike):

- Không build được Release trên arm64 bằng cả link tĩnh lẫn `USE_FRAMEWORKS=dynamic`.
- `USE_FRAMEWORKS=dynamic` làm hỏng Nitro hoặc VisionCamera mà không có cách sửa trong một round.
- Landmark iOS lệch khỏi Android quá ngưỡng trên.

Bỏ thì iOS giữ Apple Vision với bảng khớp riêng (bài và luật không đo được bị chặn hoặc tắt), ghi rõ giới hạn sản phẩm
trên iOS, và ADR này chuyển "Bỏ".

## Nguồn (tài liệu chính thức)

- MediaPipe Tasks — cài đặt iOS (SPM, iOS ≥ 15, chỉ simulator arm64, delegate CPU/GPU Metal):
  https://developers.google.com/edge/mediapipe/solutions/setup_ios
- Pose Landmarker iOS (chế độ `.image`/`.video`/`.liveStream`, `detectAsync`, `liveStreamResultHandler` chạy trên hàng
  đợi nền tuần tự, `MPImage(pixelBuffer:)`, timestamp tăng dần):
  https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/ios
- CocoaPods trunk chỉ đọc (30/11/2024, cập nhật 05/2025): https://blog.cocoapods.org/CocoaPods-Specs-Repo/
- API trunk CocoaPods, danh sách bản `MediaPipeTasksVision`: https://trunk.cocoapods.org/api/v1/pods/MediaPipeTasksVision
- React Native 0.85.3 `scripts/cocoapods/spm.rb` (`spm_dependency`, cảnh báo link tĩnh).
