# Round R16-engine — M1, khái quát hoá sau holdout v3 — 20/12/2026

Người làm: sub-agent builder gói engine R16. Nhánh `m1-r16-engine` từ `main` @ `b69cf68`. Mọi số dưới đây là **số của builder**
(chạy bằng `bun` tại máy, fixture dev đã commit); PM/QC đo lại độc lập. Builder không đọc nhánh `data/holdout-*`, không thêm dữ
liệu, không tìm clip holdout nào sai.

## 1. Mục tiêu round

Theo QC-R15 mục 7: holdout v3 cho lõi đúng 80% (cần ≥ 90%), 5 rep ảo trên một clip âm khi chấm squat (cần 0), precision lỗi
push-up 41–44% (cần ≥ 80%; dev 94%). Engine khớp sát dev. Việc của round: chẩn đoán khái quát hoá chỉ trên dev, ADR viết trước
khi đo ứng viên (tối đa hai cơ chế mới, luật chọn và luật dừng viết trước), chỉ cài thứ luật chọn, không làm lùi cổng.

## 2. Đã làm

| Commit | Nội dung |
|---|---|
| `1fdfcf7` | **ADR-0024, phần viết trước khi đo ứng viên** (một mình một commit): ba kiểu thất bại, hai cơ chế, lưới tham số, luật chọn, luật dừng |
| `2b68665` | Commit nghiên cứu: hai cơ chế sau tuỳ chọn chỉ để đo (`lineFaults`, `onRuleRep`, `noiseReadyMs`; mặc định giữ hành vi cũ) và công cụ `tools/fixtures/r16Study.ts` (chẩn đoán + hai lưới chọn) |
| commit cuối | Kết quả theo luật: `pushup.hipSag` 15° → 22,5° (`content/exercises/pushup.json`); gỡ mọi tuỳ chọn đo khỏi `packages/core` và `evalLib.ts`; ADR-0024 "Kết quả/Quyết định/Hệ quả"; `docs/FAULT_TAXONOMY.md` (lịch sử R16), `docs/TESTING.md`; test `tools/fixtures/__tests__/r16Study.test.ts`; round log này |

Thay đổi hành vi duy nhất trên `main`: ngưỡng `pushup.hipSag`. `packages/core` giống hệt `b69cf68`.

## 3. Trạng thái tiêu chí (builder tự báo, PM đo lại)

| ID | Tiêu chí | Trước (`b69cf68`) | Sau (commit cuối) | Lệnh |
|---|---|---|---|---|
| A1 / G1 | lõi dev ≥ 44/48, 0 rep ảo | 46/48, 0 | **46/48, 0**, cùng hai clip sai (s016 push-up) | `bun tools/fixtures/eval.ts --detector mp-full --gates` |
| C3 / G2 | f_min ≤ 7,5 | 7,5 | **7,5** (mọi ô lõi giống hệt) | như trên |
| D1 / G3 | precision lỗi push-up ≥ 80% | 94% (17/18), 10 khung/s 95% | **100% (5/5), 10 khung/s 100%** | như trên |
| B3 / G5 | 0 rep ảo, lõi p10 ≥ 42 | đạt | **đạt** (bảng giống hệt) | như trên |
| C1 / G6 | 10 khung/s ≥ 44/48, 0 rep ảo | 44/48, 0 | **44/48, 0** (bảng giống hệt) | `bun tools/fixtures/eval.ts --g6` |
| M1-7 dev | recall nhãn rõ | 1/1, nhẹ 1/5 | **1/1, nhẹ 1/5** | `bun tools/fixtures/eval.ts --detector mp-full --split dev` |
| A3–A6 | `scan-count-ux` | A3 0, A4 48/48, A5 0, A6 10/48 (12 lần, 6,10 s) | **giống hệt từng dòng** | `bun apps/web-demo/scripts/scan-count-ux.ts` |
| B2 / G7 | clip âm suy giảm, 0 rep ảo | đạt (QC-R15) | chờ Device trên PR (không chạy được tại máy) | workflow Device |
| A2, B4, D3 | holdout | 80%, 5 rep ảo, 41–44% | không đo (holdout v3 đã dùng; v4 do PM dựng) | — |

