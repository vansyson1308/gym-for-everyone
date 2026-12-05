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
| plank-dvids-840093-a (dev) | https://www.dvidshub.net/video/840093/acft-prep-plank | DVIDS | Public domain (U.S. Government work) | Spc. William China, Sgt. Bertha Smith, U.S. Army Central | 5,0–9,1 s | `9f2f8d29aa3426952985c74e5f657453a27b65cc320eacc49bfb671bbea9122e` | `fixtures/plank/` (PM, QC-R03) |
| squat/pushup/lunge/situp/lateral-raise-mmfit-w16-s*, neg-mmfit-w16-rest* (19 clip, split dev) | https://zenodo.org/records/7672767/files/w16_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | từng hiệp theo `w16_labels.csv`, từ 3,0 s trước tới 1,5 s sau (R03; trước đó ±0,5 s); 2 đoạn nghỉ 20 s | `4fcd63e9d4b0a0758841224b9c45391c4ba02d9093aafc65232ab67975191966` | `fixtures/*/` (PM, 05/12) |
| squat/pushup/lunge/situp/lateral-raise-mmfit-w19-s*, neg-mmfit-w19-rest* (15 clip, split dev; holdout tới R03) | https://zenodo.org/records/7672767/files/w19_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | như trên (−3,0 s / +1,5 s), theo `w19_labels.csv` | `8f387910a830757ce91df0301ed4d8b607c589d355ba3158917185823635fd36` | `fixtures/*/` (PM, 05/12) |
| squat/pushup/lunge/situp-mmfit-w20-s*, neg-mmfit-w20-rest* (14 clip, split holdout, nhánh `data/holdout-v2`) | https://zenodo.org/records/7672767/files/w20_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | như trên (−3,0 s / +1,5 s), theo `w20_labels.csv`; 2 đoạn nghỉ 20 s | `32f5581b2e4f096d915b4c04ade6eccd3e12796d7e0732efe13636964cd4dd7f` | `fixtures/*/` (PM, QC-R03) |
| squat/pushup/lunge/situp-mmfit-w05-s*, neg-mmfit-w05-rest* (14 clip, split holdout, nhánh `data/holdout-v2`) | https://zenodo.org/records/7672767/files/w05_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | David Strömbäck, Sangxia Huang, Valentin Radu | như trên, theo `w05_labels.csv`; 2 đoạn nghỉ 20 s | `612b3f4f4ba09c558bc53bc7e99df1a1ff0b9201d806db5fff6bf12fdbd3a835` | `fixtures/*/` (PM, QC-R03) |
| plank-dvids-825280-a/b/c (split holdout, nhánh `data/holdout-v2`) | https://www.dvidshub.net/video/825280/forearm-plank | DVIDS | Public domain (U.S. Government work) | Staff Sgt. Randall Moose, 301st Fighter Wing | 8,0–26,0 s; 36,2–50,0 s; 74,2–156,4 s | `fd9faaca3b52db86f15a4e0de0456eca693239a5173a54a33f916dcf464ac5f7` | `fixtures/plank/` (PM, QC-R03) |
| jumping-jack-mmfit-w16-s1…s4 (chưa trích) | https://zenodo.org/records/7672767/files/w16_rgb.mp4 | Zenodo (MM-Fit) | CC BY 4.0 | như trên | theo `w16_labels.csv` | như trên | chờ ExerciseDef jumping-jack (M2) |
| squat-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (7,1 s) | `2440985661c3533a4ce78472b0f4577dbdf023aff3f8f9a225bbb5ff8071b1e9` | `fixtures/squat/` (R02) |
| shoulder-press-wmc-fitnessscape-a | https://commons.wikimedia.org/wiki/File:Shoulder_press_-_exercise_demonstration_video.webm | Wikimedia Commons | CC BY 3.0 | FitnessScape | cả clip (6,9 s) | `c0ffde36fca4e9702460ffe35ce2dea50f4c0a5ad9ef426d134466a45d0e3b7a` | `fixtures/shoulder-press/` (R02) |
| situp-wmc-nesnad-a | https://commons.wikimedia.org/wiki/File:Situps-tokyoarea-2018.webm | Wikimedia Commons | CC BY 4.0 | Nesnad | cả clip (9.8 s) | `fbdda4c8afea5a61b6858e42d70b7112e685f79bbaa6a9bac8cab5a0a558ca20` | `fixtures/situp/` (R02) |
| squat-mendeley-s001-good-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/2d1ab70a-2d69-4fa0-945f-8b74b4d2a6bf/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/side/subject_001_squat_good_side.mp4`) | `44ff1ddfce1f197b67a4cf3434fefb7f1ef695269e00725021c70299676978a0` | `fixtures/squat/` (R03) |
| squat-mendeley-s001-bad-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/463181cd-dec8-4adb-8f07-f962a1131d02/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/side/subject_001_squat_bad_side.mp4`) | `06d7eea19599aacef66fd50da985d10074e42fc87b70bf135993f66f682c0ce5` | `fixtures/squat/` (R03) |
| pushup-mendeley-s001-good-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/f5b3d804-89f5-42b4-af6e-6debedaf3f11/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/good/side/subject_001_push_up_good_side.mp4`) | `816e914603f479ef2b28eadb66d268f675f103c17e1f28cb9159f0694d79f17b` | `fixtures/pushup/` (R03) |
| pushup-mendeley-s001-bad-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/e4c377dd-525c-4dde-97f2-6f6ef4971256/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/bad/side/subject_001_push_up_bad_side.mp4`) | `6b15b5def051b84e6e21b17cc3c2ad1202a3e0c4cc67caea442db4a42b1238db` | `fixtures/pushup/` (R03) |
| squat-mendeley-s002-good-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/cc5ef28d-1070-4e03-aaee-46b1be7a661c/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/side/subject_002_squat_good_side.mp4`) | `62d4c84c1b61e1456a576a8bff3ac7caccf08a5ca9b01a6c467a0cfd8afb1bc8` | `fixtures/squat/` (R03) |
| squat-mendeley-s002-bad-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/1297274a-6cea-4057-964e-e541bf19dc9b/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/side/subject_002_squat_bad_side.mp4`) | `0240235c9f4de6b2c9bb14dcc7f43e427404ce780e8ed3fd30dad733baf3ea7f` | `fixtures/squat/` (R03) |
| pushup-mendeley-s002-good-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/116a40d3-cdb3-4bc8-957d-67b17fb6108f/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/good/side/subject_002_push_up_good_side.mp4`) | `f8f93dc6e015927824b359e6ef1f86234993cf4cd7b4b0c2f48a3de169ba81f0` | `fixtures/pushup/` (R03) |
| pushup-mendeley-s002-bad-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/d3e9a78a-8f96-4692-949a-635a7eacd686/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/bad/side/subject_002_push_up_bad_side.mp4`) | `c520b1a64145f8bc04e4bae508de311516a9b6c10b49a0e7ad3517444ab53c13` | `fixtures/pushup/` (R03) |
| squat-mendeley-s003-good-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/c347abfd-9502-4a31-bf26-d3e4e83901a9/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/side/subject_003_squat_good_side.mp4`) | `4ff946dd993b1d89f269f0b3f9ed0bb2d1c6cc81b53c52af18fc389a6c58c582` | `fixtures/squat/` (R03) |
| squat-mendeley-s003-bad-side (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/c9a783a1-b539-486b-8722-ef6ac4213603/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/side/subject_003_squat_bad_side.mp4`) | `888529846af807fa85034599023917523f9c1523ab77e7b196aa1d602fd285db` | `fixtures/squat/` (R03) |
| squat-mendeley-s007-good-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/13f1bfa6-0d87-48e8-9e0f-be4d0ff0f07e/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/side/subject_007_squat_good_side.mp4`) | `129ce457add43a26860ed55026fa17572ac554807a2227a42b0bd4f06b017d3a` | `fixtures/squat/` (R03) |
| squat-mendeley-s007-bad-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/5bf5b583-3a01-4de7-bf71-d18d9be0aa55/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/side/subject_007_squat_bad_side.mp4`) | `9eeccf208f2ee07605079d51416ce6d71fe6a4379ff4022b700df0b286038385` | `fixtures/squat/` (R03) |
| squat-mendeley-s010-good-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/308e2078-2144-412a-84e0-6f8b9f5d236b/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/side/subject_010_squat_good_side.mp4`) | `b9f0e763f3bb6e50fabba68f477873477ab8f5f1cd4597719d1c5f53b446a6a1` | `fixtures/squat/` (R03) |
| squat-mendeley-s010-bad-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/a8bb30f6-d5f6-4976-8784-874635bb003a/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/side/subject_010_squat_bad_side.mp4`) | `cba356008a1a37f5efa75d5dec06cf30487bf3b39af10eef0242e46daf7bc732` | `fixtures/squat/` (R03) |
| pushup-mendeley-s010-good-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/26a8c353-2296-4a17-b361-7a969a9f97bc/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/good/side/subject_010_push_up_good_side.mp4`) | `c27c0902c088272c38abdfd2fbcfe129f6a725239e95aec2365947adb63e4700` | `fixtures/pushup/` (R03) |
| pushup-mendeley-s010-bad-side (split dev; holdout tới R03) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/e10ce457-945a-4768-859c-01457f3d4b73/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/push_up/bad/side/subject_010_push_up_bad_side.mp4`) | `ae4a76ada4af2bcf14a524d68b43d86f4ae10675459836fdefd24b5ac3645bfb` | `fixtures/pushup/` (R03) |
| squat-mendeley-s002-good-front (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/196a3b6c-8fa5-4a37-a4c1-704f8e177ae2/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/good/front/subject_002_squat_good_front.mp4`) | `ebd2ea52a0f15d576114a88fe2b6dfee31f10d6e8eee9f5824aedd4264a62d18` | `fixtures/squat/` (R03) |
| squat-mendeley-s002-bad-front (split dev) | https://data.mendeley.com/public-files/datasets/kgbb3yn47p/files/5d3c3b50-db7f-42d4-a35a-6a56b7fef1df/file_downloaded | Mendeley Data | CC BY 4.0 | Duddela Sai Prashanth và cộng sự (Multi-View Fitness Exercise Video Dataset) | cả clip (`Dataset Exercise-wise/squat/bad/front/subject_002_squat_bad_front.mp4`) | `ad87c6e302bcd013a5526996118833d039484db36bd7934c4e2ab67403e20005` | `fixtures/squat/` (R03) |

Ghi chú R02:

- License các clip Commons ở trên kiểm qua `extmetadata` của trang file.
- Pexels và Pixabay trả 403 từ môi trường cloud ở R02; từ QC-R02 hai nguồn này bị cấm (kho stock, luật 3).

### Đã gỡ (QC-R02)

Lý do: Mixkit buộc người dùng tuân theo Acceptable Use Policy của Envato. Chính sách này cấm dùng tài sản để huấn
luyện, phát triển hoặc cải thiện mô hình AI hay thuật toán machine learning, kể cả gián tiếp. Trích landmark rồi tinh
chỉnh bộ đếm rep có rủi ro rơi vào điều cấm này.

Ở R03 đã xoá toàn bộ 10 fixture gốc Mixkit (landmarks + nhãn) và các mục tương ứng trong `tools/fixtures/manifest.yaml`.
Repo không còn dữ liệu nào trích từ Mixkit. PR #3 sẽ được squash merge để lịch sử `main` không chứa dữ liệu này.

| id | URL | License (lúc dùng) | Đoạn dùng | Trạng thái |
|---|---|---|---|---|
| pushup-mixkit-50763 | https://mixkit.co/free-stock-video/a-black-man-doing-pushups-on-a-yoga-mat-50763/ | Mixkit Stock Video Free License | cả clip (10.3 s) | `fixtures/pushup/` (R02) → đã xoá ở R03 |
| pushup-mixkit-50761 | https://mixkit.co/free-stock-video/a-young-black-man-does-push-ups-on-the-balcony-50761/ | Mixkit Stock Video Free License | cả clip (11.6 s) | `fixtures/pushup/` (R02) → đã xoá ở R03 |
| pushup-mixkit-50762 | https://mixkit.co/free-stock-video/a-young-man-doing-a-pushup-routine-on-the-balcony-50762/ | Mixkit Stock Video Free License | cả clip (13.1 s) | `fixtures/pushup/` (R02) → đã xoá ở R03 |
| squat-mixkit-52116 | https://mixkit.co/free-stock-video/a-young-toned-woman-wearing-snugly-sportsware-doing-squats-at-52116/ | Mixkit Stock Video Free License | cả clip (5.5 s) | `fixtures/squat/` (R02) → đã xoá ở R03 |
| squat-mixkit-52106 | https://mixkit.co/free-stock-video/a-young-woman-wearing-a-black-sportswear-outfit-performs-squats-52106/ | Mixkit Stock Video Free License | cả clip (12.2 s) | `fixtures/squat/` (R02) → đã xoá ở R03 |
| squat-mixkit-752 | https://mixkit.co/free-stock-video/woman-doing-squats-752/ | Mixkit Stock Video Free License | cả clip (14.5 s) | `fixtures/squat/` (R02) → đã xoá ở R03 |
| lunge-mixkit-52112 | https://mixkit.co/free-stock-video/a-young-woman-clad-in-snugly-black-sportswear-doing-lunges-52112/ | Mixkit Stock Video Free License | cả clip (7.7 s) | `fixtures/lunge/` (R02) → đã xoá ở R03 |
| neg-mixkit-52101 | https://mixkit.co/free-stock-video/muscular-man-doing-lunges-at-gym-52101/ | Mixkit Stock Video Free License | cả clip (22.8 s) | `fixtures/_negative/` (R02) → đã xoá ở R03 |
| situp-mixkit-4591 | https://mixkit.co/free-stock-video/girl-doing-sit-ups-lying-on-the-floor-4591/ | Mixkit Stock Video Free License | cả clip (12.4 s) | `fixtures/situp/` (R02) → đã xoá ở R03 |
| shoulder-press-mixkit-42899 | https://mixkit.co/free-stock-video/woman-exercising-with-small-dumbbells-42899/ | Mixkit Stock Video Free License | cả clip (11.5 s) | `fixtures/shoulder-press/` (R02) → đã xoá ở R03 |

Bốn clip Mixkit đã tải, xem và loại ở R02 (52082, 5048, 52098, 5355) chưa từng được trích hay commit.

### Ghi chú MM-Fit và Mendeley (PM, 05/12/2026)

- **MM-Fit** (Strömbäck, Huang, Radu, *MM-Fit: Multimodal Deep Learning for Automatic Exercise Logging Across Sensing Devices*, IMWUT 4(4), 2020; video: doi:10.5281/zenodo.7672767; nhãn: https://s3.eu-west-2.amazonaws.com/vradu.uk/mm-fit.zip). CC BY 4.0, ghi công như trên. Thay đổi: cắt theo hiệp, chỉ giữ toạ độ khớp đã bỏ điểm mặt chi tiết; không phân phối video. Số rep lấy từ nhãn của dataset.
- **Multi-View Fitness Exercise Video Dataset (Good/Bad Form)**, Mendeley Data, doi:10.17632/kgbb3yn47p.2, CC BY 4.0. 26 người, 7 bài, 3 góc máy, nhãn form đúng/sai ở mức clip; mặt người đã được làm mờ sẵn. Đã đăng ký làm nguồn cho fixture lỗi form (M1-7) — builder gắn nhãn ở R03, xem `docs/prompts/R03.md`. File lấy lẻ từ `Dataset Exercise-wise.zip` (đọc từng file trong zip bằng HTTP range, không cần tải cả 3,1 GB). *Builder, R03:* API công khai của Mendeley Data phục vụ từng file của thư mục `Dataset Exercise-wise/` riêng lẻ (URL `public-files/.../file_downloaded`, có sha256), nên không cần đọc range trong zip; mỗi mục manifest ghi `source_file`. 36 clip (người s001–s004, s007, s010, s013, s016) đã đăng ký trong manifest; 18 clip có nhãn và landmark được commit (bảng trên), 18 clip còn lại ghi `excluded: <lý do>` trong manifest, không commit landmark.

### Ghi chú DVIDS và holdout niêm phong (PM, QC-R03)

- **DVIDS** (Defense Visual Information Distribution Service): video do nhân viên chính phủ Mỹ làm trong công vụ, trang từng video ghi "PUBLIC DOMAIN". Chỉ dùng video quay một người, máy cố định, thấy đủ khớp mà luật của bài cần. Đã xem và loại: 640254, 679630 (màn hình chia đôi, hai người); 871026 (đoạn đúng có hai người chồng nhau, đoạn lỗi quay cận làm mất mắt cá); 753559 (đoạn plank quá ngắn, nhiều góc).
- **Holdout cũ** (MM-Fit w19, Mendeley s007/s010) đã bị xem khi đo ở R03, nên chuyển sang `split: dev`. **Holdout mới** nằm ở nhánh `data/holdout-v2`: chỉ merge ở bước đo cuối của round; xem `docs/qc/QC-R03.md`.
