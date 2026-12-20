# ADR-0024: Chấm lỗi đường thẳng theo rep, và chỉ dùng mức nhiễu khi đã đo đủ tư thế bắt đầu

- Trạng thái: **Chấp nhận một phần** (R16, gói engine; số của builder, PM đo lại). Mọi mục trước "Kết quả" viết **sau chẩn
  đoán trên engine hiện tại và trước khi đo bất kỳ ứng viên nào**; commit riêng `1fdfcf7`, trước mọi commit đo. Đo ở commit
  nghiên cứu `2b68665` (hai cơ chế sau tuỳ chọn chỉ để đo). Theo luật: cơ chế 1 **không vào engine** (ứng viên thắng là
  `frame`, chỉ đổi ngưỡng `pushup.hipSag` 15° → 22,5°); cơ chế 2 **không vào engine** (D = 1000 ms làm trượt
  `noiseAdaptive.test.ts`, ràng buộc của luật; luật dừng). Round này không thêm cơ chế engine nào.
- Liên quan: QC-R15 mục 7 (holdout v3), ADR-0004 (bộ đếm v2), ADR-0006 "Chọn k", ADR-0010, ADR-0011, ADR-0018 (lỗi một
  bên), ADR-0021, `docs/FAULT_TAXONOMY.md` (lịch sử R06), `docs/rounds/R16-engine.md` mục 4 (số chẩn đoán đầy đủ).

## Bối cảnh

Holdout v3 (đã dùng) cho M1 trượt ba điểm: lõi đúng 80% (cần ≥ 90%), một clip âm 5 rep ảo khi chấm squat, precision lỗi
push-up 41–44% (cần ≥ 80%; dev 94%). Builder không biết và không tìm clip holdout nào sai. Chẩn đoán chỉ trên dev, `mp-full`
và các fixture bỏ khung `mp-full-g6-*`, công cụ `tools/fixtures/r16Study.ts`. Số do builder chạy.

## Kiểu thất bại tìm được (engine hiện tại, `main` @ `b69cf68`)

**F1 — precision lỗi push-up không khái quát qua người.** Đặt lại ngưỡng `pushup.hipSag` theo đúng luật R06 (bội số 5° ngay
trên trung vị độ lệch theo rep lớn nhất của clip tốt) mà không có người bị bỏ, rồi chấm trên người đó (LOSO, 6 người có clip
gắn lỗi đủ): precision gộp **57–62%** ở mọi điều kiện (gốc, σ 0,002/0,004/0,006 × 30 seed, g6 15/10/7,5, ô G5 10 khung/s σ
0,004 × 30 seed), so với 94% khi ngưỡng đặt trên mọi người. Bỏ `mendeley-s004` thì luật chọn 10° và người đó cho **0/13** lượt
phát hiện đúng (chỉ báo ảo). Hai nguyên nhân đo được:

1. Luật ngưỡng chỉ để lề 0–5° trên giá trị "bình thường" lớn nhất của người đã thấy, mà giá trị bình thường khác nhau theo
   người: trung vị theo rep của clip tốt từ −3,2° (s016) tới 10,7° (s004).
2. Luật phát hiện đọc từng khung (vi phạm ≥ 200 ms): khung lệch vượt trung vị của rep 4–5°, nên một người có trung vị 10,7°
   vẫn chạm 15° (s004-good: 12 lượt báo ảo trên 11 lượt chạy ở 15°, 84 ở 12,5°).

**F2 — mất cả hiệp khi người tập bắt đầu sớm hoặc tập nhanh.** Mức nhiễu trong phiên (`noise.ts`) được đo trong tư thế bắt
đầu; trước khi đo xong, rời mức nghỉ không dừng phép đo. Khi rep 1 bắt đầu chỉ ít lâu sau khi cổng tư thế ổn định, các cửa
sổ 500 ms chứa chuyển động thật, "độ rung" đo ra vượt nửa quãng ROM: engine báo `SIGNAL_TOO_NOISY` (chuyển hẹn giờ, đếm 0)
hoặc nâng biên độ tối thiểu lên trần. Trên dev (nhóm lõi 48 lượt): cắt phần nghỉ trước rep 1 còn 1 s → `squat-mmfit-w05-s1`
10 → 0; thêm nhịp nhanh ×0,9 → `squat-mmfit-w05-s2` 10 → 0; nhịp ×0,8 → `pushup-mendeley-s016-good` 16 → 0; ×0,7 →
`pushup-mendeley-s001-bad` 18 → 0. Dời, đổi cỡ, nghiêng máy ±8°, soi gương, ép ngang ×0,85: không đổi kết quả lõi.