## 4. Số liệu đo được

Fixture dev `mp-full` (và `mp-full-g6-*`), tốc độ gốc trừ khi ghi khác. "LOSO" = bỏ một người (trường `person` của
`tools/fixtures/manifest.yaml`).

### 4.1 Chẩn đoán (engine hiện tại, trước ADR; `r16Study.ts faults|phantom|counting` ở `2b68665`, mặc định = `b69cf68`)

**(a) Lỗi push-up.** Độ lệch hông có dấu như luật đọc (landmark đã làm mượt, bên tốt nhất), trung vị trong mỗi rep:

| Clip | Nhãn | Trung vị theo rep | Rep thấp – cao | Phát hiện đúng / ảo (15°) |
|---|---|---|---|---|
| s001-good | — | 6,3° | 1,4 – 8,9° | 0 / 0 |
| s002-good | — | 6,1° | −1,9 – 7,6° | 0 / 0 |
| s004-good | — | **10,7°** | 4,7 – 11,7° | 0 / **1** |
| s010-good | — | 8,4° | 6,1 – 9,0° | 0 / 0 |
| s016-good | — | −3,2° | −5,1 – −1,8° | 0 / 0 |
| s002-bad | hipSag rõ | 15,7° | 6,0 – 20,8° | 11 / 0 |
| s010-bad | hipSag nhẹ | 15,1° | 10,2 – 20,9° | 6 / 0 |
| s001-bad, s013-bad | hipSag nhẹ | 6,6°, 5,8° | | 0 / 0 |
| s004-bad, s016-bad | hipPike nhẹ | 7,0°, −3,7° | | 0 / 0 |

Luật R06 (bội số 5° ngay trên trung vị theo rep lớn nhất của clip tốt) tái lập đúng 15° trên cả dev. LOSO với luật đó (gộp
TP/FP lượt; precision theo người: s002 100%, s004 **0%**, s010 100%; s001, s013, s016 không có lượt phát hiện):

| Điều kiện | Gộp LOSO | Gộp, ngưỡng đặt trên mọi người |
|---|---|---|
| gốc | 57% (17/30) | 94% (17/18) |
| σ 0,002 / 0,004 / 0,006 × 30 seed | 58% / 58% / 58% | 95% / 94% / 94% |
| g6 15 / 10 / 7,5 | 57% / 62% / 62% | 94% / 95% / 94% |
| ô G5 10 khung/s σ 0,004 × 30 seed | 58% (517/889) | 94% (517/548) |

Quét ngưỡng (gốc + σ 0,004 × 10 seed, luật kia tắt), `hipSag`: 10° → s004 140 báo ảo; 12,5° → 84; 15° → 12; 17,5° → 0.
Recall nhãn rõ (s002) giữ tới 25°, mất ở 30°.

**(b) Rep ảo.** 24 clip âm dev × squat, push-up, lunge, sit-up:

| Điều kiện | Lượt | Rep ảo | Bằng chứng lớn nhất của chuỗi giữ (ngưỡng 2) |
|---|---|---|---|
| sạch | 96 | 0 | 0 |
| σ 0,002 / 0,004 / 0,006 × 30 seed | 2880 mỗi mức | 0 | squat 1,23 / 1,24 / 1,28 (`w19-enter-floor`); lunge 1,03 (`w19-up-walk`, σ 0,004) |
| g6 15 / 10 / 7,5 | 96 mỗi mức | 0 | 0 |
| 6 ô G5 (15 và 10 khung/s × σ 0,002 / 0,004) × 30 seed | 2880 mỗi ô | 0 | squat tới **1,60** (`w19-enter-floor`, ô 10 khung/s σ 0,002) |

