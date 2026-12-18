# ADR-0017: Dải màu và ma trận của khung đưa vào bộ nhận dạng Android

- Trạng thái: **Đã quyết định** (R14 phần A): phương án 1. Viết trước khi sửa code; mục "Đo" và "Quyết định" điền sau lần
  chạy Device 50191923916 (engine `c0e7cbc`) trên emulator của CI.
- Liên quan: R13 phần E b (`docs/rounds/R13.md` §4.10), ADR-0005 (phòng thử thiết bị), ADR-0006 (MediaPipe full).
- Code: `android/src/main/java/com/margelo/nitro/nitroposeexercises/YuvToArgb.kt` (`YuvMath`, `YuvCoeffs`, `RangeRule`),
  `ReplayDecoder.kt`, `MediaPipePose.kt`, `NitroPoseExercises.kt`, `FrameStats.kt`; bản tham chiếu và test:
  `tools/device/colourRange.ts`, `tools/device/__tests__/colourRange.test.ts`; đo: `tools/device/probeSources.ts`,
  `tools/device/frameStats.ts`.

## Bối cảnh

R13 (E b) đo thống kê từng khung ở đầu vào bộ nhận dạng và thấy app Android đổi YUV → RGB **luôn** bằng công thức BT.601
dải hẹp (limited: Y 16–235), kể cả khi video khai báo dải đầy (full: Y 0–255). Ba clip `dark` của R13 là dải đầy
(ffprobe `yuvj420p`, `color_range=pc`, `bt470bg`; MediaCodec `KEY_COLOR_RANGE` = 1, `KEY_COLOR_STANDARD` = 2). Công thức
dải hẹp kẹp mọi Y < 16 về đen, nên khung tối mất gần hết chi tiết, trong khi trình duyệt đổi đúng BT.601 full. Camera
điện thoại đi qua cùng hàm (`MediaPipePose.convert` → `YuvToArgb` → `YuvMath.toArgb`), nên lỗi không chỉ ở phát lại.

Tài liệu chính thức (đọc ngày 17/12/2026):