**F3 — rep ảo.** 24 clip âm dev × 4 bài (squat, push-up, lunge, sit-up), sạch, σ 0,002/0,004/0,006 × 30 seed, g6 15/10/7,5,
sáu ô G5 × 30 seed: **0 rep ảo** ở mọi điều kiện. Lề mỏng nhất: chuỗi giữ trên `neg-mmfit-w19-enter-floor` khi chấm squat
đạt bằng chứng 1,60 (ngưỡng 2); lề của tư thế bắt đầu B 0,01–0,02 thân (ADR-0021). Dev không tái hiện được rep ảo. Round này
**không thêm cơ chế cho F3** (hạn hai cơ chế dành cho F1 và F2, nơi dev đo được thất bại); ghi rõ là rủi ro còn mở.

## Hai cơ chế (hạn của round)

### Cơ chế 1 — chấm lỗi đường thẳng theo rep (F1)

Phạm vi: luật `lineDeviation` của bài đếm rep có bộ đếm (hiện chỉ `pushup.hipSag`, `pushup.hipPike`). Bài giữ (plank) không
đổi.

- Mỗi khung sống, engine đọc giá trị có dấu của luật theo hướng của nó: `+deg` khi điểm giữa lệch về phía luật bắt (`below`:
  dưới đường; `above`: trên đường), `−deg` khi lệch phía kia (`any`: `deg`). Đọc như hiện nay (landmark đã làm mượt, bên tốt
  nhất có giữ bên, độ hiển thị tối thiểu).
- Khi bộ đếm kết thúc một chu kỳ ở thời điểm `t_end`, **giá trị của rep** = trung vị các giá trị trong
  `[max(t_end trước, t_start − 1 s), t_end]` (đỉnh nghỉ trước rep, đi xuống, đáy, đi lên). Rep **vi phạm** khi giá trị của rep
  > `maxDeg`.
- Lỗi bật (sự kiện `FORM_FAULT`, theo đúng cooldown và `speak` hiện có) khi **K rep liền nhau** vi phạm; tắt khi một rep
  không vi phạm. Lỗi gắn vào bản ghi của rep vi phạm. Không còn đọc lỗi này theo từng khung.
- Lý do: `docs/FAULT_TAXONOMY.md` định nghĩa lỗi theo rep ("ở đỉnh và đáy của ≥ nửa số rep"); trung vị theo rep không nhạy
  với vài khung lệch.

Lưới: chế độ ∈ {`frame` (hiện tại), `rep` K = 1, `rep` K = 2}.

### Luật ngưỡng (đi cùng cơ chế 1, áp như nhau cho mọi chế độ)

- `pushup.hipSag`: `maxDeg` = giá trị lớn nhất của **giá trị theo rep** (định nghĩa trên, chiều `below`) trên mọi rep bộ đếm
  ghi nhận ở clip đủ nhãn lỗi **không gắn `hipSag`** của người trong tập huấn luyện, ở tốc độ gốc và σ 0,003 / 0,005 ×
  seed 1–10 (bộ điều kiện thiết kế của ADR-0010/0011), **làm tròn lên bước 2,5°, cộng lề m**. Lưới m ∈ {0; 2,5; 5; 7,5}°.
- `pushup.hipPike` giữ 20° ở mọi ứng viên (R04, không suy từ dữ liệu; dev không có nhãn pike rõ nào để đặt ngưỡng).
- Mốc so sánh (engine hiện tại): chế độ `frame`, luật R06 (bội số 5° ngay trên trung vị theo rep lớn nhất), pike 20°.

12 ứng viên = 3 chế độ × 4 lề.

### Cơ chế 2 — chỉ dùng mức nhiễu khi đã đo đủ tư thế bắt đầu (F2)

- `NoiseFloor` đếm tổng thời gian tư thế bắt đầu đã đo (mọi đoạn liền). Mức nhiễu chỉ được dùng — cho `SIGNAL_TOO_NOISY` và
  cho việc nâng biên độ tối thiểu — khi tổng đó ≥ **D**. Chưa đủ thì dùng giá trị nội dung, như khi chưa đo (trường hợp phổ
  biến nhất trên dev hôm nay).
