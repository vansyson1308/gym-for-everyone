# ADR-0011: Tư thế bắt đầu theo đơn vị cơ thể và số tạm

- Trạng thái: **Chấp nhận** (R11, theo QC-R10 "Quyết định PM" mục 1 và 3).
- Liên quan: ADR-0004 (bộ đếm v2, `scale: rest`), ADR-0009 (trạng thái sẵn sàng), ADR-0010 (bằng chứng mở hiệp),
  QC-R10.
- Code: `packages/core/src/bodyUnits.ts`, `packages/core/src/counter.ts` (`startOk`, `gate`, `dropChain`,
  `expireChain`, `drainPending`), `packages/core/src/engine.ts` (`REP_PENDING`, `REP_CANCELLED`),
  `packages/core/src/sources.ts`; công cụ `tools/fixtures/startPose.ts` (LOSO).

## Bối cảnh

- R10 trượt G5 ở σ 0,004 trên `neg-mmfit-w20-down-supine`: người **nằm ngửa** co gối, tín hiệu push-up
  `shoulderLift` (độ cao vai so với cổ tay, `scale: rest`) dao động quanh mức nghỉ rất thấp. Với `scale: rest`, biên
  độ tính theo mức nghỉ, nên một dao động nhỏ quanh mức gần 0 trông như một rep sâu.
- QC-R10 đo: ở đỉnh push-up thật, vai cao hơn cổ tay **0,96–1,00 chiều dài tay** trên cả 24 hiệp dương; người nằm
  ngửa: 0,18. Mức nghỉ của tín hiệu mang thông tin tư thế mà bộ đếm chưa dùng.
- Ngưỡng tuyệt đối theo đơn vị ảnh không dùng được: khoảng cách tới camera làm chiều dài tay đổi vài lần. Cần một đơn
  vị đo của **chính người tập**, ước lượng trong phiên.

## Quyết định

1. **Đơn vị cơ thể** (`BodyUnits`). Mỗi khung có người, với mỗi đoạn xương (cánh tay trên vai–khuỷu, cẳng tay
   khuỷu–cổ tay, thân vai–hông, đùi hông–gối, cẳng chân gối–cổ chân), lấy độ dài 2-D đã chỉnh tỉ lệ khung (x × aspect)
   của cả hai bên có khớp đủ tin cậy (`minVisibility` của bài). Độ dài một đoạn = **p90** các mẫu trong cửa sổ 10 s
   gần nhất (tối đa 1200 mẫu); cần ≥ 10 mẫu trải ≥ 1 s, chưa đủ thì `NaN`. Đơn vị: `arm` = cánh tay trên + cẳng tay;
   `leg` = đùi + cẳng chân; `torso`, `thigh`, `shin`.
   - p90 chứ không trung vị: đoạn xương bị **co ngắn phối cảnh** khi chỉ về phía camera, không bao giờ dài ra; nên
     độ dài thật gần đuôi trên của phân bố. p90 chứ không max: bỏ được nhiễu landmark (test: nhiễu σ 0,005 lệch < 8%;
     co ngắn 40% thời gian vẫn đúng).
   - Cửa sổ trượt: người đi lại gần/xa camera thì đơn vị theo kịp (test).
2. **Khai báo tư thế bắt đầu.** Một tín hiệu đếm (`counter.signals[view][i]`) được khai báo `start`: `unit`, `min`
   và/hoặc `max` (tỉ lệ mức nghỉ ÷ đơn vị), `reason` (lý do vật lý, bắt buộc), `chosen` (ghi luật và commit). Chỉ cho
   tín hiệu đo độ dài (`height`); `checkExercise` từ chối khai báo thiếu cả `min` lẫn `max` hoặc `min ≥ max`.
3. **Kiểm tra.** Khi một chu kỳ hoàn tất, tỉ lệ = mức nghỉ chu kỳ rời đi ÷ đơn vị. Nếu tỉ lệ ra ngoài khoảng khai
   báo, chu kỳ **không được giữ làm bằng chứng mở hiệp**, và chuỗi đang giữ bị bỏ (chu kỳ ở tư thế khác không nối hai
   đoạn chuỗi). Rule a (`countsAsFirst`) cũng đòi tư thế bắt đầu đúng. Sau khi hiệp đã mở, kiểm tra không áp lên rep
   (giống `startsAtRest`): việc của nó là chặn mở hiệp từ tư thế sai.
   - **Đơn vị chưa ước lượng được thì cho qua** (fail-open): đầu phiên chưa đủ 1 s mẫu, hoặc khớp bị che. Chặn ở đây
     sẽ làm mất rep đầu của người tập thật mà không có bằng chứng tư thế sai; rủi ro còn lại do ADR-0010 lo.
