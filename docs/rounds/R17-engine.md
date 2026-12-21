# Round R17-engine — M1, mất hiệp khi bắt đầu nhanh (F2) và mất rep đầu (F4) — 21/12/2026

Người làm: sub-agent builder gói engine R17. Nhánh `m1-r17-engine` từ `main` @ `9564da0`. Mọi số dưới đây là **số của builder**
(chạy bằng `bun` 1.4.4 tại máy, fixture dev đã commit); PM/QC đo lại độc lập. Builder không đọc nhánh `data/holdout-*`, không thêm
dữ liệu, không tải video.

## 1. Mục tiêu round

Hai lỗi đếm đã biết, chỉ trên dev: F2 (mức nhiễu đo trên chuyển động khi cổng tư thế ổn định giữa rep → chế độ hẹn giờ, cả hiệp
đếm 0) và F4 (rep đầu bị luật mở hiệp bỏ khi người tập nghỉ lâu hơn khoảng cặp; demo step-down). Tối đa hai cơ chế engine mới;
ADR viết và commit trước khi đo ứng viên; không làm lùi cổng.

## 2. Đã làm

| Commit | Nội dung |
|---|---|
| `df61b27` | **ADR-0026, phần viết trước khi đo ứng viên** (một mình một commit): chẩn đoán F2/F4, hai cơ chế, lưới, luật chọn, luật dừng, lập luận về test |
| `638155a` | Commit nghiên cứu: hai cơ chế sau tuỳ chọn chỉ để đo (`noiseMoveShare`, `firstGap`; mặc định giữ hành vi cũ) và công cụ `tools/fixtures/r17Study.ts` |
| commit cuối | Kết quả theo luật: cơ chế 1 vào engine (`noise.ts` `MOVEMENT_QUAD_SHARE` 0,25, `quadraticRange`, `NoiseFloor` nhận biên độ tối thiểu nội dung; `counter.ts` kết thúc phép đo khi thấy chuyển động); gỡ tuỳ chọn đo khỏi `counter.ts`, `engine.ts`, `evalLib.ts`; test `movementWindows.test.ts` (10), `r17Study.test.ts` (3); ADR-0026 "Kết quả/Quyết định/Hệ quả"; `docs/TESTING.md`; round log này |

Thay đổi hành vi: một cửa sổ 500 ms của tư thế bắt đầu mà đường cong bậc hai giải thích (phần dư bậc hai ≤ 0,25 × phần dư tuyến
tính) và lớn ít nhất `minAmplitude` nội dung là chuyển động: không vào mức nhiễu, kết thúc phép đo. Cơ chế 2 (rep đầu qua khoảng
nghỉ) **không** vào engine: luật dừng.

## 3. Trạng thái tiêu chí (builder tự báo, PM đo lại)

| ID | Tiêu chí | Trước (`9564da0`) | Sau (commit cuối) | Lệnh |
|---|---|---|---|---|
| G1 | lõi dev ≥ 44/48, 0 rep ảo | 46/48, 0 | **46/48, 0** (cùng hai clip sai s016 push-up) | `bun tools/fixtures/eval.ts --detector mp-full --gates` |
| G2 | f_min | 7,5 | **7,5** | như trên |
| G3 | precision lỗi push-up ≥ 80% | 100% / 10 khung/s 100% | **100% / 100%** | như trên |
| G5 | 0 rep ảo, lõi p10 ≥ 42 | đạt | **đạt** | như trên |
| G6 | 10 khung/s lõi ≥ 44, 0 rep ảo | 44/48, 0 | **44/48, 0**; f_min (G2 và G6) 15 | `bun tools/fixtures/eval.ts --detector mp-full --g6` |
| A3–A6 | `scan-count-ux` | A3 0, A4 48/48, A5 0, A6 10/48 lượt (12 lần), rút chậm nhất 6,10 s | **giống hệt** | `bun apps/web-demo/scripts/scan-count-ux.ts` |
| Demo gối | single-leg squat 4/4, step-down nhãn 3 | 4, 2 | **4, 2** | `bun tools/fixtures/knee.ts …` (lệnh ở R16-knee) |
| F2 | bộ P của ADR-0024 (3456 lượt) | 3284 đúng, 36 mất cả hiệp, 36 hẹn giờ | **3296 đúng, 0, 0** | `bun tools/fixtures/r17Study.ts f2-floor` |
| F3 | rep ảo, 24 clip âm × 4 bài × mọi điều kiện | 0 | **0 / 26 304 lượt** | `bun tools/fixtures/r17Study.ts phantom` |
| F4 | rep đầu sau khoảng nghỉ 2–5 s (8804 lượt) | 620 đúng | **620** (không đổi; cơ chế 2 trượt luật) | `r17Study.ts f4-pause` |

