# ADR-0024: Chấm lỗi đường thẳng theo rep, và chỉ dùng mức nhiễu khi đã đo đủ tư thế bắt đầu

- Trạng thái: **Đề xuất** (R16, gói engine). Mọi mục trước "Kết quả" viết **sau chẩn đoán trên engine hiện tại và trước khi
  đo bất kỳ ứng viên nào**; commit riêng, trước mọi commit đo.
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

(điền sau khi đo)
