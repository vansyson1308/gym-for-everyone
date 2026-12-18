# ADR-0023: Cắt clip cho cùng byte trên mọi CPU của runner

- Trạng thái: **Đã quyết định** (R15). Quy trình lập lại bảng digest bên dưới viết trước khi chạy.
- Liên quan: R12 phần D (byte clip đi theo bộ mã hoá), R13 phần E a (image ghim `tools/device/cut-tools.env`, bảng
  `tools/device/clips.sha256`), R14 mục 4.6 (chẩn đoán AVX-512 / AVX2), ADR-0005 (device lab).
- Code: `tools/device/prepare-clips.sh` (`CUT_GLOBAL`, `CUT_ENCODE`), `tools/device/replayLib.ts` (`CUT_SPEC`),
  `tools/device/check-clip-digests.sh` (`CLIP_DIGESTS_CANDIDATE`), `.github/workflows/device.yml` (`candidate_digests`,
  job `replay-gates`), `.github/workflows/cut-tools.yml`.

## Bối cảnh

Job `replay-clips` cắt clip trong image ghim rồi so từng clip với bảng digest. R14 thấy cùng image cho byte khác nhau
theo CPU của runner: x264 chọn đường mã SIMD theo CPU (AVX-512 trên EPYC 9V45, chỉ AVX2 trên EPYC 7763). Bảng được vá
bằng dòng thứ hai cho 99 clip, nhưng runner mới lại cho dòng thứ ba: 9/342 clip lệch trên `2a914d8`, 8/342 trên `765954a`
(R15). Mỗi lần như vậy Device đỏ mà engine không đổi gì. Thêm dòng theo từng CPU không bao giờ xong.

R14 đã thử: tắt asm của x264 (`no-asm=1`) cho cùng byte trên cả hai CPU.

## Quyết định

Cắt và làm clip suy giảm (`dark`, `blur`, `lowres`) bằng:

- x264 **không asm** (`-x264-params no-asm=1`): bỏ nguồn khác biệt đã đo ở R14;
- x264 **4 luồng cố định** (`threads=4`): byte của x264 phụ thuộc số luồng, nên không để nó tự lấy theo số nhân;
- **tắt SIMD của ffmpeg** (`-cpuflags 0`): bộ giải mã, bộ co ảnh và bộ lọc chạy mã C. R14 thấy đầu ra `-vf` hiện giống
  nhau trên hai CPU đã gặp, nhưng không có gì bảo đảm điều đó trên CPU khác; mã C thì như nhau ở mọi nơi.

Các tham số chất lượng giữ nguyên (fit 640, CRF 18, `veryfast`, yuv420p, không tiếng). `CUT_SPEC` đổi thành
`fit640-h264-crf18-noaudio-noasm-v2`, nên khoá cache đổi và mọi clip được cắt lại một lần. Cắt chậm hơn (không SIMD) chỉ
xảy ra khi cache trượt.

Thế hệ B của holdout (R14 phần C, `GEN_B_DIR`) cố ý dùng ffmpeg của runner để mô phỏng mã hoá lại; không đổi.

## Quy trình lập lại bảng (viết trước khi chạy)

Mọi byte đổi, nên landmark của app trên clip mới cũng có thể đổi. Không thêm digest nào vào bảng trước khi kiểm landmark:

1. PR này xoá các dòng cũ của bảng. `replay-clips` trên PR đỏ có chủ đích ("not in the table").
2. Chạy Device bằng tay trên nhánh PR với `candidate_digests` = true: job in digest của mọi clip ("candidate: …") thay vì
   đỏ, rồi device-replay chạy trên clip mới như thường.
3. Kiểm landmark trên lần chạy đó:
   - bước "Replay environment and landmark version" so landmark của lần chạy với fixture đã commit, từng clip;
   - job `replay-gates` (mới, chỉ báo cáo) thay fixture `mp-full` và `mp-full-g6-*` bằng landmark của lần chạy, rồi chấm
     G1–G6 như `ci.yml` dev-gates;
   - G7 do device-replay chấm trên landmark của lần chạy như mọi lần.
   Điều kiện nhận: bảng G1–G6 của `replay-gates` **trùng** bảng dev-gates trên fixture đã commit (cùng commit), và G7 qua
   với số rep ảo, số đếm lõi không lùi so với lần chạy gần nhất trước PR.
4. Kiểm byte độc lập với CPU: chạy Cut tools (`candidate` = true) cho tới khi có ít nhất hai loại CPU khác nhau (một có
   AVX-512, một chỉ AVX2, theo bước "Runner CPU"); mọi digest phải trùng nhau và trùng dòng "candidate" của bước 2.
5. Chỉ khi 3 và 4 đạt: commit bảng, mỗi clip **một** dòng, lấy từ log bước 2. Lần chạy PR sau đó phải xanh với kiểm tra
   chặt.

Không đạt 3: không commit bảng, ghi rõ clip nào đổi số đếm, quay lại ADR này. Không đạt 4: không commit bảng, ghi CPU nào
cho byte khác.

Fixture `mp-full` đã commit không sinh lại trong PR này: lần chạy chỉ đưa landmark ra artifact, và artifact không tải được
từ phiên làm việc này. Điều kiện ở bước 3 bảo đảm các cổng chấm trên landmark của byte mới cho cùng kết quả.

## Hệ quả

- Device không còn đỏ vì runner đổi CPU; một clip lệch bảng từ nay là thay đổi thật (nguồn, cửa sổ cắt, image ghim).
- Cột thứ hai trong bảng không cần nữa; `check-clip-digests.sh` vẫn nhận nhiều dòng cho một clip nhưng quy trình trên chỉ
  ghi một.

## Đo

Điền sau khi chạy (bước 2–4).
