# ADR-0030: Squat góc chính diện chỉ được đếm khi hông hạ thật

- Trạng thái: **Đề xuất** (R19, theo `docs/qc/PREREG-R19.md` mục 2 và 5-D2). Mọi mục trước "Kết quả" viết **trước khi đo
  bất kỳ số nào của vòng này** (kể cả phân bố trên dev) và commit riêng. "Kết quả" và "Quyết định" điền sau.
- Liên quan: ADR-0004 (bộ đếm v2), ADR-0010 (bằng chứng mở hiệp), ADR-0011 và phần B (đơn vị cơ thể; `hipLeg` bị loại ở
  ngưỡng 0,15), ADR-0021 (thân thẳng ở đỉnh), ADR-0027 (hai cơ chế không nhận; bộ thử khó).
- Code dự kiến: `packages/core/src/counter.ts` (`gate`, `countAtPeak`), `exercise.ts` (`CounterSignal.hipDrop`),
  `checkExercise.ts`, `content/schema/exercise.schema.json`, `content/exercises/squat.json`; công cụ
  `tools/fixtures/r19Study.ts`; test `packages/core/src/__tests__/hipDrop.test.ts`.

## Bối cảnh

PM đo trên bộ kiểm định (builder không đọc dữ liệu đó, chỉ nhận mô tả hiện tượng):

- Ở góc chính diện, tín hiệu đếm squat là độ cao hông so với mắt cá (`hipHeight`, `scale: rest`). Người đứng nhấc một chân
  (dậm chân tại chỗ giữa hai hiệp, bước đi sau rep cuối) thì mắt cá đi lên trong ảnh, tín hiệu giảm như một lần ngồi xuống,
  dù hông không hạ.
- Hậu quả: 5 rep squat ảo trên một clip đứng nghỉ, và một rep thừa ngay sau một hiệp thật (hiệp đang mở).
- Vết chu kỳ của engine: các chu kỳ ảo có `hipDrop` 0,000–0,008 đơn vị ảnh; squat thật (cả hai góc) có `hipDrop` 0,106–0,215.

Engine đã ghi sẵn ở mỗi chu kỳ (từ R11 phần B, chỉ để chẩn đoán): `hipDrop` = quãng trung điểm hông đi xuống nhiều nhất kể từ
khung chu kỳ rời nghỉ (trục dọc ảnh), và `legUnit` = chiều dài chân (đùi + cẳng chân) của chính người tập theo `BodyUnits`
(ADR-0011). Chưa luật nào dùng hai số này.

Hai lần thử trước và vì sao lần này khác:

- ADR-0011 phần B thử `hipLeg ≥ 0,15` để chặn người **ngồi ghế cúi người**: không chặn được (nửa số chu kỳ đó hạ hông
  0,14–0,35 chân) và mất 37 lượt squat góc ngang. Mục tiêu lần này khác: chu kỳ mà hông **gần như không hạ**.
- ADR-0027 thử tỉ lệ "hông hạ ÷ chân ngắn lại theo tín hiệu" (≥ 0,55) chỉ ở chu kỳ mở hiệp: mất 7 lượt của một người ở góc
  ngang. Lần này không dùng tỉ lệ đó, và áp cho cả chu kỳ trong hiệp đã mở (rep thừa sau hiệp thật nằm ở đó).

## Cơ chế (đúng một cơ chế cho cả vòng)

Một tín hiệu đếm có thể khai báo trong nội dung:

```json
"hipDrop": { "unit": "leg", "min": 0.05, "reason": "…", "chosen": "…" }
```

Với mọi chu kỳ đo trên tín hiệu đó: **tỉ lệ = `hipDrop` ÷ chiều dài đơn vị cơ thể lúc chu kỳ kết thúc**. Tỉ lệ nhỏ hơn `min`
thì chu kỳ **không phải một rep**:

1. **Hiệp chưa mở:** xử lý như chu kỳ sai tư thế bắt đầu (ADR-0011 mục 3): không được giữ làm bằng chứng, chuỗi đang giữ bị bỏ,
   không thành số tạm, không được tính theo rule a.
2. **Hiệp đã mở:** không đếm, không vào biên độ tham chiếu, không làm mới đồng hồ kết thúc hiệp. Hiệp vẫn mở và tự đóng theo
   luật nghỉ có sẵn.