4. **Kiểm tra nguồn.** Nếu nguồn pose thiếu khớp của đơn vị (`bodyUnitJoints`), tín hiệu có `start` bị bỏ
   (`droppedSignals`: `view:measure (start unit)`), như tín hiệu thiếu khớp đo (R09). Hiện mọi nguồn (`mediapipe`,
   `mp-full`, `apple-vision`) có đủ vai, khuỷu, cổ tay, hông, gối, cổ chân: không tín hiệu nào bị bỏ. Test giả lập
   `apple-vision` thiếu khuỷu: push-up bị chặn, đúng như mong đợi.
5. **Số tạm** (QC-R10 mục 3). Engine phát `REP_PENDING` (`held`, `shown` = rep đã đếm + chu kỳ đang giữ) mỗi khi một
   chu kỳ được giữ mà chưa mở hiệp, và `REP_CANCELLED` (`dropped`, `shown`) khi chuỗi bị bỏ (chuỗi đứt, tư thế sai, đi
   lệch, mất tư thế, cổng tư thế trượt, hoặc **hết hạn**: hết thời gian chờ nối max(2 s; thời lượng chu kỳ) mà không có
   chu kỳ tiếp). Hết hạn không đổi số đếm: chu kỳ đến muộn hơn cũng không nối được chuỗi cũ (cùng điều kiện ở `gate`).
   `arm()`/`disarm()` xoá sự kiện tạm trước đó. Ngưỡng mở hiệp **không đổi**.

## Rà soát `scale: rest` (41 bài)

41 bài (42 tệp JSON, trừ `_cues.json`): 20 bài giữ (hold), 16 bài rep dùng bộ đếm R03, 5 bài rep dùng bộ đếm v2.
Tín hiệu của bộ đếm v2:

| Bài | View | Tín hiệu | Loại | Scale | Tư thế bắt đầu |
|---|---|---|---|---|---|
| pushup | side | `shoulderLift` (cổ tay → vai) | height | **rest** | **có**: `arm`, min 0,60 |
| squat | front | `hipHeight` (giữa cổ chân → giữa hông) | height | **rest** | **có**: `leg`, min 0,60 |
| squat | side | `knee` | góc | tuyệt đối | không cần: góc tự mang tư thế |
| lunge | side | `knee` | góc | tuyệt đối | không cần |
| lateral-raise | front | `armRaise` | góc | tuyệt đối | không cần |
| situp | side | `headHip`, `torsoRise`, `hip` | góc / nghiêng | tuyệt đối | không cần |

Chỉ có 2 tín hiệu `scale: rest`, cả hai đều được khai báo. Tín hiệu góc so với ngưỡng tuyệt đối (`rom.start`) nên mức
nghỉ sai tư thế đã bị `startsAtRest` (REST_START_MAX_PCT 75) chặn; tín hiệu `scale: rest` thì không, vì mức nghỉ chính
là gốc.

## Luật chọn ngưỡng (chốt trước khi đo)

- **Dữ liệu:** clip dev (không holdout); `mp-full` và `mediapipe`; tốc độ gốc; σ 0, σ 0,003 và σ 0,005 × seed 1–10
  (như ADR-0010). Không dùng ô G2/G5/G6.
- **Phân bố D:** tỉ lệ tư thế bắt đầu của mọi rep engine đã đếm trên hiệp dương/lỗi đúng setup (đo khi chưa có ngưỡng).
- **Ngưỡng dưới = 0,7 × p1(D)**, làm tròn **xuống** bước 0,05. Không có ngưỡng trên: mức nghỉ trên một đơn vị nghĩa
  là đơn vị bị ước lượng thiếu (co ngắn suốt), không phải tư thế khác.
- **Leave-one-subject-out:** ngưỡng từ những người còn lại áp lên người bị bỏ ra; lượt đếm đúng khi chưa có ngưỡng mà
  sai khi có là **lượt mất**. Chỉ dùng ngưỡng nếu không lần bỏ nào mất lượt; mất thì báo cáo và không dùng.

## Kết quả (`yarn tsx tools/fixtures/startPose.ts`)

Dev, `mp-full` + `mediapipe`, 21 lượt mỗi bộ nhận dạng, tốc độ gốc.

