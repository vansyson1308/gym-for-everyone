# QC-R19 — R16 đến R19, và quyết định trước khi đo holdout v4 (PM, 22/12/2026)

Phần 1 viết và commit **trước** lần đo v4. Phần 2 (kết quả v4 và kết luận M1) thêm vào sau khi đo, không sửa phần 1.
Giao kèo: `docs/qc/PREREG-R19.md`.

## Phần 1 — trước khi đo v4

### 1. R16, R17 (đã gộp trước đó, nay PM mới chấm)

- `main` @ `9238b67`: PM chạy lại tại máy `eval.ts --gates` (G1 46/48, 0 rep ảo; G2 f_min 7,5; G3 5/5; G5 đạt) và `scan-count-ux`
  (A3 0, A4 48/48, A5 0, A6 10/48 lượt, rút chậm nhất 6,10 s). Khớp số builder báo.
- **Trên bộ kiểm định v3, R16 và R17 không đổi một số nào** so với `73eeb5e` (PREREG-R19 mục 2). Ngưỡng `pushup.hipSag` 22,5°
  không có lần báo nào trên v3; mọi lần báo sai trên v3 là `pushup.hipPike`. Hai vòng này sửa đúng trên dev nhưng không trúng
  nguyên nhân trượt holdout.
- R16-knee thêm hai bài thử nghiệm khi M1 chưa đạt: lệch phạm vi, giữ nguyên trạng thái "Thử nghiệm". Bài bước xuống bục đếm 2/3
  trên clip demo của nó.

### 2. R18 (PR #17) — nhận, đã gộp

- Engine không đổi (`packages/core` giống `main`, PM kiểm bằng diff). CI 46/46 xanh trên `1a2d185`.
- PM chạy `scan-count-ux` trên `1a2d185`: A3 0, A4 48/48, A5 0; 12 số đã đọc trên 10/48 lượt âm, 9 câu sửa, **0 số bị rút trong im
  lặng**, 0 câu sửa trên clip dương. ADR-0028 đạt điều kiện đo. Câu "Chưa rõ nhịp, mình đếm lại nhé." chờ anh Sơn nghe.
- F3 (bộ ghép đoạn cúi/ngồi, ADR-0027), A8 góc chính diện (ADR-0029), C1: builder dừng đúng luật. Còn mở.

### 3. Máy đo holdout theo PREREG-R19 (PR #18) — nhận, đã gộp

- PM đọc diff `tools/device/holdoutReport.ts`: đúng mục 3 và 4 của giao kèo; 21 test mới, 10 đột biến thử thì 9 bị bắt, 1 tương đương.
- **Diễn tập trên dữ liệu thật:** PM chạy báo cáo mới trên các lần phát lại chính thức của v3 (run 50453757832, engine `73eeb5e`):
  squat 19/20, push-up 13/15 ở cả hai thế hệ, lõi 91,4% (luật cũ 80,0%), 5 rep ảo → squat CHƯA ĐẠT; M1-7 41,2% / 43,8% → CHƯA ĐẠT.
  Khớp số PM chấm tay và số chính thức theo luật cũ.
- Lưu ý: phần mô phỏng của báo cáo in mã clip (có từ trước R19). Sau lần đo v4, v4 coi như đã lộ.

### 4. R19 (PR #19) — sửa engine: squat góc chính diện chỉ đếm khi hông hạ thật (ADR-0030)

Cơ chế: tín hiệu `hipHeight` của squat khai báo `hipDrop ≥ 0,05 chân`; chu kỳ có hông hạ ít hơn không phải một rep, ở cả chuỗi
mở hiệp lẫn hiệp đã mở. Ngưỡng chọn theo luật viết trước, chỉ trên dev (rep đếm được nông nhất trên dev: 0,334 chân).

**Kiểm định trên v3 (PM chấm tại máy, landmark sạch, hai thế hệ A / B):**

| | `main` (`1a2d185`) | R19 (`04e2168`) |
|---|---|---|
| Rep ảo khi chấm squat (13 clip âm) | 5 / 5 | **0 / 0** |
| Clip lõi đúng, PREREG mục 3 | 32/35 / 32/35 | **33/35 / 33/35** (94,3%) |
| Clip lõi đúng, luật cũ | 30/35 / 29/35 | 31/35 / 30/35 |
| Sai số rep squat | 3/240 / 3/240 | 2/240 / 2/240 |
| Sai số rep push-up | 3/124 / 4/124 | 3/124 / 4/124 |
| Lần báo sai của luật form được nói | 10 / 9 | 0 / 0 |
| Ba hồ sơ tối, mờ, phân giải thấp: rep ảo | 5 ở mọi hồ sơ | 0 ở mọi hồ sơ |

Hai clip push-up còn sai: một clip đếm thừa 1 (clip mở giữa lần hạ người, người gắn nhãn ghi bắt đầu ở đỉnh), một clip chỉ có
2 rep (engine đếm 0).

**D2 của giao kèo:** (1) rep ảo 0 ✓; (2) clip lõi đúng không thấp hơn `main` ✓; (3) sai số rep không cao hơn ✓; (4) cổng dev và
`scan-count-ux` không lùi ✓ — CI `dev-gates` trên `04e2168`: G1 46/48, G2 f_min 7,5, G3 5/5, G5, G6 đạt, giống `main`; Device:
`device-replay` 46/48, 68/71, 0/55 rep ảo, G7 đạt (0 rep ảo ở tối, mờ, phân giải thấp), `device-smoke` xanh; PM chạy
`scan-count-ux`: A3 0, A4 48/48, A5 0, A6 9/48 (trước 10/48). **Nhận.**

