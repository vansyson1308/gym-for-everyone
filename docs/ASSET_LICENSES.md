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
| squat/pushup/lunge/situp/lateral-raise-mmfit-w16-s*, neg-mmfit-w16-rest* (19 clip, split dev) | https://zenodo.org/records/7672767/files/w16_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | từng hiệp theo `w16_labels.csv` ±0,5 s; 2 đoạn nghỉ 20 s | `4fcd63e9d4b0a0758841224b9c45391c4ba02d9093aafc65232ab67975191966` | `fixtures/*/` (PM, 05/12) |
| squat/pushup/lunge/situp/lateral-raise-mmfit-w19-s*, neg-mmfit-w19-rest* (15 clip, split holdout) | https://zenodo.org/records/7672767/files/w19_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | như trên, theo `w19_labels.csv` | `8f387910a830757ce91df0301ed4d8b607c589d355ba3158917185823635fd36` | `fixtures/*/` (PM, 05/12) |
| jumping-jack-mmfit-w16-s1…s4 (chưa trích) | https://zenodo.org/records/7672767/files/w16_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | như trên | theo `w16_labels.csv` | như trên | chờ ExerciseDef jumping-jack (M2) |
| squat-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (7,1 s) | `2440985661c3533a4ce78472b0f4577dbdf023aff3f8f9a225bbb5ff8071b1e9` | `fixtures/squat/` (R02) |
| shoulder-press-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Shoulder_press_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (6,9 s) | `c0ffde36fca4e9702460ffe35ce2dea50f4c0a5ad9ef426d134466a45d0e3b7a` | `fixtures/shoulder-press/` (R02) |
| situp-wmc-nesnad-a | https://commons.wikimedia.org/wiki/File:Situps-tokyoarea-2018.webm | Wikimedia Commons | CC BY 4.0 | Nesnad | cả clip (9.8 s) | `fbdda4c8afea5a61b6858e42d70b7112e685f79bbaa6a9bac8cab5a0a558ca20` | `fixtures/situp/` (R02) |
| pushup-mixkit-50763 | https://mixkit.co/free-stock-video/a-black-man-doing-pushups-on-a-yoga-mat-50763/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (10.3 s) | `987840d53f9f9d99979e4f7afecc0dd83e6799dcb14ba80d3f9bbb9aded3db30` | `fixtures/pushup/` (R02) |
| pushup-mixkit-50761 | https://mixkit.co/free-stock-video/a-young-black-man-does-push-ups-on-the-balcony-50761/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (11.6 s) | `8f0113f7fce2ef7fe76634a6dd9f492ad93cf121670e0029f5a711b871a16503` | `fixtures/pushup/` (R02) |
| pushup-mixkit-50762 | https://mixkit.co/free-stock-video/a-young-man-doing-a-pushup-routine-on-the-balcony-50762/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (13.1 s) | `d6bd1a2685ecb281b25b81f2d4a4a0c4561feff0069b69d730f38ecf38ec529d` | `fixtures/pushup/` (R02) |
| squat-mixkit-52116 | https://mixkit.co/free-stock-video/a-young-toned-woman-wearing-snugly-sportsware-doing-squats-at-52116/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (5.5 s) | `d773630f8184b7977de9efc17b3d655e94626e2ef741f08e88b8402b8d559e30` | `fixtures/squat/` (R02) |
| squat-mixkit-52106 | https://mixkit.co/free-stock-video/a-young-woman-wearing-a-black-sportswear-outfit-performs-squats-52106/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (12.2 s) | `6374eb89ef36cf1a09bca688d03278774f220cf9ef3a08ee8a94a97fc23d42a1` | `fixtures/squat/` (R02) |
| squat-mixkit-752 | https://mixkit.co/free-stock-video/woman-doing-squats-752/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (14.5 s) | `9f67faf1f7c7fec76f9461723b49c71bd7b4d5b5dade6c4c0e8c927cc089e477` | `fixtures/squat/` (R02) |
| lunge-mixkit-52112 | https://mixkit.co/free-stock-video/a-young-woman-clad-in-snugly-black-sportswear-doing-lunges-52112/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (7.7 s) | `fc3a7e6b1516bbd9aa3c96ef60a8ad969e5aba850fa80881ca2551446b906298` | `fixtures/lunge/` (R02) |
| neg-mixkit-52101 | https://mixkit.co/free-stock-video/muscular-man-doing-lunges-at-gym-52101/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (22.8 s) | `c5f4bf34a8ca92b42d9b36c04de50be36543fab2dbb53b941bf2026a8bd40027` | `fixtures/_negative/` (R02) |
| situp-mixkit-4591 | https://mixkit.co/free-stock-video/girl-doing-sit-ups-lying-on-the-floor-4591/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (12.4 s) | `d8adfc02e31aa642c9939656abe91cb2ee9fa3e31e3aeeba48ef88c7134271b1` | `fixtures/situp/` (R02) |
| shoulder-press-mixkit-42899 | https://mixkit.co/free-stock-video/woman-exercising-with-small-dumbbells-42899/ | Mixkit | Mixkit Stock Video Free License | Mixkit | cả clip (11.5 s) | `197e65e2f865d01bc80043fb17e3a807c30271a25dcd74eefd252b169a7217b6` | `fixtures/shoulder-press/` (R02) |

Ghi chú R02:

- Mixkit có hai loại license. Chỉ dùng clip ghi "Mixkit Stock Video Free License" trên trang của clip (cho phép thương
  mại, chỉnh sửa, phân phối; không bắt buộc ghi công). Bỏ qua mọi clip "Mixkit Restricted License" (chỉ dự án cá nhân).
  Trang Mixkit không ghi tên tác giả, nên cột tác giả ghi "Mixkit".
- Các clip đã tải, xem và loại vì không dùng được (không trích, không commit): Mixkit 52082 (squat, cận cảnh nửa trên,
  không thấy chân), 5048 (push-up, cận cảnh đầu), 52098 (lunge, góc thấp, không thấy bàn chân), 5355 (sit-up, cận
  mặt). Pexels và Pixabay trả 403 từ môi trường cloud (BLOCKED, xem round log R02).

### Ghi chú MM-Fit và Mendeley (PM, 05/12/2026)

- **MM-Fit** (Strömbäck, Huang, Radu, *MM-Fit: Multimodal Deep Learning for Automatic Exercise Logging Across Sensing Devices*, IMWUT 4(4), 2020; video: doi:10.5281/zenodo.7672767; nhãn: https://s3.eu-west-2.amazonaws.com/vradu.uk/mm-fit.zip). CC BY 4.0, ghi công như trên. Thay đổi: cắt theo hiệp, chỉ giữ toạ độ khớp đã bỏ điểm mặt chi tiết; không phân phối video. Số rep lấy từ nhãn của dataset.
- **Multi-View Fitness Exercise Video Dataset (Good/Bad Form)**, Mendeley Data, doi:10.17632/kgbb3yn47p.2, CC BY 4.0. 26 người, 7 bài, 3 góc máy, nhãn form đúng/sai ở mức clip; mặt người đã được làm mờ sẵn. Đã đăng ký làm nguồn cho fixture lỗi form (M1-7) — builder gắn nhãn ở R03, xem `docs/prompts/R03.md`. File lấy lẻ từ `Dataset Exercise-wise.zip` (đọc từng file trong zip bằng HTTP range, không cần tải cả 3,1 GB).