3. **`countAt: peak`:** không đếm sớm ở đỉnh khi tỉ lệ tính tới lúc đó còn dưới `min`; chu kỳ được xét lại khi kết thúc.
4. **Không đo được thì cho qua** (thiếu khớp hông, đơn vị chưa ước lượng được: đầu phiên, vừa lùi ra xa), như ADR-0011 và 0021.

Không có id clip, tên người hay tên bộ dữ liệu trong code và nội dung. Không hằng số theo bài trong `packages/core`.

### Đơn vị: `hipDrop` ÷ `leg`

- `hipDrop` tính theo chiều dọc ảnh; `leg` (p90 của đùi + cẳng chân trong 10 s, ADR-0011) cùng đơn vị ảnh, nên tỉ lệ không
  đổi theo khoảng cách tới máy. `leg` đã là đơn vị của tư thế bắt đầu squat góc chính diện (`start.unit`), có sẵn phát hiện
  lùi ra xa (phụ lục R15-A8) và đã được kiểm trên dev.
- Không dùng `torso`: người squat đổ người về phía máy làm thân ngắn lại trên ảnh ở góc chính diện. Không dùng mức nghỉ của
  chính tín hiệu: tín hiệu góc gối không có mức nghỉ theo độ dài, và một đơn vị chung cho mọi tín hiệu thì đọc vết chu kỳ dễ
  hơn (PM tính lại được từ `hipDrop` và `legUnit` trong vết).
- `hipDrop` giữ đúng định nghĩa đang có trong vết chu kỳ (so với **một khung** lúc rời nghỉ), để số PM đã đo trên bộ kiểm định
  dùng được nguyên vẹn. Hệ quả đã biết: khung rời nghỉ là khung cuối mà tín hiệu còn trong 25% biên độ tối thiểu, nên với squat
  nông, `hipDrop` đo được có thể thiếu tới 0,25 × `minAmplitude` so với quãng hạ thật.

### Luật chọn ngưỡng (chỉ dữ liệu dev)

Với mỗi tín hiệu `s` đang xét:

- **D_s** = tỉ lệ của mọi rep **engine đã đếm** trên các lượt squat dương dev đúng góc của `s`: sạch, và nhiễu σ 0,002 / 0,004 /
  0,006 × 30 seed (`mp-full`), đo khi cơ chế tắt.
- **g_s** = quãng hông hạ (theo chân) của chu kỳ nông nhất mà nội dung cho tín hiệu đếm, nếu hông làm hết phần việc:
  - tín hiệu độ cao hông `scale: rest`: g = `minAmplitude` × 1 chân (mức nghỉ là độ cao hông khi đứng thẳng, bằng 0,87–1,03
    chân trên dev theo ADR-0011);
  - tín hiệu góc gối: g = sin(`rom.start`/2) − sin((`rom.start` − `minAmplitude`)/2), đùi và cẳng chân dài bằng nhau.
- **Ngưỡng T_s = 0,5 × min(min D_s, g_s), làm tròn xuống bước 0,05** (bước của ADR-0011). Một nửa: chu kỳ được đếm khi hông
  làm ít nhất một nửa phần việc mà chu kỳ nông nhất đòi. `g` có mặt vì người dev squat sâu: chỉ dùng min D sẽ đặt ngưỡng cao
  hơn một squat nông mà `main` đang đếm.
- **T_s làm tròn về 0 thì tín hiệu đó không khai báo cơ chế**: ngưỡng dưới 0,05 chân nằm trong nhiễu của phép đo.

Dự đoán viết trước (từ nội dung và số của ADR-0011 phần B, chưa đo gì ở vòng này):

| Tín hiệu | min D (ADR-0011 B) | g | T dự đoán |
|---|---|---|---|
| squat · chính diện · `hipHeight` | 0,34 | 0,11 | 0,5 × 0,11 = 0,055 → **0,05** |
| squat · góc ngang · `knee` | 0,06 | sin 87,5° − sin 75,5° = 0,031 | 0,015 → **0: không khai báo** |

### Áp dụng cho bài và góc nào (luật)

Một tín hiệu được khai báo `hipDrop` khi đủ ba điều: (1) mỗi rep của bài là một lần hạ hông với hai bàn chân trên sàn; (2) T
theo luật trên ≥ 0,05; (3) qua mọi ràng buộc bên dưới.

