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

Ghi chú M0: đã gỡ `pose_landmarker_lite.task` (MediaPipe, Apache-2.0, 5,7 MB) khỏi `example/android/app/src/main/assets`
vì app không dùng (Android dùng ML Kit); gỡ `lucide-react-native` (ISC) vì không dùng.

## Tài sản tự tạo trong repo

| Tài sản | Đường dẫn | License | Ghi chú |
|---|---|---|---|
| Icon tạm (quả tạ, vector) | `example/assets/icon/gfe-icon.svg`, `example/android/app/src/main/res/drawable/ic_launcher_foreground.xml`, `example/ios/.../AppIcon-1024.png` | MIT | Tự vẽ ở R01; PNG iOS render từ SVG |
| Fixture tổng hợp `standing-still` | `fixtures/_synthetic/standing-still.json` | MIT | Toạ độ dựng bằng tay, không từ video/người thật |

## Video nguồn (fixtures & motion)

| id | URL | Nền tảng | License | Tác giả | Đoạn dùng | sha256 | Dùng cho |
|---|---|---|---|---|---|---|---|
