# Sổ đăng ký license (code, model, dữ liệu, video nguồn)

Mọi thứ đưa vào repo hoặc dùng để tạo dữ liệu trong repo phải có một dòng ở đây. Video nguồn không commit, chỉ đăng ký.

## Code & thư viện

| Thành phần | Nguồn | License | Cách dùng |
|---|---|---|---|
| react-native-nitro-pose-exercises | https://github.com/Gautham495/react-native-nitro-pose-exercises | MIT | Bản fork gốc của repo |
| VieNeu-TTS | https://github.com/pnnbao97/VieNeu-TTS | Apache-2.0 | Sinh voice pack offline (không đóng gói model vào app) |
| srt-whiteboard-animation (tts.py) | https://github.com/vansyson1308/srt-whiteboard-animation | MIT | Tham khảo/tái sử dụng cách gọi VieNeu |
| react-native-body-highlighter | https://github.com/HichamELBSI/react-native-body-highlighter | MIT | Bản đồ cơ (nếu dùng) |
| free-exercise-db | https://github.com/yuhonas/free-exercise-db | Unlicense | Dữ liệu cơ chính/phụ tham khảo (không dùng ảnh) |
| MediaPipe Pose Landmarker | https://github.com/google-ai-edge/mediapipe | Apache-2.0 | Chỉ dùng trong `tools/` (offline) |
| Google ML Kit Pose Detection | https://developers.google.com/ml-kit | Điều khoản Google APIs | Phát hiện tư thế trên Android |
| Apple Vision | iOS SDK | Điều khoản Apple | Phát hiện tư thế trên iOS |
| React Native 0.85 | https://github.com/facebook/react-native | MIT | Nền tảng app |
| react-native-vision-camera (+ -resizer, -worklets) | https://github.com/mrousavy/react-native-vision-camera | MIT | Camera, frame processor |
| react-native-nitro-modules, react-native-nitro-image | https://github.com/mrousavy/nitro | MIT | Cầu nối native (Nitro) |
| @shopify/react-native-skia | https://github.com/Shopify/react-native-skia | MIT | Vẽ khung xương, logo, avatar (M4) |
| react-native-reanimated, react-native-worklets | https://github.com/software-mansion/react-native-reanimated | MIT | Animation, worklet |
| TypeScript (compiler API) | https://github.com/microsoft/TypeScript | Apache-2.0 | `tools/i18n` quét chuỗi hard-code; typecheck |
| react-native-mmkv | https://github.com/mrousavy/react-native-mmkv | MIT | **Dự kiến (M2, chưa cài)** — cài đặt, ký ức HLV (ADR-0002) |
| @op-engineering/op-sqlite | https://github.com/OP-Engineering/op-sqlite | MIT | **Dự kiến (M2, chưa cài)** — lịch sử tập (ADR-0002) |
| react-native-audio-api | https://github.com/software-mansion/react-native-audio-api | MIT | **Dự kiến (M3, chưa cài)** — phát/ghép clip giọng (ADR-0002) |
| react-native-tts | https://github.com/ak1394/react-native-tts | MIT | **Dự kiến (M3, chưa cài)** — TTS hệ thống dự phòng (ADR-0002) |
| Google ML Kit Pose Detection Accurate (`pose-detection-accurate:18.0.0-beta5`) | https://developers.google.com/ml-kit/vision/pose-detection | Điều khoản Google APIs | Model "chính xác cao" (công tắc ở màn Thử nghiệm, R02, ADR-0003) |
| ajv | https://github.com/ajv-validator/ajv | MIT | `yarn validate:content`: kiểm JSON Schema (dev) |
| tsx | https://github.com/privatenumber/tsx | MIT | Chạy script TS trong `tools/` (dev) |
| MediaPipe (Python, `mediapipe==1.3.0`), OpenCV (`opencv-contrib-python`), NumPy, PyYAML | PyPI | Apache-2.0 / Apache-2.0 / BSD-3-Clause / MIT | `tools/fixtures` (offline, venv, không đóng gói) |
| Model `pose_landmarker_full.task` (float16, bản 1) | https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task | Apache-2.0 | Trích landmark cho fixtures; không commit, tải vào `.cache/`; sha256 `5134a3aa…11b1` (đủ trong `tools/fixtures/manifest.yaml`) |

Ghi chú M0: đã gỡ `pose_landmarker_lite.task` (MediaPipe, Apache-2.0, 5,7 MB) khỏi `example/android/app/src/main/assets`
vì app không dùng (Android dùng ML Kit); gỡ `lucide-react-native` (ISC) vì không dùng.

## Tài sản tự tạo trong repo

| Tài sản | Đường dẫn | License | Ghi chú |
|---|---|---|---|
| Icon tạm (quả tạ, vector) | `example/assets/icon/gfe-icon.svg`, `example/android/app/src/main/res/drawable/ic_launcher_foreground.xml`, `example/ios/.../AppIcon-1024.png` | MIT | Tự vẽ ở R01; PNG iOS render từ SVG |
| Fixture tổng hợp `standing-still` | `fixtures/_synthetic/standing-still.landmarks.json` (+ `.labels.json`) | MIT | Toạ độ dựng bằng tay, không từ video/người thật |
| Định nghĩa bài tập | `content/exercises/*.json` | MIT | Chuyển từ 41 cấu hình `src/config/*.ts` của upstream (MIT, xem NOTICE) bằng `tools/content/convert-upstream.ts` (R02), rồi tinh chỉnh |
| Nhãn fixture | `fixtures/**/*.labels.json` | MIT | Do builder gắn nhãn bằng mắt từ khung hình video nguồn |

Dữ liệu landmark trích từ video CC BY là tác phẩm phái sinh: ghi công tác giả và license nằm trong `meta.source` của
từng file `.landmarks.json` và trong bảng dưới. Không dùng nguồn CC BY-SA (điều kiện chia sẻ tương tự lan sang dữ liệu
của repo) hay nguồn không rõ license.

## Video nguồn (fixtures & motion)

| id | URL | Nền tảng | License | Tác giả | Đoạn dùng | sha256 | Dùng cho |
|---|---|---|---|---|---|---|---|
| squat-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (7,1 s) | `2440985661c3533a4ce78472b0f4577dbdf023aff3f8f9a225bbb5ff8071b1e9` | `fixtures/squat/` (R02) |
| shoulder-press-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Shoulder_press_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (6,9 s) | `c0ffde36fca4e9702460ffe35ce2dea50f4c0a5ad9ef426d134466a45d0e3b7a` | `fixtures/shoulder-press/` (R02) |