- Lý do: trung vị các cửa sổ chỉ chống được chuyển động khi đa số cửa sổ là đứng yên; với phần chuyển động trước khi phép đo
  dừng khoảng ≤ 500 ms, cần đoạn đo ≥ 2 × 500 + 500 ms.
- Lưới D ∈ {500 ms (hiện tại: một cửa sổ), 1000 ms, 1500 ms}. Không thử lớn hơn: test hiện có dùng 2 s tư thế ồn.

## Luật chọn (viết trước khi đo)

### Cơ chế 1

1. **LOSO.** Với mỗi người p trong 6 người có clip push-up đủ nhãn lỗi (s001, s002, s004, s010, s013, s016): đặt ngưỡng hipSag
   từ 5 người còn lại theo luật ngưỡng, chạy engine trên clip của p ở **mọi** điều kiện: gốc; σ 0,002/0,004/0,006 × seed 1–30;
   g6 15/10/7,5; ô G5 10 khung/s (camera 30, L 78) σ 0,004 × seed 1–30. Ghi TP, FP (lượt, như cổng G3), nhãn rõ trúng,
   nhãn nhẹ trúng, gộp mọi điều kiện theo người.
2. **Điều kiện được xét.** (a) Recall LOSO trên nhãn rõ ≥ 0,7 (gộp lượt chạy). (b) Ngưỡng đặt trên cả 6 người: G1 lõi
   ≥ 46/48 không clip đúng nào thành sai, 0 rep ảo; G2 f_min ≤ 7,5; G3 ≥ 80%; G5 đạt; G6 10 khung/s ≥ 44/48, 0 rep ảo;
   `scan-count-ux` A3–A5 không xấu hơn; mọi test qua.
3. **Chọn** ứng viên có **precision LOSO của người kém nhất** cao nhất (chỉ tính người có ít nhất một lượt phát hiện). Hoà
   (chênh ≤ 1 điểm %): precision LOSO gộp cao hơn → nhãn nhẹ trúng (LOSO) nhiều hơn → đơn giản hơn (`frame` < `rep` K 1 <
   `rep` K 2; m nhỏ hơn).
4. **Luật dừng.** Không ứng viên nào qua bước 2 có precision người kém nhất ≥ 80% **và** precision gộp ≥ 80%: ghi số, không
   đổi engine, không đổi ngưỡng. Ứng viên chọn là `frame` (không cơ chế mới): chỉ đổi ngưỡng nội dung, không thêm code.

### Cơ chế 2

1. **Bộ nhiễu loạn P** (nhóm lõi 48 lượt): phần nghỉ trước rep 1 ∈ {nguyên, 1,5 s, 1 s, 0,7 s} × nhịp ∈ {×1, ×0,9, ×0,8};
   sạch và σ 0,004 × seed 1–5. Mốc rep 1 lấy từ chu kỳ đầu engine hiện tại thấy ở bản gốc (chỉ để cắt phần nghỉ; không cắt
   vào rep). Không dùng nhịp chậm (kéo giãn thời gian cũng kéo giãn lỗi một khung của bộ nhận dạng, không thật).
2. **Ràng buộc.** 0 rep ảo trên 24 clip âm × 4 bài ở mọi điều kiện của F3; các cổng như bước 2 của cơ chế 1; test
   `noiseAdaptive.test.ts` qua không sửa.
3. **Chọn** D có tổng lượt đúng trên P lớn nhất; hoà → D nhỏ hơn. Báo thêm số người có lượt mất cả hiệp.
4. **Luật dừng.** Không D > 500 ms nào tăng tổng lượt đúng trên P mà giữ được ràng buộc: không đổi engine.

### Chung

- Hai cơ chế chọn độc lập, rồi đo lại cùng nhau: mọi cổng như trên và F3 vẫn 0 rep ảo. Cùng nhau mà lùi một cổng thì bỏ cơ
  chế 2 trước (lợi ích của nó chỉ đo được trên nhiễu loạn).
- Không id clip, id người, tên bộ dữ liệu trong engine hoặc `content/`. Ứng viên thua không ở lại trong `packages/core`.
- Không sửa ngưỡng cổng, không bỏ test. A6 giữ ngưỡng hiện tại.

## Kết quả