Dev không tái hiện rep ảo. Lề mỏng nhất: 1,60/2 ở trên, và lề 0,01–0,02 thân của tư thế bắt đầu B (ADR-0021, không đo lại).

**(c) Đếm nhóm lõi dưới nhiễu loạn** (48 lượt; sạch, và σ 0,004 × 5 seed):

| Nhiễu loạn | Lõi sạch | Lõi σ 0,004 (5 seed) | Chuyển hẹn giờ | Clip sai thêm (sạch) |
|---|---|---|---|---|
| gốc | 46 | 46 46 46 46 46 | 0 | — |
| xa ×0,7 / gần ×1,2 / lệch ±0,15 / cao 0,1 / nghiêng máy ±8° / soi gương / ép ngang ×0,85 | 46 | 45–47 | 0 | — |
| nhanh ×0,9 | 46 | 46–47 | 0 | — |
| nhanh ×0,8 | 46 | 45 ×5 | **6** | `pushup-s016-good` 16 → **0** |
| nhanh ×0,7 | 44 | 44–45 | **4** | `pushup-s001-bad` 18 → **0**, `squat-s016-bad` 12 → 11 |
| chậm ×1,1 / ×1,25 / ×1,5 | 45 / 44 / 43 | 43–46 | 0 | `pushup-mmfit-w19-s3` 7 → 6, `squat-s001-good` 18 → 20, … |

Nhịp chậm kéo giãn cả lỗi một khung của bộ nhận dạng, nên chỉ báo cáo, không dùng để chọn. Cắt bớt phần nghỉ trước rep 1
(chỉ cắt phần nghỉ, mốc rep 1 lấy từ chu kỳ đầu engine thấy): còn 1 s → `squat-mmfit-w05-s1` 10 → **0**; 1 s và nhịp ×0,9 →
`squat-mmfit-w05-s2` 10 → **0**. Nguyên nhân (dump từng khung): cổng tư thế ổn định (`NOISE_SETTLE_MS`) khi người đã đi xuống
giữa rep 1, mức nhiễu đo trên cửa sổ toàn chuyển động (0,263 > giới hạn 0,25) → `SIGNAL_TOO_NOISY`, cả hiệp đếm 0.

### 4.2 Chọn theo ADR-0024 (`2b68665`)

- Cơ chế 1 (`r16Study.ts select-faults`, 12 ứng viên + mốc, LOSO trên mọi điều kiện): bảng đầy đủ ở ADR-0024 "Kết quả".
  Chọn **`frame` m 7,5** = không cơ chế mới, `hipSag` 22,5° (ngưỡng LOSO: 22,5° ở 5 lần bỏ, 17,5° khi bỏ s004). LOSO:
  người kém nhất **100%**, gộp **100% (547/0)**, nhãn rõ trúng 124/124 lượt, nhãn nhẹ 124/620 (mốc: kém nhất 0%, gộp 58%
  (2182/1566), 124/124, 124/620).
- Cơ chế 2 (`r16Study.ts select-floor`, bộ P 3456 lượt): một cửa sổ 3284 đúng, 36 lượt mất cả hiệp (s016, w05); D 1000 và
  1500: 3296, 0. D 1000: F3 0 rep ảo trên 26 304 lượt, cổng giống hệt mốc, **nhưng `noiseAdaptive.test.ts` trượt 5 test**
  (và một test `tools/fixtures`) → **luật dừng**, không đổi engine. Lý do và cách cài thứ hai (đo sau, chỉ ghi lại, vẫn trượt
  3 test lõi): ADR-0024.

### 4.3 Commit cuối

- Cổng (bảng ở mục 3): G1–G6 và `scan-count-ux` giống hệt `b69cf68` từng dòng, trừ cột precision push-up. Lượt phát hiện
  push-up ở tốc độ gốc 18 → 5 (s002-bad 11 → 3, s010-bad 6 → 2, s004-good 1 → 0).