| Tín hiệu | Nhóm | n | min / p1 / p10 / p50 / p90 / max |
|---|---|---|---|
| pushup/side/shoulderLift (arm) | rep đã đếm, hiệp dương đúng setup | 8667 | 0,85 / 0,89 / 0,94 / 0,98 / 1,01 / 1,08 |
| pushup/side/shoulderLift (arm) | mọi chu kỳ, clip âm | 586 | 0,03 / 0,03 / 0,05 / 0,12 / 0,95 / 1,02 |
| — trong đó `neg-mmfit-w20-down-supine` | | 333 | 0,03 / 0,03 / 0,04 / 0,09 / 0,12 / 0,14 |
| — trong đó `neg-mmfit-w16-rest1` | | 94 | 0,20 / 0,20 / 0,21 / 0,68 / 0,71 / 0,71 |
| squat/front/hipHeight (leg) | rep đã đếm, hiệp dương đúng setup | 5964 | 0,87 / 0,90 / 0,95 / 0,99 / 1,00 / 1,03 |
| squat/front/hipHeight (leg) | mọi chu kỳ, clip âm | 313 | 0,26 / 0,26 / 0,28 / 0,95 / 0,98 / 0,99 |
| — trong đó `neg-mmfit-w20-chair-bends` | | 54 | 0,87 / 0,87 / 0,88 / 0,95 / 0,97 / 0,98 |

Không có chu kỳ nào thiếu đơn vị (`NaN`) trong các nhóm trên.

**LOSO** (ngưỡng làm tròn từ phần còn lại; "lượt đúng" = lượt squat/push-up đúng setup đếm đúng; "rep ảo" = tổng rep
trên clip âm, mọi lượt):

| Bỏ ra | push-up min | squat min | lượt đúng (trước → sau) | lượt mất | rep ảo (trước → sau) |
|---|---|---|---|---|---|
| mendeley-s001 | 0,60 | 0,60 | 168/168 → 168/168 | 0 | 0 → 0 |
| mendeley-s002 | 0,60 | 0,65 | 247/252 → 247/252 | 0 | 0 → 0 |
| mendeley-s003 | 0,60 | 0,60 | 84/84 → 84/84 | 0 | 0 → 0 |
| mendeley-s004 | 0,60 | 0,60 | 168/168 → 168/168 | 0 | 0 → 0 |
| mendeley-s007 | 0,60 | 0,60 | 84/84 → 84/84 | 0 | 0 → 0 |
| mendeley-s010 | 0,60 | 0,60 | 168/168 → 168/168 | 0 | 0 → 0 |
| mendeley-s013 | 0,60 | 0,60 | 125/126 → 125/126 | 0 | 0 → 0 |
| mendeley-s016 | 0,60 | 0,60 | 114/168 → 114/168 | 0 | 0 → 0 |
| mmfit-w05 | 0,60 | 0,60 | 126/126 → 126/126 | 0 | 0 → 0 |
| mmfit-w16 | 0,60 | 0,60 | 294/294 → 294/294 | 0 | 0 → 0 |
| mmfit-w19 | 0,60 | 0,60 | 252/252 → 252/252 | 0 | 0 → 0 |
| mmfit-w20 | 0,60 | 0,60 | 126/126 → 126/126 | 0 | 37 → 0 |
| wmc-fitnessscape | 0,60 | 0,60 | 0/0 → 0/0 | 0 | 0 → 0 |

- **Ngưỡng trên mọi người tập:** push-up 0,7 × 0,893 = 0,625 → **min 0,60 `arm`**; squat front 0,7 × 0,899 = 0,629 →
  **min 0,60 `leg`**. LOSO mất 0 lượt → **dùng ngưỡng** (luật đã chốt).
- Mọi lượt: 1956/2016 → 1956/2016 đúng; mất 0, thêm 0; rep ảo trên clip âm 37 → 0 (cả 37 trước đó trên
  `neg-mmfit-w20-down-supine` ở σ 0,005, như R10).
- `eval:fixtures` dev `mp-full` ở σ 0 cho kết quả giống hệt trước khi có ngưỡng.
- **Không giải quyết `neg-mmfit-w20-chair-bends`:** người ngồi ghế cúi người, hông ở 0,87–0,98 chiều dài chân trên
  cổ chân (ghế cao) — trong khoảng của đứng thẳng. Đó là việc của R11 phần B.