- `MediaFormat` (<https://developer.android.com/reference/android/media/MediaFormat>): `KEY_COLOR_RANGE` "An optional
  key describing the range of the component values of the video content"; `COLOR_RANGE_FULL` = 1 ("Y, Cr and Cb
  component values range from 0 to 255 for 8-bit content"), `COLOR_RANGE_LIMITED` = 2 ("Y component values range from
  16 to 235 for 8-bit content", "This is the default for video content"). `KEY_COLOR_STANDARD`: `COLOR_STANDARD_BT709`
  = 1, `COLOR_STANDARD_BT601_PAL` = 2, `COLOR_STANDARD_BT601_NTSC` = 4, `COLOR_STANDARD_BT2020` = 6. Trang không nói bộ
  giải mã có bắt buộc đặt hai khoá này ở định dạng ra hay không, nên chúng có thể vắng.
- `DataSpace` (<https://developer.android.com/reference/android/hardware/DataSpace>): `getRange(int)`,
  `getStandard(int)`; `RANGE_FULL` ("all values for Y, Cb and Cr from 0 to 2^b-1"), `RANGE_LIMITED` ("16/256*2^b to
  235/256*2^b for Y"); `DATASPACE_JFIF` = `STANDARD_BT601_625` + `TRANSFER_SMPTE_170M` + `RANGE_FULL` ("Same model as
  BT.601-625, but all values (Y, Cb, Cr) range from 0 to 255").
- `Image.getDataSpace()` (<https://developer.android.com/reference/android/media/Image>): trả "either 0 or a
  combination of" các hằng `DataSpace`; 0 nghĩa là không khai báo.
- `ImageFormat.YUV_420_888` (<https://developer.android.com/reference/android/graphics/ImageFormat#YUV_420_888>): "a
  generic YCbCr format … with 8 bits per color sample"; không nói gì về dải hay ma trận.
- Camera: tài liệu HAL (`camera3.h`, <https://android.googlesource.com/platform/hardware/libhardware/+/refs/heads/main/include_all/hardware/camera3.h>)
  chỉ nói "For most formats, dataSpace defines the color space of the image data"; `graphics-base-v1.0.h` định nghĩa
  `HAL_DATASPACE_V0_JFIF` = BT601_625 + SMPTE_170M + RANGE_FULL. **Không tìm được** văn bản chính thức nói luồng
  YUV_420_888 của camera mặc định là JFIF. Vì vậy app không được giả định dải của camera.
- MediaPipe Tasks Java (`AndroidPacketCreator.createImage(MPImage)`,
  <https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/java/com/google/mediapipe/framework/AndroidPacketCreator.java>):
  ảnh kiểu `MediaImage` chỉ được nhận khi `getFormat() == PixelFormat.RGBA_8888`, nếu không thì ném
  `UnsupportedOperationException("Android media image must use RGBA_8888 config.")`. Tức là MediaPipe không tự đổi màu
  từ YUV_420_888.
- `MediaMetadataRetriever.getFrameAtIndex` (<https://developer.android.com/reference/android/media/MediaMetadataRetriever>):
  nền tảng giải mã và đổi màu ra `Bitmap`; trang không nói dùng công thức nào.
- CameraX `ImageAnalysis` đầu ra RGBA_8888 (`ImageProcessingUtil.convertYUVToRGB` → `nativeConvertAndroid420ToABGR`,
  libyuv): libyuv có ba bộ hằng "kYuvI601Constants; // BT.601", "kYuvJPEGConstants; // BT.601 full",
  "kYuvH709Constants; // BT.709"; chưa xác minh được hàm CameraX gọi dùng bộ nào. Dù bộ nào, đó là **một** công thức
  cố định, không đọc dải của khung.

## Câu hỏi

Đổi màu khung YUV_420_888 (camera và phát lại) sang bitmap RGB cho MediaPipe thế nào cho **đúng màu** với mọi dải và ma
trận mà nguồn khai báo, và làm gì khi nguồn không khai báo.

## Phương án

1. **Bộ đổi của dự án, chọn công thức theo dải và ma trận khai báo.** Giữ `YuvToArgb` (đã có, đã đo tốc độ từ R08),
   thay hằng số cố định bằng bộ hệ số tính từ (dải, ma trận). Phát lại: dải/ma trận lấy từ `KEY_COLOR_RANGE` /
   `KEY_COLOR_STANDARD` của định dạng ra bộ giải mã. Camera: từ `Image.getDataSpace()` (`DataSpace.getRange` /
   `getStandard`) khi có. Không khai báo: luật (c) bên dưới.
2. **Nền tảng đổi màu, không công thức viết tay.**
   - 2a. MediaPipe `MediaImageBuilder` với `Image` YUV của bộ giải mã/camera: theo mã nguồn MediaPipe ở trên thì bị từ
     chối (chỉ nhận RGBA_8888). Vẫn thử trên emulator và ghi lại.
   - 2b. MediaCodec → `SurfaceTexture` → shader GLES `samplerExternalOES` → `glReadPixels`: cần khoảng vài trăm dòng EGL
     viết tay (nhiều hơn phương án 1); đổi màu do driver GPU làm, trên emulator là bộ dựng hình phần mềm, không đại diện
     cho máy thật. Không dựng (xem "Lý do").
   - 2c. `MediaMetadataRetriever.getFrameAtIndex`: nền tảng tự giải mã và đổi màu. Chỉ dùng được cho phát lại (camera
     không có file). Đo trên emulator: thời gian và độ đúng màu.
   - 2d. CameraX đầu ra RGBA_8888 (libyuv): chỉ cho camera, một công thức cố định (xem trên), không đo được trên phát
     lại. Không dựng.

Phương án 0 (hiện tại, luôn BT.601 limited) được đo cùng để so.

## Tiêu chí chọn (viết trước khi đo)

Theo thứ tự ưu tiên:

1. **Đúng màu**: trên 3 clip `dark` của R13 và 3 clip sạch, bitmap đưa vào MediaPipe khớp giải mã tham chiếu (ffmpeg,
   libavcodec) đổi bằng công thức đúng với thẻ màu của file: lệch độ sáng trung bình ≤ 1 mức **ở mọi khung**. Phương án
   nào không đạt thì loại. Phương án chỉ dùng được cho phát lại mà không cho camera chỉ được chọn kèm một phương án khác
   cho camera.
2. **Ít code viết tay hơn.**
3. **Nhanh hơn**: thời gian đổi một khung trên emulator (trung vị và p95, cùng lần chạy, cùng clip).

## Luật (c): khung không khai báo dải (viết trước khi đo)

Áp dụng khi phát lại mà định dạng ra bộ giải mã không có `KEY_COLOR_RANGE` ∈ {1, 2}, và khi camera mà
`Image.getDataSpace()` = 0, có phần dải không xác định, hoặc máy chưa có API này.

- Thống kê mỗi khung: `o` = tỉ lệ mẫu Y (lấy mỗi hàng thứ 4, mỗi cột thứ 4 trong vùng crop) có Y < 16 hoặc Y > 235.
  Dải hẹp không dùng các mức này cho nội dung ảnh (đen 16, trắng 235); dải đầy dùng chúng khi cảnh có vùng tối hoặc sáng.
- Cửa sổ: trung bình `o` của N = 30 khung gần nhất (khoảng 1 giây ở 30 fps; lúc đầu là các khung đã có).
- Trạng thái đầu: **limited** (MediaFormat: "This is the default for video content").
- Có trễ (hysteresis): đang limited, chuyển full khi trung bình cửa sổ ≥ `T_hi`; đang full, về limited khi trung bình
  cửa sổ ≤ `T_lo`, với `T_lo` < `T_hi`.
- Ma trận khi không khai báo: BT.601 (JFIF và hai nhóm nguồn dev dùng BT.601; xem bảng ở R14). Chỉ ảnh hưởng màu, không
  ảnh hưởng độ sáng Y.
- **Cách lấy ngưỡng từ dữ liệu (a)**, trước khi nhìn số:
  - nhóm limited = nguồn dev khai báo `tv`; nhóm full = nguồn dev khai báo `pc`; đo trên 90 khung đầu của mỗi clip;
  - `L_max` = tỉ lệ `o` lớn nhất của **một khung** trong nhóm limited (cận trên của mọi cửa sổ trong nhóm đó);
  - `T_lo` = `L_max`, `T_hi` = 2 × `L_max`;
  - báo cáo trên nhóm full: bao nhiêu clip có trung bình `o` ≥ `T_hi` (luật nhận ra), và các clip còn lại có `o` bao
    nhiêu (cảnh không có vùng tối/sáng: đọc nhầm thành limited chỉ làm tăng tương phản khoảng 1,16 lần, không kẹp đen);
  - nếu thiếu một nhóm thì ghi rõ và **không** đoán ngưỡng; luật khi đó giữ limited.
- Ca nguy hiểm (cảnh tối, dải đầy, đọc nhầm thành limited, chính là lỗi R13) là ca có nhiều Y < 16, tức `o` lớn, nên
  luật nhận ra; ca luật bỏ sót là ca sai số nhỏ.

## Công thức

Với (Kr, Kb) của ma trận (BT.601: 0,299 / 0,114; BT.709: 0,2126 / 0,0722; BT.2020: 0,2627 / 0,0593) và dải
(full: y0 = 0, sy = 1, sc = 1; limited: y0 = 16, sy = 255/219, sc = 255/224):

- R = sy·(Y − y0) + 2(1 − Kr)·sc·(V − 128)
- G = sy·(Y − y0) − 2(1 − Kb)Kb/Kg·sc·(U − 128) − 2(1 − Kr)Kr/Kg·sc·(V − 128), Kg = 1 − Kr − Kb
- B = sy·(Y − y0) + 2(1 − Kb)·sc·(U − 128)

Hệ số nhân 1024 rồi làm tròn; tính bằng số nguyên, cộng 512 rồi dịch 10 bit, kẹp 0–255. Mẫu màu gần nhất như cũ. Bộ hệ
số và luật (c) có một bản tham chiếu TypeScript có test (`tools/device/colourRange.ts`); test so hằng số của bản Kotlin
với bản tham chiếu, nên hai bản không lệch nhau.

## Đo

**Nguồn dev (a).** 38 nguồn (ffprobe, `tools/device/probeSources.ts`, bảng đủ ở `docs/rounds/R14.md`): 28 khai báo `pc`
(dải đầy: 27 Mendeley HEVC `yuvj420p`, MM-Fit w20 H.264 `yuvj420p`), 7 khai báo `tv` (MM-Fit w16, w19, DVIDS 825280,
Mendeley s002 góc trước, hai video Wikimedia Commons), 3 không khai báo (MM-Fit w05 MPEG-4, DVIDS 840093, Wikimedia
Commons VP8). Ma trận khai báo: `bt470bg` (BT.601) ở mọi nguồn `pc`; `bt709` hoặc `bt470bg` ở nguồn `tv`.

**Ngưỡng luật (c), lấy theo cách đã viết trước.** Đo trên 90 khung đầu mỗi clip sạch (mặt Y thô, mọi mẫu):

| Nhóm | Clip | Trung bình `o` mỗi clip (min–max) | `o` lớn nhất của một khung | Clip có trung bình ≥ `T_hi` |
|---|---|---|---|---|
| `tv` (dải hẹp) | 37 | 0,022% – 0,384% | **0,466%** (= `L_max`, wmc shoulder-press) | 0 |
| `pc` (dải đầy) | 39 | 1,87% – 31,6% | 40,7% | **39/39** |
| không khai báo | 14 | 0,010% – 0,108% | 0,185% | 0 (luật đọc là limited) |

→ `T_lo` = `L_max` = 0,00466, `T_hi` = 2 × `L_max` = 0,00932 (`RULE_T_LO`/`RULE_T_HI` trong `colourRange.ts`, `T_LO`/`T_HI`
trong `YuvToArgb.kt`). Cả 39 clip dải đầy đều có trung bình `o` trên `T_hi` (thấp nhất gấp 2 lần), nên nếu bỏ thẻ dải thì
luật vẫn nhận ra chúng. Luật đọc 14 clip không khai báo là limited; hai trong ba nguồn của chúng có Y nhỏ nhất 5 và 6
(hợp dải hẹp), nguồn thứ ba (VP8) có Y nhỏ nhất 0 nhưng tỉ lệ ngoài 16–235 chỉ 0,108%.

**Độ đúng màu và thời gian (tiêu chí 1 và 3).** Emulator x86_64 API 34, lần chạy Device 50191923916, 3 clip `dark`
(dải đầy) và 3 clip sạch (1 dải đầy, 1 dải hẹp khai báo, 1 không khai báo). Tham chiếu: giải mã ffmpeg cùng file, đổi bằng
công thức đúng với thẻ màu (không khai báo: luật c). Lệch = |độ sáng TB của bitmap − tham chiếu| từng khung.

| Clip | Phương án | Khung ≤ 1 mức | Lệch lớn nhất | Thời gian trung vị / p95 (ms) |
|---|---|---|---|---|
| pushup s004 bad `dark` (pc) | 0 (luôn BT.601 limited) | 0/382 | 11,60 | 2,47 / 2,90 |
| | **1 (bộ đổi theo dải/ma trận)** | **382/382** | 0,00 | 2,48 / 2,85 |
| | 2c (MediaMetadataRetriever) | 382/382 | 0,00 | 5,36 / 9,15 |
| squat s001 bad `dark` (pc) | 0 | 0/474 | 10,78 | 1,54 / 1,78 |
| | **1** | **474/474** | 0,00 | 1,48 / 1,79 |
| | 2c | 474/474 | 0,00 | 3,51 / 6,64 |
| squat s003 bad `dark` (pc) | 0 | 0/444 | 11,06 | 2,42 / 2,87 |
| | **1** | **444/444** | 0,00 | 2,39 / 2,69 |
| | 2c | 444/444 | 0,00 | 4,90 / 9,08 |
| squat s001 bad sạch (pc) | 0 | 0/474 | 7,63 | 2,04 / 2,37 |
| | **1** | **474/474** | 0,00 | 1,97 / 2,27 |
| | 2c | 474/474 | 0,00 | 2,00 / 5,64 |
| squat mmfit w05 s1 (không khai báo) | 0 | 660/660 | 0,00 | 2,04 / 2,35 |
| | **1** (luật c → limited) | **660/660** | 0,00 | 1,97 / 2,26 |
| | 2c | 660/660 | 0,01 | 1,58 / 1,80 |
| squat mmfit w16 s1 (tv) | 0 | 1202/1202 | 0,00 | 2,10 / 3,03 |
| | **1** | **1202/1202** | 0,00 | 2,01 / 2,75 |
| | 2c | 1202/1202 | 0,03 | 1,79 / 2,65 |

Thời gian 2c là một lô 30 khung chia số khung, gồm cả giải mã; phương án 0 và 1 chỉ là bước đổi màu. Bitmap thật đưa vào
MediaPipe (đường phát lại của app sau khi sửa) khớp tham chiếu ở mọi khung của cả 6 clip (lệch lớn nhất 0,00).

- **2a** (`MediaImageBuilder` với `Image` YUV của bộ giải mã): `UnsupportedOperationException: Android media image must
  use RGBA_8888 config.` ở mọi lần thử, đúng như mã nguồn MediaPipe. Loại.
- **2b** (shader GLES) và **2d** (CameraX RGBA_8888): không dựng (lý do ở "Phương án").

## Quyết định

**Phương án 1**: bộ đổi màu của dự án chọn hệ số theo dải và ma trận khai báo (phát lại: `KEY_COLOR_RANGE` /
`KEY_COLOR_STANDARD`; camera: `Image.getDataSpace()`), luật (c) khi không khai báo.

- Tiêu chí 1 (đúng màu): 1 và 2c đạt ở mọi khung; 0 trượt mọi khung của 4 clip dải đầy; 2a không chạy. 2c chỉ dùng được
  cho phát lại, nên phải đi kèm 1 cho camera.
- Tiêu chí 2 (ít code viết tay): 1 một mình ít code hơn 1 + 2c (2c thêm một đường giải mã thứ hai chỉ cho phát lại).
- Tiêu chí 3 (nhanh): không cần xét vì tiêu chí 2 đã quyết. Ghi lại: 1 nhanh hơn 2c ở 4/6 clip theo cả trung vị và p95
  (chậm hơn ở hai clip dải hẹp, 0,2–0,5 ms), nhưng thời gian 2c gồm cả giải mã nên hai số không cùng phạm vi.

## Hệ quả

- Toạ độ khớp tham chiếu `mp-full` của dev đổi (khung tối không còn bị kẹp đen); sinh lại trong một commit riêng kèm bảng
  trước/sau từng clip (R14 phần A e).
- Lần chạy thiết bị cuối (trước M6-6) đo dải màu của camera máy thật: dải khai báo (`getDataSpace`) và tỉ lệ Y < 16
  (`docs/TESTING.md`).
- iOS và web: chỉ kiểm tra và ghi lại có cùng lỗi hay không; R14 không sửa iOS. Kết quả (đọc code, R14; không đo trên máy):
  - **iOS: không cùng lỗi.** `ios/NitroPoseExercises.swift` đưa thẳng `CVPixelBuffer` của camera vào Vision
    (`VNImageRequestHandler(cvPixelBuffer:)`), không có hàm đổi YUV → RGB viết tay. Dải nằm trong chính mã định dạng
    của buffer (`420v` dải hẹp, `420f` dải đầy), Vision đọc nó. iOS không có bộ giải mã phát lại riêng. Chưa đo được vì
    không có máy iOS trong phòng thử.
  - **Web: không cùng lỗi.** `apps/web-demo/src/lib/detector.ts` đưa `HTMLVideoElement` vào MediaPipe
    (`detectForVideo`); trình duyệt giải mã và đổi màu theo thẻ màu của video. R13 (E b) đã đo khung của trình duyệt trên
    3 clip `dark`: khớp BT.601 full (đọc đúng `color_range=pc`).