- **Squat góc chính diện:** bắt buộc xét (đây là chỗ lỗi được quan sát).
- **Squat góc ngang:** theo dự đoán, luật cho T = 0. Tín hiệu góc gối với `minAmplitude` 24° nhận cả chu kỳ mà hông chỉ hạ
  0,03 chân, nên một ngưỡng ở đó hoặc không chặn được gì, hoặc làm mất rep `main` đang đếm. Nếu số đo cho T ≥ 0,05 (dự đoán
  sai) thì góc ngang được xét **sau** góc chính diện, như một bước thêm: giữ khi qua mọi ràng buộc, bỏ khi trượt mà không ảnh
  hưởng kết quả của góc chính diện.
- **Lunge:** cùng tín hiệu góc gối, cùng hình học với squat góc ngang; ngoài phạm vi D2 của vòng này, không xét.
- **Dang tay, gập bụng, chống đẩy:** không phải bài hạ hông, không bao giờ khai báo.
- **Squat một chân và step-down** (hai demo gối, `tools/fixtures/knee.ts`) dùng đường đo riêng; kết quả phải giữ nguyên 4/4 và 2.

### Ràng buộc (ngưỡng T trên mọi người dev)

- **C1 — bỏ một người:** với mỗi người dev, ngưỡng tính từ những người còn lại theo đúng luật trên; mọi lượt squat (cả hai
  góc, các điều kiện của D) của người đó mà `main` đếm đúng phải vẫn đúng. **0 lượt mất.**
- **C2 — cổng dev:** G1, G2, G3, G5, G6 (`eval.ts --detector mp-full --gates` và `--g6`) và
  `apps/web-demo/scripts/scan-count-ux.ts` (A3–A6) không kém `main`. (Việc 2 của vòng, `pushup.hipPike` im lặng, đổi mẫu số
  của G3; G3 được báo riêng cho từng thay đổi.)
- **C3 — rep ảo trên clip âm dev:** `r17Study.ts phantom` vẫn 0.
- **C4 — bộ thử khó của ADR-0027:** `r18Study.ts hard`, báo trước/sau; số lượt mở hiệp ảo và số rep ảo không tăng.
- **Test tổng hợp** (bắt buộc, `hipDrop.test.ts`): (1) người đứng yên, hai mắt cá nhấc luân phiên khoảng 1,2 s một lần, cao
  0,10–0,15 chiều cao ảnh trong khoảng 0,4 s, hông và vai cố định, góc chính diện → 0 rep, và ghi số `main` đếm trên cùng
  chuỗi; (2) N squat thật rồi 3 lần nhấc chân → đúng N; (3) squat thường ở hai góc vẫn đếm đúng; (4) squat nông (một phần tư
  tầm) vẫn đếm.
- Mọi test đang có phải qua, không sửa ngưỡng cổng, không bỏ test.

Báo cáo thêm, không phải ràng buộc: tỉ lệ lớn nhất mà chuỗi nhấc chân tổng hợp tạo ra ở σ 0 / 0,002 / 0,004 / 0,006 (lề
phía rep ảo), và tỉ lệ nhỏ nhất của rep thật trên dev (lề phía thật).

### Luật dừng

- Góc chính diện: T làm tròn về 0, hoặc trượt một trong C1–C3, hoặc trượt test tổng hợp → **không đổi engine, không đổi nội
  dung squat**, ghi kết quả. Không thử ngưỡng khác, không thử đơn vị khác, không cơ chế thứ hai.
- C4 tệ hơn `main` → cũng dừng.
- Code của cơ chế chỉ ở lại `packages/core` khi được nhận.

## Rủi ro biết trước

- Lề phía rep ảo mỏng hơn lề phía thật: ngưỡng 0,05 chân cao hơn `hipDrop` ảo PM thấy (≤ 0,008 đơn vị ảnh) khi chân dài hơn
  0,16 chiều cao ảnh. Người đứng rất xa máy có thể lọt.
- Nhiễu landmark làm `hipDrop` của người đứng yên lớn hơn 0 (nó là giá trị lớn nhất trong chu kỳ). Mức đó được đo và báo cáo.
- Cơ chế không chặn người vừa nhấc chân vừa nhún hông trên 0,05 chân, và không chạm tới người ngồi ghế cúi người (ADR-0011 phần
  B, ADR-0027: hông của họ hạ thật).
- Góc ngang (nếu không khai báo) vẫn như `main`: dậm chân khi quay ngang làm gối gập, hông đứng yên. Mức độ được báo bằng
  chuỗi tổng hợp, không sửa ở vòng này.

## Kết quả

(điền sau khi đo)

## Quyết định

(điền sau khi đo)