- `neg-mmfit-w16-rest1` (push-up, nằm sấp đung đưa, nguyên nhân G5 của R09) có chu kỳ 0,68–0,71: trên ngưỡng. Tư thế
  bắt đầu không chặn được nó; ADR-0010 đã chặn.

## Hệ quả

- G5 và G6 chạy **sau** commit này; không chỉnh ngưỡng sau khi thấy kết quả.
- Lề 30% dưới p1 rộng: ngưỡng chặn được nằm/ngồi (≤ 0,5 đơn vị) nhưng không chặn được tư thế gần đứng/gần chống thẳng
  tay. Hẹp hơn cần dữ liệu người tập đa dạng hơn (dev chỉ 12 người).
- Bài mới dùng `scale: rest` phải khai báo `start` có lý do vật lý; rà soát lại bảng trên khi thêm bài.
- Số tạm chỉ để hiển thị; số chính thức vẫn là `REP_DONE`. Màn hình demo camera hiện một dòng tạm (sẽ bỏ khi có UI
  thật).

## Phần B (R11): tỉ lệ hạ hông cho `neg-mmfit-w20-chair-bends` — dừng, không đổi engine

Bối cảnh: R10 G5 σ 0,004 có 3 rep squat ảo (1/10 seed) trên người **ngồi ghế cúi gập người**. Tư thế bắt đầu không chặn
được (hông ở 0,87–0,98 chiều dài chân, bảng trên).

- **Ứng viên** (chốt trước khi đo, mỗi cái đứng riêng, không chồng): `hipShoulder` = hông hạ ÷ vai hạ trong chu kỳ (squat
  hạ hông cùng vai; ngồi cúi chỉ hạ vai); `hipLeg` = hông hạ ÷ chiều dài chân đứng (đơn vị cơ thể, dùng được ở góc
  trước). Pha đồng bộ tín hiệu chính/phụ (soft evidence) **không thử**: số QC-R10 cho thấy hiệp thật xuống 0,25
  (`pushup-mendeley-s016-bad-side`) và 0,55 (squat `mmfit-w20`), và thêm thành phần bằng chứng là chọn lại ADR-0010.
- **Luật** như tư thế bắt đầu: ngưỡng = 0,7 × p1 trên rep squat đã đếm (hiệp dương đúng setup), làm tròn xuống 0,05;
  LOSO bảo thủ (lượt đúng bị mất nếu có rep dưới ngưỡng của phần còn lại). **Luật dừng:** chỉ đưa vào engine nếu LOSO mất
  0 lượt **và** ngưỡng chặn mọi chu kỳ squat được giữ làm bằng chứng trên `neg-mmfit-w20-chair-bends` ở các điều kiện
  chọn.
- **Dữ liệu chọn không có rep ảo:** với content đã có tư thế bắt đầu, squat trên mọi clip âm dev ở σ 0 / 0,003 / 0,005
  (cả hai bộ nhận dạng) đếm **0 rep ảo**. Rep ảo chỉ xuất hiện ở ô G5 (σ 0,004 và 15/10 khung/s), không được dùng để chọn.

Kết quả (`yarn tsx tools/fixtures/chairBends.ts`, dev, `mp-full` + `mediapipe`, 21 lượt mỗi bộ):

| Đặc trưng | Nhóm | n | min / p1 / p10 / p50 / p90 / max |
|---|---|---|---|
| hipShoulder | rep đã đếm, squat side | 9698 | 0,44 / 0,54 / 0,60 / 0,68 / 0,77 / 0,86 |
| hipShoulder | rep đã đếm, squat front | 5964 | 0,44 / 0,48 / 0,55 / 0,65 / 0,87 / 0,95 |
| hipShoulder | chu kỳ trên ghế (đều được giữ) | 243 (18 NaN) | 0,00 / 0,06 / 0,20 / 0,71 / 0,94 / 32,9 |
| hipLeg | rep đã đếm, squat side | 9698 | 0,06 / 0,28 / 0,33 / 0,52 / 0,62 / 0,78 |
| hipLeg | rep đã đếm, squat front | 5964 | 0,34 / 0,35 / 0,38 / 0,50 / 0,59 / 0,74 |
| hipLeg | chu kỳ trên ghế (đều được giữ) | 243 | 0,00 / 0,00 / 0,01 / 0,14 / 0,31 / 0,35 |