- Rep ảo (`bun tools/fixtures/r16Study.ts phantom-check`, 24 clip âm × 4 bài × mọi điều kiện của 4.1 b): **26 304 lượt,
  0 rep ảo**.
- Test (`bun test --timeout 300000 --preload <jest-globals> packages/core packages/session tools/device content fixtures`):
  1185 đạt, 1 lỗi nạp tệp: `tools/content/validateContent.ts` thiếu gói `ajv` (môi trường không có `node_modules`; cùng lỗi
  trên `b69cf68`). Test mới: `tools/fixtures/__tests__/r16Study.test.ts` (7).

## 5. CI

Đẩy nhánh và mở PR nháp; CI và Device chạy trên PR, kết quả của commit cuối nằm ở PR. Tại máy (không có `node_modules`,
`yarn install` bị chặn): `tsc` của `/opt/node-tools` trên `packages/core/src` và công cụ mới với `noUnusedLocals` sạch;
`prettier` 3.8.1 sạch trên mọi tệp đổi; không chạy được `yarn lint` (thiếu cấu hình `@react-native`), `yarn validate:content`
(thiếu `ajv`), G7 (cần Device), web e2e.

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có.

## 7. Quyết định & ADR mới

- **ADR-0024** (`docs/adr/0024-rep-level-faults-noise-floor-span.md`): phần trước "Kết quả" commit riêng `1fdfcf7` trước mọi
  phép đo ứng viên. Kết quả theo luật: không cơ chế engine mới nào; `pushup.hipSag` 22,5°.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

1. **Ước lượng LOSO mỏng.** 6 người có clip đủ nhãn lỗi, chỉ 2 người có lượt phát hiện (s002, s010). 100% LOSO không bảo đảm
   ≥ 80% trên holdout v4.
2. **Recall đổi lấy precision.** Ở 22,5° nhãn rõ s002 vẫn trúng nhưng nhờ các khung vượt 22,5° (trung vị theo rep 15,7°). Võng
   vừa phải không còn được nhắc.
3. **F2 còn mở** (mất cả hiệp khi bắt đầu ngay hoặc tập nhanh). Cách sửa phải phân biệt "ồn" với "đang chuyển động" khi đo
   mức nhiễu; đòi đo lâu hơn làm hỏng việc nhận ra tín hiệu ồn thật (5 test).
4. **F3 không có cơ chế.** Dev 0 rep ảo ở mọi điều kiện đã đo; holdout v3 có 5. Lề mỏng: bằng chứng 1,60/2 (`w19-enter-floor`
   khi chấm squat), B 0,01–0,02 thân.
5. Câu hỏi: có cho dựng chẩn đoán nhịp/thời điểm bắt đầu (bộ P) thành một cổng dev cố định không? Hôm nay bộ P cho 36/3456
   lượt mất cả hiệp mà G1–G7 không thấy.

## 9. License mới đăng ký

Không có. Không tải video, không thêm nguồn hay workout MM-Fit mới, không đọc nhánh holdout.

## 10. Đề xuất round tiếp theo

1. F2: ADR riêng, mức nhiễu đo trên phần đứng yên thật (ví dụ chỉ nhận cửa sổ có độ dốc nhỏ), giữ nguyên 5 test nhận ra tín
   hiệu ồn; bộ P làm tiêu chí.
2. F3: cơ chế tư thế bắt đầu A (thân nghiêng ở đỉnh, ngưỡng định nghĩa) như câu hỏi 1 của R15-engine, đo trên clip âm dev +
   thân mô phỏng cúi 45–57°.
3. Holdout v4 (PM).

## 11. Dọn dẹp

Tắt mọi tiến trình đã chạy. Xoá worktree tạm `.cache/wtA`, `.cache/wtB`, `.cache/wtC` và tệp tạm trong `.cache/`.

Branch: `m1-r16-engine` · PR: #13 (nháp, vào `main`) · Commit cuối: xem PR
