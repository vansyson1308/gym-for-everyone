# ADR-0023: Cắt clip cho cùng byte trên mọi CPU của runner

- Trạng thái: **Đã quyết định** (R15). Quy trình lập lại bảng digest bên dưới viết trước khi chạy; kết quả và một quyết định
  sau khi đo ở mục Đo.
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

## Đo (19/12/2026)

**Bước 2.** Device dispatch `candidate_digests` [50403453679](https://github.com/vansyson1308/gym-for-everyone/actions/runs/50403453679)
(commit `2d4bbcf`): 342/342 clip in dòng "candidate". Lần dispatch trước (50385074634) hết 105 phút ở bước cắt (cắt không
SIMD chậm hơn) và lưu bộ cắt dở; lần này lấy lại phần đó rồi cắt nốt trên AMD EPYC 7763. 342 digest trùng từng dòng với lần
chạy PR chặt [50385071556](https://github.com/vansyson1308/gym-for-everyone/actions/runs/50385071556), lần này tự cắt cả 342
clip.

**Bước 4.** Cut tools `candidate`, 4 nguồn, 21 clip, 12 lần cắt: 50385086368 (Xeon Platinum 8573C), 50388077102 và
50389653260 (EPYC 9V74), 50390960973 (Xeon 6975P-C), 50400604951 tám bản song song (Xeon 6975P-C ×3, EPYC 9V74, EPYC 9V45,
**EPYC 7763 ×3, không AVX-512**). 12/12 lần cho cùng 21 digest, và 21 digest này trùng dòng "candidate" của bước 2. EPYC 9V45
là CPU đã cho biến thể byte thứ ba ở R14. → **Đạt.**

**Bước 3.**

- Landmark: 0/114 clip giống hệt fixture đã commit (trước PR: 114/114). Đúng như dự đoán: byte mới thì landmark mới; độ lệch
  p50 / p90 trung vị theo nguồn 0,015–0,023 / 0,032–0,048.
- G7 trên landmark của lần chạy: **ĐẠT**, 0 rep ảo ở cả ba hồ sơ. Lần gần nhất trước PR (50225844353, `3fceef8`):
  **CHƯA ĐẠT**, tối 3 rep ảo. Lõi đúng: mờ 41/48 (trước 40), tối 44/48 (trước 41), thấp 45/48 (trước 43). Không lùi.
- `replay-gates` so với `dev-gates` của CI cùng commit ([50400595776](https://github.com/vansyson1308/gym-for-everyone/actions/runs/50400595776)):

  | Cổng | dev-gates (fixture đã commit) | replay-gates (landmark byte mới) |
  |---|---|---|
  | G1 | lõi 46/48, sai số 3/581, 0 rep ảo, cùng hai clip sai; push-up 17/18 | lõi 46/48, sai số 3/581, 0 rep ảo, cùng hai clip sai; push-up 18/19 |
  | G2 | ĐẠT; f_min 7,5 (5 trượt: p10 43) | ĐẠT; f_min 10 (7,5 cam 15 / L 78 trượt: p10 43, 5 đạt) |
  | G3 | 94% / 95% | 95% / 94% |
  | G5 | CHƯA ĐẠT (σ 0,004 cam 15: 3 rep ảo `neg-mmfit-w20-chair-bends`) | ĐẠT (3 rep ảo đó chuyển sang hai ô chỉ báo cáo AR(1)) |
  | G6 | ĐẠT; 10 khung/s thật 44/48 | ĐẠT; 10 khung/s thật 45/48 |

  Điều kiện như đã viết ("trùng") **không đạt**: số dao động ở mức một clip, theo cả hai chiều. Không cổng nào đổi từ đạt sang
  trượt; G5 và G7 đổi từ trượt sang đạt. Chỉ số f_min của G2 trên landmark mới là 10 thay vì 7,5 (một ô, p10 43 so với ngưỡng
  44), còn mức 5 khung/s đổi chiều ngược lại.

**Quyết định sau khi đo (PM).** Điều kiện "trùng" ở bước 3 không thể đạt với bất kỳ lần cắt lại nào: mọi byte đổi thì mọi
landmark đổi, và các ô sát ngưỡng lật theo cả hai chiều như dao động seed. Giữ byte cũ nghĩa là bảng theo từng CPU, đúng cái
ADR này bỏ. Vì vậy nhận bảng với điều kiện yếu hơn, ghi rõ ở đây: không cổng G1–G7 nào từ đạt thành trượt, không thêm rep ảo,
số đếm lõi không lùi. Cổng CI vẫn chấm trên fixture đã commit, không đổi ngưỡng nào. Fixture `mp-full` chưa sinh lại từ byte
mới (artifact không tải được ở phiên này); việc đó để vòng sau, và từ đây bước so landmark sẽ báo 0/114 giống hệt cho tới khi
sinh lại. Nếu không nhận điều kiện yếu hơn này thì revert commit bảng.

**Bước 5.** Bảng ghi một dòng cho mỗi clip, lấy từ log bước 2.