| Ứng viên | Ngưỡng | LOSO: lượt mất | Chu kỳ trên ghế bị chặn | Luật dừng |
|---|---|---|---|---|
| hipShoulder | 0,30 | 0 | 26/243 | **không đạt** |
| hipLeg | 0,15 | 37 (bỏ `mendeley-s002`, ngưỡng 0,15) | 123/243 | **không đạt** |

- **Kết luận: dừng theo luật dừng.** Không ứng viên nào chặn được các chu kỳ ngồi cúi mà không mất lượt dương:
  nửa số chu kỳ trên ghế hạ hông 0,14–0,35 chiều dài chân và hạ hông ≈ hạ vai (người nhổm lên/ngồi xuống), giống squat
  nông. Không đổi engine, không đổi content. Ý "độ rõ tính ít hơn trước khi đo nhiễu" (R10) cũng không quét: dữ liệu
  chọn không có rep ảo squat nào để chọn theo.
- Hệ quả: G5 σ 0,004 có thể vẫn có rep squat ảo trên clip này; được phép nếu ghi rõ (QC-R10 "Quyết định PM" mục 5).
  Hướng sau: dữ liệu âm ngồi ghế nhiều hơn (để có rep ảo trong dữ liệu chọn), hoặc phân loại tư thế cả người (R11 4e).

## Phụ lục R15-A8: đơn vị theo kịp khi người tập lùi ra xa (sửa lỗi, viết trước khi đo)

Viết ngày 18/12/2026, trước khi sửa engine và trước mọi phép đo của phụ lục này. Đây là sửa lỗi của cơ chế `BodyUnits`
ở trên, không phải cơ chế mới.

**Lỗi.** Đơn vị = p90 trong cửa sổ 10 s. Người đứng gần máy (cỡ ×1,3) rồi lùi ra (×0,65) và tập ngay: các mẫu "gần" còn
trong cửa sổ nên đơn vị lớn gấp khoảng 2 lần thật. Đỉnh đứng thẳng đọc ra khoảng 0,5 (ngưỡng thân 0,55 của ADR-0021, ngưỡng
chân 0,60 ở trên) và bị từ chối tới khi mẫu "gần" rời cửa sổ. Thử tổng hợp ở ADR-0021: 6 squat đếm 2–3, số đầu hiện trễ
khoảng 8 s.

**Luật (một luật chung, chốt trước khi đo).**

1. *Phát hiện thu nhỏ.* Mỗi khung, với mỗi đoạn xương có ≥ `BODY_UNIT_MIN_SAMPLES` mẫu trong 1 s gần nhất
   (`BODY_UNIT_MIN_SPAN_MS`, khoảng ngắn nhất một ước lượng được phép dựa vào), lấy tỉ lệ p90(1 s gần nhất) ÷ p90(cửa sổ).
   Nếu có **ít nhất 3 đoạn** đo được tỉ lệ và **mọi** đoạn đo được đều dưới **0,75**, cả người trông nhỏ đi ít nhất một
   phần tư suốt 1 s: đó là người lùi xa máy, không phải co ngắn phối cảnh.
2. *Bắt đầu lại cửa sổ.* Khi đó mọi đoạn quên các mẫu cũ hơn 1 s; đơn vị ước lượng lại từ chỗ đứng mới (chưa đủ 1 s mẫu thì
   `NaN`, cho qua như luật sẵn có).
3. *Chu kỳ đang dở.* Đỉnh của chu kỳ đã được đo (ADR-0021) trước khi cửa sổ bắt đầu lại thì, lúc chấm chu kỳ, được tính lại
   bằng đơn vị thân hiện tại (giữ độ cao vai trên hông theo đơn vị ảnh). Tỉ lệ tư thế bắt đầu ở trên đã dùng đơn vị lúc chấm.

Lý do các số: co ngắn phối cảnh chỉ làm ngắn từng đoạn chỉ về phía máy (đùi khi squat góc trước, thân khi cúi), không làm
ngắn mọi đoạn cùng lúc trong cả giây; vì vậy luật đòi đồng thuận của mọi đoạn đo được. Đơn vị cũ chỉ gây hại khi lớn hơn thật
khoảng 1,7–1,8 lần (ngưỡng 0,60 và 0,55); 0,75 bắt được từ xa trước mức đó và vẫn trên nhiễu của p90 (< 8%). Thu nhỏ chậm
hơn (đi lùi dần) vẫn do cửa sổ trượt lo như cũ. Phóng to (lại gần) không cần luật: p90 theo kịp khi 10% mẫu là mẫu mới.