Cổng `eval.ts --gates`, `--g6`, `--split dev` và `scan-count-ux` trên commit cuối in ra **giống hệt** `main` (`diff` rỗng).
G7 chạy trên PR ở workflow Device.

## 4. Số liệu đo được

### 4.1 Chẩn đoán (engine `main`, trước ADR)

Chi tiết và bảng ở ADR-0026 "Bối cảnh và chẩn đoán". Tóm tắt:

- **F2**: bộ P tái hiện đúng số R16 (3284 / 3456, 36 lượt mất cả hiệp, hai người `mendeley-s016`, `mmfit-w05`). Ở cả 36 lượt mức
  nhiễu dựng từ đúng một cửa sổ đo giữa rep; tỉ phần bậc hai của các cửa sổ đó ≤ 0,199 (p50 0,137). Cửa sổ ≥ biên độ tối thiểu ở
  lượt đếm được: 88 / 14 400, tỉ phần p50 0,20, lớn nhất 0,46. Nhiễu thật đã biết (`mp-lite`, test chế độ hẹn giờ): 0,58.
  (`r17Study.ts f2-floor`, `f2-windows`)
- **F4, demo step-down**: đúng như PM mô tả (giữ 22,29–23,72 s, huỷ ở 25,73 s, khoảng 3,37 s), **và một nguyên nhân thứ hai**:
  luật neo lại đóng rep 1 ở chỗ nảy dưới đáy (chưa có biên độ tham chiếu), nên giá trị nghỉ của chu kỳ giữ là điểm nảy (0,1765)
  chứ không phải mức đứng (0,285); so với mức nghỉ của rep 2 là 39% quãng đi xuống, luật (a) chỉ cho 18,6%. Không khoảng nghỉ thì
  luật (a) vẫn từ chối. Một lần chạy thử bản cơ chế 2 trên hai demo khi dò nguyên nhân này (4 và 2) ghi minh bạch trong ADR.
- **F4, mô phỏng** (71 lượt dương dev, 5 bài; khoảng đứng yên chèn trước rep 2; sạch + σ 0,004 × 30 seed; `f4-pause`): lượt đúng
  2109 (gốc) → 412 / 84 / 62 / 62 ở 2 / 3 / 4 / 5 s; thiếu đúng 1 rep 61 → 1727 / 2055 / 2077 / 2076.
- **Nhịp chậm** (`f4-slow`, tốc độ ×0,7 / ×0,6 / ×0,5): đúng 2109 → 1978 / 1924 / 1924; lỗi lẫn thừa và thiếu.

### 4.2 Chọn theo ADR-0026 (`638155a`)

- **Cơ chế 1**: bộ P 3296 / 0 / 0 ở Q = 0,25, 0,35, 0,5 (hoà) → Q = 0,25. R1 0 rep ảo / 26 304; R2 1267 test đạt, 2 lỗi nạp do
  môi trường (`ajv`, `typescript`; cùng trên `main`), không sửa test nào; R3 cổng, G6, `scan-count-ux` giống hệt `main`, demo 4 / 2;
  R4 19 385 lượt dương, đúng 18 417 = `main`, thừa 79 = `main`, 0 lượt đổi số. **Chọn.**
- **Cơ chế 2**: tổng đúng trên bộ khoảng nghỉ `main` 620, G 3000 ms 944, G `idle` 1595. Cả hai **trượt R4**: trên clip gốc
  `situp-mmfit-w05-s1` 10 → 11 (một chu kỳ nhỏ 21° cách hiệp 2,17 s được đếm là rep đầu), khoảng nghỉ 0: đúng 2109 → 2080, thừa
  2 → 31. `positives` đầy đủ với `idle`: đúng 18 417 → 18 213, thừa 79 → 283. **Luật dừng**: không vào engine. Bộ khoảng nghỉ có
  một khiếm khuyết đã ghi trong ADR (khung đứng yên đặt ở lúc rep 2 rời nghỉ, bộ lọc trễ nên một phần khoảng nghỉ rơi vào rep 2);
  không đổi kết luận vì R4 trượt ở khoảng nghỉ 0.