Lệnh: `bun tools/fixtures/r16Study.ts select-faults` và `select-floor` ở `2b68665`; cổng bằng `bun tools/fixtures/eval.ts
--detector mp-full --gates`, `--g6`, `apps/web-demo/scripts/scan-count-ux.ts`, F3 bằng `r16Study.ts phantom-check <D>`.

### Cơ chế 1: luật ngưỡng và LOSO

Giá trị theo rep lớn nhất của clip không gắn `hipSag` (gốc, σ 0,003/0,005 × 10 seed): s001 9,30°, s002 7,59°, s004 13,11°,
s010 9,49°, s016 −1,27° (s013 chỉ có clip gắn lỗi). Ngưỡng trên cả 6 người: 15° + m (m = 0 … 7,5).

LOSO, gộp mọi điều kiện của luật chọn (TP/FP là lượt; "—" = người không có lượt phát hiện nào):

| Ứng viên | Ngưỡng cả dev | s002 | s004 | s010 | Người kém nhất | Gộp | Nhãn rõ trúng | Nhãn nhẹ trúng |
|---|---|---|---|---|---|---|---|---|
| hiện tại (`frame`, luật R06) | 15° | 1453/0 | 0/1566 | 729/0 | **0%** | 58% | 124/124 | 124/620 |
| `frame` m 0 / 2,5 / 5 | 15 / 17,5 / 20° | | s004: 1566 / 937 / 132 FP | | 0% | 58% / 66% / 85% | 100% | 124/620 |
| **`frame` m 7,5** | **22,5°** | 306/0 | — | 241/0 | **100%** | **100% (547/0)** | **124/124** | **124/620** |
| `rep` K 1 m 0 / 2,5 | 15 / 17,5° | | s004: 257 / 30 FP | | 0% | 68% / 89% | 100% | 124/620 |
| `rep` K 1 m 5 | 20° | 124/0 | — | 119/0 | 100% | 100% (243/0) | 124/124 | 119/620 |
| `rep` K 1 m 7,5 | 22,5° | — | — | 1/0 | 100% | 100% (1/0) | **0/124** | 1/620 |
| `rep` K 2 m 0 | 15° | 149/0 | 0/119 | 197/0 | 0% | 74% | 124/124 | 124/620 |
| `rep` K 2 m 2,5 | 17,5° | 124/0 | — | 5/0 | 100% | 100% (129/0) | 124/124 | 5/620 |
| `rep` K 2 m 5 / 7,5 | 20 / 22,5° | | | | 100% / — | 100% / — | **45/124 / 0/124** | 0/620 |

s001, s013, s016 không có lượt phát hiện ở mọi ứng viên. Bước 2(a) loại `rep` K 1 m 7,5 và `rep` K 2 m 5, m 7,5 (recall nhãn
rõ < 0,7). Bước 3: ba ứng viên còn lại đạt người kém nhất 100% (`frame` m 7,5, `rep` K 1 m 5, `rep` K 2 m 2,5) và hoà ở precision
gộp 100%; nhãn nhẹ trúng: `frame` m 7,5 **124** > `rep` K 1 m 5 119 > `rep` K 2 m 2,5 5 → **chọn `frame` m 7,5**: không cơ chế mới,
`pushup.hipSag` 22,5°. Bước 2(b) với ngưỡng cả dev 22,5°: G1 46/48 cùng hai clip sai, 0 rep ảo; G2 f_min 7,5 (mọi ô giống hệt
mốc); G3 100% (tốc độ gốc 5/5, 10 khung/s 100%); G5 đạt (giống hệt mốc); G6 10 khung/s 44/48, 0 rep ảo (giống hệt mốc);
M1-7 recall nhãn rõ 1/1, nhãn nhẹ 1/5 (mốc cũng 1/5: `s010-bad`); `scan-count-ux` không đổi.

Lề thật của lựa chọn: ở 22,5° nhãn rõ duy nhất của dev (s002-bad) vẫn trúng ở mọi lượt chạy, nhưng chỉ nhờ các khung vượt
22,5° (trung vị theo rep của clip đó 15,7°, rep cao nhất 20,8°). Một người võng rõ mà khung đọc ra dưới 22,5° sẽ không được
nhắc: precision đổi lấy recall, đúng thứ tự ưu tiên của luật.

### Cơ chế 2: D