**Tiêu chí nghiệm thu A8.** Thân mô phỏng, đứng ở cỡ ×1,3 trong 4 s rồi ×0,65 và squat ngay → đếm đủ **6/6**, số đầu (số tạm
hoặc số chính thức) hiện **trễ ≤ 0,5 s** so với hết rep 1. Kiểm cả squat góc ngang và góc trước.

**Không được lùi.** G1 lõi 46/48, 0 rep ảo trên clip âm; G2 f_min 7,5; G3 ≥ 94% (10 khung/s: ≥ 95%); G5 mọi ô đạt, 0 rep ảo;
G6 44/48 ở 10 khung/s; G7 kiểm trên CI. Test đi lùi liên tục từ ×2,5 trong 2 s vẫn 8/8.

**Luật dừng.** Luật trên không đạt A8 mà không làm lùi một cổng: ghi số, không chỉnh hằng số theo clip, không thêm luật.

**Kết quả** (đo sau commit sửa `aaa301b`; trước = `b07ff4f`).

Kịch bản A8 (thân mô phỏng, 30 khung/s, nhiễu landmark σ 0,002, cả người luôn trong khung; hết rep 1 = 6,0 s):

| Kịch bản | Trước: đếm · số đầu giữ được | Sau: đếm · số đầu |
|---|---|---|
| Squat góc ngang, seed 3 | 2/6 · số tạm 5,7 s bị huỷ ở 8,3 s, số tiếp theo 16,1 s (trễ 10,1 s) | **6/6 · 5,7 s (sớm 0,3 s)**, không huỷ |
| Squat góc ngang, seed 1/2/4/5 × σ 0 và 0,004 | 0–2/6 | **6/6 · sớm 0,27–0,33 s** ở cả 8 lượt |
| Squat góc ngang, 10 khung/s | 2/6 | **6/6 · sớm 0,2 s** |
| Squat góc trước, seed 1–5 × σ 0–0,004, 10 khung/s | 2/6 · số đầu 16,1 s (trễ 10,1 s) | **6/6 · 6,97–7,0 s (trễ 0,97–1,0 s)**, không huỷ |

- **Góc ngang đạt A8.** Góc trước đạt số đếm nhưng **không đạt** trễ ≤ 0,5 s. Phần trễ còn lại không do đơn vị: tắt cả hai
  kiểm tra tư thế bắt đầu (ADR-0011 và ADR-0021), số đầu vẫn ở 6,97 s, trên code trước lẫn sau. Tín hiệu độ cao hông
  (`scale: rest`) tự tụt một nửa lúc người lùi ra; bộ đếm lấy cú tụt đó làm đầu chu kỳ rep 1 và chỉ kết thúc chu kỳ khi mức
  nghỉ mới ổn định (6,63 s). Đó là cơ chế khác (bộ đếm với bước nhảy mức nghỉ), ngoài phụ lục này; không sửa.
- Đi lùi liên tục từ ×2,5 trong 2 s: vẫn 8/8 (test). Luật chạy trên dev `mp-full` tốc độ gốc: kích hoạt 5 lần, chỉ trên 2
  clip âm (người cúi xuống sàn, người đi lại lúc nghỉ); không đổi kết quả nào.
- **Cổng dev** (`bun run tools/fixtures/eval.ts --detector mp-full --gates` và `--g6`), trước và sau **giống hệt từng dòng**:

| Cổng | Trước | Sau |
|---|---|---|
| G1 | lõi 46/48, 0 rep ảo, precision push-up 17/18 | như trước |
| G2 | f_min 7,5 (15 ✓, 10 ✓, 7,5 ✓, 5 ✗) | như trước |
| G3 | 94% · 10 khung/s 95% | như trước |
| G5 | đạt, 0 rep ảo ở cả 12 ô | như trước |
| G6 | 10 khung/s 44/48, 0 rep ảo, đạt | như trước |
| G7 | không chạy được tại máy (landmark suy giảm chỉ có trong artifact Device) | kiểm trên CI |

Hệ quả: chu kỳ có đỉnh đọc trước khi cửa sổ bắt đầu lại được chấm bằng độ cao lớn nhất của đỉnh đó chia đơn vị thân mới; nếu
đỉnh có cả khung trước lúc lùi, tỉ lệ đọc lớn hơn thật (dễ dãi hơn) cho riêng chu kỳ đó. Ngay sau khi bắt đầu lại, đơn vị là
`NaN` dưới 1 s (cho qua, như luật sẵn có).