### 4.3 Commit cuối (cài đặt không tuỳ chọn)

| Lệnh | Kết quả |
|---|---|
| `bun tools/fixtures/r17Study.ts f2-floor --shard i/3` (cộng 3 phần) | 3296 / 3456, 0 mất cả hiệp, 0 hẹn giờ |
| `bun tools/fixtures/r17Study.ts phantom --shard i/3` | 26 304 lượt, 0 rep ảo |
| `bun tools/fixtures/eval.ts --detector mp-full --gates`, `--g6`, `--split dev` | giống hệt `main` |
| `bun apps/web-demo/scripts/scan-count-ux.ts` | giống hệt `main` |
| `bun tools/fixtures/r17Study.ts f4-demo`, `knee.ts` hai demo | single-leg squat 4/4, step-down 2 (nhãn 3) |
| `bun test --timeout 300000 --preload <jest-globals> packages/core packages/session tools content fixtures` | **1280 đạt**, 2 lỗi nạp tệp do môi trường (`tools/content/validateContent.ts` thiếu `ajv`, `tools/i18n/findHardcodedStrings.ts` thiếu `typescript`; cùng hai lỗi trên `main`) |
| `tsc` (`/opt/node-tools`, `--strict --noUnusedLocals --noUncheckedIndexedAccess`) trên `packages/core/src/index.ts` | sạch |
| `prettier` 3.8.1 trên mọi tệp đổi | sạch |

Test mới: `packages/core/src/__tests__/movementWindows.test.ts` (10: `quadraticRange`, phân loại cửa sổ của `NoiseFloor`
tuyệt đối và `scale: rest`, cổng ổn định giữa rep nhanh 800 ms — trên `main` bộ đếm báo quá ồn — vẫn đo tư thế bắt đầu yên),
`tools/fixtures/__tests__/r17Study.test.ts` (3).

## 5. CI

Đẩy nhánh và mở PR nháp; CI và Device chạy trên PR; kết quả trên commit cuối ở PR (xem báo cáo cuối của builder). Tại máy không
chạy được `yarn lint`, `yarn validate:content` (thiếu gói), G7 (cần Device).

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có.

## 7. Quyết định & ADR mới

- **ADR-0026** (`docs/adr/0026-movement-windows-first-rep-pause.md`): phần trước "Kết quả" commit riêng `df61b27` trước mọi phép
  đo ứng viên. Kết quả theo luật: cơ chế 1 (cửa sổ chuyển động, Q = 0,25) vào engine; cơ chế 2 dừng.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

1. **F4 còn mở.** Nới khoảng của luật (a) cứu được rep đầu sau khoảng nghỉ (mục tiêu 620 → 1595) nhưng đếm cả chuyển động nhỏ
   ngay trước hiệp (dev: `situp-mmfit-w05-s1` +1). Demo step-down có thêm nguyên nhân neo lại ở đáy rep đầu.
2. Cơ chế 1: một tín hiệu ồn thật mà đường cong bậc hai giải thích ≥ 75% phần dư trong 500 ms và lớn hơn biên độ tối thiểu sẽ không
   chuyển hẹn giờ ở cửa sổ đó (dùng giá trị nội dung). Trường hợp đã biết (`mp-lite`, 0,58) vẫn chuyển.
3. Trên dev ở tốc độ gốc không một số nào đổi; lợi ích chỉ đo được trên bộ nhiễu loạn P.
4. F3 (rep ảo holdout) không có cơ chế ở round này.

## 9. License mới đăng ký

Không có.

## 10. Đề xuất round tiếp theo

1. F4 (1): rep đầu cách hiệp xa hơn `PAIR_GAP_MS` chỉ được đếm khi biên độ giống chu kỳ đầu của hiệp (tỉ số ≤ 2), giữ 3000 ms
   hoặc `idle`; tiêu chí: bộ khoảng nghỉ (sửa chỗ đặt khung đứng yên trước khi đo) và R4.
2. F4 (2): neo lại ở chu kỳ đầu (chưa có biên độ tham chiếu) và đơn vị `scale: rest` khi đo từ điểm neo; demo step-down làm ca
   thử, ADR riêng.

## 11. Dọn dẹp

Không còn tiến trình nền; xoá `.cache/` (worktree, kết quả đo tạm).