Bộ P (48 lượt lõi × 4 mức nghỉ × 3 nhịp × 6 lượt nhiễu = 3456 lượt):

| D | Lượt đúng | Lượt mất cả hiệp (đếm 0) | Người có lượt mất cả hiệp |
|---|---|---|---|
| một cửa sổ (hiện tại) | 3284 | 36 | mendeley-s016, mmfit-w05 |
| 1000 ms | **3296** | **0** | — |
| 1500 ms | 3296 | 0 | — |

1000 và 1500 hoà trên P → D = 1000 ms là ứng viên của bước 3. Ràng buộc (bước 2):

- F3 với D 1000 (24 clip âm × 4 bài × mọi điều kiện, 26 304 lượt): 0 rep ảo. G1/G2/G5/G6 giống hệt mốc (cùng bảng). Bộ nhiễu
  loạn của chẩn đoán: không còn lượt chuyển hẹn giờ nào (mốc: 6 ở nhịp ×0,8, 4 ở ×0,7).
- **`noiseAdaptive.test.ts` trượt 5 test** (4 trong nhóm "RepCounter: noise threshold": nâng biên độ theo k × độ rung,
  báo ồn theo độ rung, bỏ qua dao động dưới k × độ rung, chỉ đo trong tư thế bắt đầu; và "emits SIGNAL_TOO_NOISY once…");
  thêm `tools/fixtures` "timer mode in the evaluation (R09)". Nguyên nhân: trước khi phép đo đủ D, biên độ tối thiểu là giá trị nội dung; một tư thế
  bắt đầu ồn hơn giá trị đó rời "nghỉ" ngay sau cửa sổ đầu, và phép đo dừng ở khoảng 500 ms, không bao giờ đủ D. Tức cơ chế
  làm mất đúng việc nó phải giữ: nhận ra tín hiệu ồn thật.
- Cách cài thứ hai (phép đo chỉ dừng vì rời nghỉ khi đã đủ D), đo **sau** khi thấy lần trượt trên, chỉ để ghi lại: vẫn trượt
  3 test lõi. Không đo P, không xét.

**Luật dừng (cơ chế 2):** không D > 500 ms nào giữ được ràng buộc → không đổi engine. Tuỳ chọn đo đã gỡ khỏi `packages/core`.

### Cùng nhau

Chỉ còn đổi ngưỡng `pushup.hipSag`. Số của commit cuối ở round log mục 4: G1–G6 và `scan-count-ux` giống hệt mốc, trừ
precision push-up (G3 100% / 100%).

## Quyết định

1. `content/exercises/pushup.json`: `pushup.hipSag` `maxDeg` 15 → **22,5**. `pushup.hipPike` giữ 20°. Không thêm cơ chế chấm
   theo rep (thua theo luật).
2. Không đổi mức nhiễu (cơ chế 2 dừng theo luật). F2 còn mở.
3. F3 (rep ảo) không có cơ chế ở round này.
4. Mã đo của hai cơ chế đã gỡ khỏi `packages/core`; tái lập ở `2b68665` (`r16Study.ts select-faults`, `select-floor`,
   `phantom-check 1000`).

## Hệ quả

- Ước lượng LOSO của precision lỗi push-up tăng từ 58% (người kém nhất 0%) lên 100% (547/0), nhưng chỉ trên 6 người, 2 người
  có lượt phát hiện. Đây là ước lượng dev, không phải số holdout.
- Ít lời nhắc hông võng hơn: trên dev ở tốc độ gốc, lượt phát hiện push-up 18 → 5 (s002-bad 11 → 3, s010-bad 6 → 2,
  s004-good 1 → 0); nhãn rõ 1/1 và nhãn nhẹ 1/5 không đổi. Người võng vừa phải ít được nhắc hơn.
- F2 còn nguyên: người tập bắt đầu ngay khi cổng tư thế vừa ổn định, hoặc tập nhanh, vẫn có thể bị chuyển sang hẹn giờ vì
  chính chuyển động của họ (dev: 36/3456 lượt của bộ P mất cả hiệp, hai người). Sửa đúng cần phân biệt "ồn" với "đang chuyển
  động" khi đo mức nhiễu, không chỉ đòi đo lâu hơn; việc của round sau, ADR riêng.
- Không có cơ chế nào nhắm rep ảo khi chấm squat trên động tác giống squat (QC-R15). Rủi ro còn mở.