**Soát độc lập (agent không viết mã):**
- Lần 1 trên `7e14764`: tìm ra một lỗi lùi so với `main`: rep đầu sau một lần đứng lên chưa hết (chu kỳ neo lại) bị từ chối vì
  mốc hông lấy trễ; mất 1 rep mỗi chuỗi trên khung dev thật xếp lại (8 so với 9). Ba đột biến lọt qua test.
- Builder sửa (`630b71f`: mốc hông lấy ở điểm quay đầu) và thêm test. PM chấm lại v3 trên bản sửa: giống hệt bảng trên.
- Lần 2 trên `04e2168`: 120/120 lượt bằng bản không có cơ chế, tỉ lệ chu kỳ neo lại 0,167–0,369; engine không khai báo `hipDrop`
  chạy giống hệt trước (150 lượt, 7 bài, 0 khác biệt); dậm chân tổng hợp 0 rep, 5 squat thật rồi nhấc chân vẫn 5; cả bốn đột biến
  bị bắt. Kết luận của người soát: gộp.

**Số của builder (PM không đo lại):** kiểm chéo bỏ một người 2730 lượt, 0 lượt mất; bộ rep ảo dev 26 304 lượt, 0 rep; bộ ghép đoạn
của ADR-0027: 518 → 337 lượt mở hiệp ảo; 1343 test đạt.

### 5. D1 — `pushup.hipPike` im lặng

Đã vào cùng PR #19 (`speak: false`). Người soát đọc mã: không đường nào nói câu nhắc của luật này; tổng kết vẫn ghi.

### 6. Giới hạn còn lại (không chặn lần đo v4)

Như PREREG-R19 mục 6, thêm từ R19: dậm chân ở **góc ngang** vẫn có thể ra rep ảo (tín hiệu góc gối, luật chọn không cho ngưỡng);
nhấc chân kèm hông nhún ≥ 0,02 chiều cao ảnh cùng nhịp có thể lọt ngưỡng 0,05; một chu kỳ bị từ chối vẫn giữ số tạm trên màn hình.

## Phần 2 — holdout v4, đo một lần (22/12/2026)

- Run [50984246107](https://github.com/vansyson1308/gym-for-everyone/actions/runs/50984246107): `holdout_ref` = `data/holdout-v4`
  (`81a0dc0`), engine = `main` @ `3e3bbde`, 3 lần chạy mỗi clip mỗi thế hệ, không thiếu lần nào. PM đọc `holdout-report.md` trong
  artifact. Đây là lần đầu engine chạy trên v4.

| Tiêu chí (PREREG-R19) | Thế hệ A | Thế hệ B | Ngưỡng | Kết quả |
|---|---|---|---|---|
| Clip lõi đúng, mục 3 | 32/33 = 97,0% | 32/33 = 97,0% | ≥ 90% | đạt |
| Clip lõi đúng, **luật cũ** (không nới ±1) | 32/33 = 97,0% | 32/33 = 97,0% | ≥ 90% | đạt |
| Squat: clip đúng · sai số rep | 17/18 · 1/236 | 17/18 · 1/236 | sai số ≤ 5% | đạt |
| Push-up: clip đúng · sai số rep | 15/15 · 0/183 | 15/15 · 0/183 | sai số ≤ 5% | đạt |
| Plank: giữ lệch lớn nhất | 0,33 s | | ≤ 1,5 s | đạt |
| Rep ảo, 14 clip âm × squat, push-up, lunge, sit-up | 0 | | 0 | đạt |
| Lỗi form push-up được nói: lần báo sai | 0 (0 lần báo) | 0 (0 lần báo) | precision ≥ 80% hoặc báo sai ≤ 1 | đạt (nhánh báo sai ≤ 1) |

Chỉ báo cáo: ba hồ sơ suy giảm 30–31/33 clip lõi đúng, 0 rep ảo; lệch góc: sit-up 3/3, push-up chéo 45° 0/3, lunge 0/3. Chỉ tính
đúng `reps` (không nhận `repsAlt`): 24/33.

### Kết luận

1. **M1-6 đạt trên holdout v4**, theo giao kèo và theo cả luật cũ. Luật ±1 của PREREG mục 3 không đổi kết quả nào trên v4.
2. **M1-7 đạt theo chữ của giao kèo, nhưng không chứng minh được phần sửa form push-up là đúng:** trên v4 HLV không báo lỗi form
   nào (`hipPike` im lặng theo D1, `hipSag` không có lần báo). M1-7 theo luật cũ (precision và recall) không tính được. PM ghi:
   form push-up **an toàn (không nói sai), chưa được kiểm chứng (chưa biết nói đúng)**. Cần clip có nhãn `hipSag` rõ để chấm.
3. **M1 đạt** theo PREREG-R19 D3. MVP là bản web PWA tại https://vansyson1308.github.io/gym-for-everyone/ với engine `3e3bbde`.
4. v4 đã dùng. Báo cáo của máy đo in mã clip ở phần mô phỏng, nên v4 không còn là bộ kín. Không còn dữ liệu công khai dự trữ; lần
   kiểm tra độc lập tiếp theo cần clip tự quay theo `docs/fixtures/RECORDING_SCRIPT.md`.
5. Sau lần đo này PM không chỉnh engine theo số của v4.

### Còn lại

- F1–F3 (chỉ anh Sơn): tập thử bằng điện thoại thật, nghe giọng (câu "Chưa rõ nhịp, mình đếm lại nhé.", "Hai.", "Bảy."), thử chia
  sẻ thẻ kết quả.
- Giới hạn đã biết: phần 1 mục 6 và PREREG-R19 mục 6. Đưa vào README khi phát hành.
- Device trên `main`: lần chạy của commit gộp bị PM huỷ để nhường runner cho máy đo (cùng cây mã với `04e2168`, đã xanh 45/45);
  chạy lại trên commit chứa file này.
