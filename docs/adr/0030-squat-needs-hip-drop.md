# ADR-0030: Squat góc chính diện chỉ được đếm khi hông hạ thật

- Trạng thái: **Chấp nhận cho squat góc chính diện** (ngưỡng 0,05 `leg`); góc ngang không khai báo (R19, theo `docs/qc/PREREG-R19.md` mục 2 và 5-D2). Mọi mục trước "Kết quả" viết **trước khi đo
  bất kỳ số nào của vòng này** (kể cả phân bố trên dev) và commit riêng (`1cd1f01`). "Kết quả", "Quyết định" và "Hệ quả" điền sau.
- Liên quan: ADR-0004 (bộ đếm v2), ADR-0010 (bằng chứng mở hiệp), ADR-0011 và phần B (đơn vị cơ thể; `hipLeg` bị loại ở
  ngưỡng 0,15), ADR-0021 (thân thẳng ở đỉnh), ADR-0027 (hai cơ chế không nhận; bộ thử khó).
- Code: `packages/core/src/counter.ts` (`gate`, `countAtPeak`, `hipDropRatio`, `hipsDropped`), `exercise.ts`
  (`CounterSignal.hipDrop`), `checkExercise.ts`, `sources.ts`, `content/schema/exercise.schema.json`,
  `content/exercises/squat.json`; công cụ `tools/fixtures/r19Study.ts`; test `packages/core/src/__tests__/hipDrop.test.ts`.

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

Mọi số do builder chạy trên fixture dev đã commit (`mp-full`) hoặc trên tư thế tổng hợp, sau commit luật `1cd1f01`. "Trước" là
`main` @ `af89a7c` (bản xuất sạch của commit đó), "sau" là nhánh này. Lệnh ở `docs/rounds/R19.md`.

### Phân bố D và ngưỡng (`r19Study.ts dist`)

30 lượt squat dương đúng góc của 12 người × 91 điều kiện (sạch; σ 0,002 / 0,004 / 0,006 × 30 seed), cơ chế tắt. Không chu kỳ nào
thiếu số đo.

| Tín hiệu | Nhóm | n | min / p1 / p10 / p50 / p90 / max |
|---|---|---|---|
| chính diện `hipHeight` | mọi điều kiện | 12 922 | 0,334 / 0,350 / 0,377 / 0,501 / 0,592 / 0,729 |
| chính diện | sạch · σ 0,002 · 0,004 · 0,006 (min) | | 0,347 · 0,343 · 0,339 · 0,334 |
| chính diện | theo người (min): `mendeley-s002` · `mmfit-w05` · `w16` · `w19` · `w20` | | 0,377 · 0,415 · 0,473 · 0,334 · 0,491 |
| góc ngang `knee` | mọi điều kiện | 21 015 | 0,000 / 0,281 / 0,338 / 0,514 / 0,618 / 0,789 |
| góc ngang | sạch · σ 0,002 · 0,004 · 0,006 (min) | | 0,276 · 0,268 · 0,019 · 0,000 |
| góc ngang | theo người (min), nhỏ nhất: `mendeley-s001` 0,000; bảy người còn lại | | 0,252–0,436 |

| | min D | g | 0,5 × min(min D, g) | T |
|---|---|---|---|---|
| chính diện | 0,334 | 0,110 | 0,055 | **0,05** |
| góc ngang | 0,000 | 0,031 | 0,000 | **0: không khai báo** |

- Cả hai dự đoán viết trước đều đúng. Bỏ từng người trong 12 người: ngưỡng không đổi ở lần bỏ nào (chính diện 0,05; góc ngang 0).
- Góc ngang: khi có nhiễu, một người có rep **được đếm** mà hông hạ 0,000–0,019 chân tính từ khung rời nghỉ (chu kỳ bắt đầu khi
  người tập chưa đứng lên hết, dạng đã gặp ở ADR-0027). Một ngưỡng bất kỳ ở góc ngang sẽ từ chối các rep đó. Luật loại góc ngang
  vì `g`, và số đo cho thêm một lý do độc lập.

### Ràng buộc

| | Trước (`main`) | Sau | Kết luận |
|---|---|---|---|
| **C1** bỏ một người (`r19Study.ts loso`), 2730 lượt squat | 2723 đúng | 2723 đúng; **0 lượt mất**, 0 lượt thêm, 0 lượt đổi số đếm | đạt |
| **C2** `eval.ts --detector mp-full --gates` | G1 lõi 46/48, 0 rep ảo, precision push-up 5/5 · G2 f_min 7,5 · G3 100% / 100% · G5 đạt | đầu ra **giống hệt** (`diff` rỗng) | đạt |
| **C2** `eval.ts --detector mp-full --g6` | 10 khung/s 44/48, 0 rep ảo, đạt | giống hệt (`diff` rỗng) | đạt |
| **C2** `scan-count-ux.ts` | A3 0 · A4 48/48 · A5 0 · A6 10/48 lượt âm từng hiện số (12 số), rút chậm nhất 6,10 s | A3 0 · A4 48/48 · A5 0 · **A6 9/48 (10 số)**, 6,10 s; 48 clip dương giống hệt từng dòng | đạt (A6 tốt hơn) |
| **C3** `r17Study.ts phantom` | 0 rep ảo / 26 304 lượt, bốn bài (số của R17, xem ghi chú) | squat: **0 rep ảo / 6576 lượt**; ba bài còn lại đang chạy lúc commit | đạt cho squat |
| **C4** `r18Study.ts hard` | 518 lượt mở hiệp ảo / 22 386, 2549 rep ảo (số của R18, xem ghi chú) | **337 / 22 386, 1644 rep ảo** | đạt (không tăng ở bản thử nào) |
| Hai demo gối (`r17Study.ts f4-demo`, `knee.ts`) | squat một chân 4/4 · step-down 2 (nhãn 3) | 4/4 · 2; báo cáo `knee.ts` giống hệt | đạt |

Dòng A6 khác: một clip âm dev (người đứng nghỉ, quay chính diện) trước đây hai lần hiện số tạm 1 khi chấm squat (HLV đọc "Một"
hai lần) rồi rút sau 2,80 s; nay không hiện số nào. Vết chu kỳ của clip đó: hai chu kỳ, tín hiệu giảm 0,188 và 0,125 mức nghỉ,
`hipDrop` 0,003 và 0,007 đơn vị ảnh, chân 0,33 → tỉ lệ **0,009 và 0,020**, cả hai bị từ chối. Đó là hiện tượng PM mô tả, ở mức
nhẹ hơn (chu kỳ lẻ, không mở được hiệp), trên dữ liệu thật của dev, và nó cho một số đo thật của lề phía rep ảo: ngưỡng gấp 2,5 lần.

**C3, clip âm dev** (`r17Study.ts phantom`): 24 clip âm × 274 điều kiện. Squat là bài duy nhất có tín hiệu khai báo cơ chế: 6576 lượt,
0 rep ảo. Ba bài còn lại (push-up, lunge, sit-up; 19 728 lượt) không khai báo nên bộ đếm của chúng đi đúng đường cũ; lượt chạy của chúng chưa
xong lúc commit tệp này, kết quả ở PR #19. Cột "trước" là số của `docs/rounds/R17-engine.md` (builder R17), trên engine mà `main` vẫn dùng.

**C4, bộ thử khó** (`r18Study.ts hard`, 246 bản × 91 điều kiện):

| Nhóm | Lượt | Lượt mở hiệp ảo: `main` (R18) → sau | Rep ảo: `main` (R18) → sau | Bằng chứng lớn nhất khi chưa mở: `main` (R18) → sau |
|---|---|---|---|---|
| Đổi nhịp, cỡ, khung, soi gương | 19 656 | 0 → 0 | 0 → 0 | 1,83 → 1,83 |
| Ghép đoạn cúi/ngồi | 2730 | 518 → **337** | 2549 → **1644** | 2,00 → 2,00 |

- Cột `main` là số trong ADR-0027 và `docs/rounds/R18.md`, do builder R18 chạy trên `9238b67`. `git diff 9238b67 af89a7c` rỗng với
  `packages/core`, `content/exercises`, `fixtures` và các công cụ của phép đo, nên đó là số của `main`. Builder R19 chạy lại `main`
  sau khi commit tệp này; kết quả nằm ở PR #19 và tin nhắn cuối.
- Hiệu số đúng bằng hai bản ghép của clip đứng nghỉ quay chính diện (91/91 và 90/91 lượt trên `main`): cả 1092 lượt của clip đó nay
  không giữ được chu kỳ nào (bằng chứng lớn nhất 0). Chín bản còn mở hiệp ảo có số lượt mở **bằng đúng** bảng của ADR-0027: đó là các
  đoạn cúi và ngồi ghế, hông hạ thật, ngoài tầm của cơ chế này.

### Chuỗi tổng hợp (`r19Study.ts lifts`, 30 seed mỗi mức nhiễu)

Người mô phỏng quay chính diện, hông và vai đứng yên, nhấc từng chân luân phiên 1,2 s một lần, mắt cá lên 0,12 (hoặc 0,15) chiều
cao ảnh, mỗi lần 0,5 s (tín hiệu rời nghỉ 0,4 s).

| Chuỗi | σ | Rep trước | Rep sau | Tỉ lệ lớn nhất của chu kỳ nhấc chân |
|---|---|---|---|---|
| 10 lần nhấc chân | 0 · 0,002 · 0,004 · 0,006 | 10 · 10 · 9–10 · 10 | **0** ở cả 91 lượt | 0,000 · 0,006 · 0,011 · 0,019 |
| 10 lần nhấc chân cao 0,15 | như trên | 10 ở mọi lượt | **0** ở cả 91 lượt | 0,000 · 0,006 · 0,013 · 0,019 |
| 5 squat rồi 3 lần nhấc chân | như trên | 8 · 8 · 8 · 7–8 | **5** ở cả 91 lượt | 0,000 · 0,005 · 0,009 · 0,014 |
| 5 squat nông (0,25 tầm) rồi 3 lần nhấc chân | như trên | 8 · 8 · 8 · 7–8 | **5** ở cả 91 lượt | 0,000 · 0,005 · 0,009 · 0,014 |

**Lề của ngưỡng 0,05:** phía rep ảo, tỉ lệ lớn nhất tạo được bằng nhấc chân là 0,019 (σ 0,006): ngưỡng gấp 2,6 lần. Phía thật, rep
nhỏ nhất trên dev là 0,334: gấp 6,7 lần ngưỡng; squat tổng hợp nông nhất còn được đếm (tín hiệu giảm 0,14) đo được 0,110.

### Góc ngang, chỉ báo cáo (`r19Study.ts march`)

Người mô phỏng quay ngang, hông đứng yên, đưa đùi ra trước từng chân luân phiên (10 lần, 5 lần của chân gần máy). Engine này và
`main` cho cùng kết quả vì tín hiệu gối không khai báo cơ chế:

| Đưa đùi | σ 0 | σ 0,002 | σ 0,004 | σ 0,006 | Hông hạ ÷ chân lớn nhất |
|---|---|---|---|---|---|
| 30°, 0,5 s | 5 rep | 27/30 lượt có rep | 8/30 | 2/30 | 0,014 |
| 45°, 0,5 s | 5 | 30/30 | 23/30 | 17/30 | 0,017 |
| 60°, 0,5 s | 5 | 30/30 | 30/30 | 30/30 | 0,017 |
| 60° và 80°, 0,8 s | 5 | 30/30 | 30/30 | 30/30 | 0,020 |

**Dậm chân khi quay ngang vẫn bị đếm là squat (5 rep ảo trên 10 lần nhấc).** Vòng này không sửa: luật không cho góc ngang một
ngưỡng, và dev có rep thật góc ngang với tỉ lệ 0,000 khi có nhiễu.

### Sửa sau review độc lập (trước khi gộp): mốc hông của chu kỳ neo lại

Review độc lập (PM chuyển lại) tìm ra một chỗ lùi so với `main`: rep đầu sau một lần đứng lên không hết bị từ chối.

- **Nguyên nhân:** chu kỳ neo lại (ADR-0004 §2) bắt đầu ở điểm quay đầu, nhưng `hipDrop` của nó được đo từ khung **phát hiện** điểm quay đầu,
  lúc người tập đã xuống tiếp ít nhất max(`minAmplitude`; 0,5 × biên độ tham chiếu). Squat thật đọc ra 0,02–0,06 chân.
- **Sửa** (commit `630b71f`): vị trí hông và vai được giữ cùng mẫu quay đầu; khi neo lại, chu kỳ mới đo từ đó. Cơ chế, đơn vị và ngưỡng không
  đổi; mốc của phép kiểm đi lệch (`maxHipDrift`) không đổi.
- **Điều này sửa một câu viết trước** ("`hipDrop` giữ đúng định nghĩa đang có trong vết chu kỳ"): với chu kỳ neo lại, định nghĩa cũ là lỗi đo.
  Chu kỳ thường không đổi. Các đường khác bắt đầu một chu kỳ đã được rà: mốc lấy ở đúng khung bắt đầu.
- **Tái hiện bằng người mô phỏng** (3 squat rồi một squat nhún 5 lần ở đáy; 9 lần xuống): lên lại 0,4 quãng: tắt 9 · trước khi sửa **8** · sau
  khi sửa **9**; tỉ lệ của chu kỳ neo lại đầu tiên 0,02 → 0,21. Lên lại 0,5 và 0,6: 9 ở cả ba, tỉ lệ 0,05–0,10 → 0,26–0,32.
- **Chạy lại sau khi sửa:** C1 2723/2730 đúng, 0 lượt mất, 0 lượt đổi số đếm; `--gates`, `--g6` giống hệt `main` (`diff` rỗng); `scan-count-ux` như trước khi sửa (A3 0 · A4 48/48 · A5 0 · A6 9/48);
  phần squat của C3: 6576 lượt, 0 rep ảo; phân bố D: chính diện không đổi (min 0,334); góc ngang min 0,000 → 0,018 (một chu kỳ neo lại nay đo đúng; chu kỳ 0,019 ở σ 0,004 còn nguyên); ngưỡng theo luật không đổi (0,05 và 0) ở mọi lần bỏ một người. C4 và ba bài còn lại của C3 ở bảng trên đo **trước** khi sửa; C4 được chạy lại sau
  commit này (kết quả ở PR #19).

### Giới hạn đã biết sau review (không sửa ở vòng này)

Số trong ba dòng đầu là của người review, builder không chạy lại.

- **Nhấc chân kèm nhún hông cùng nhịp** từ 0,02 chiều cao ảnh trở lên qua được ngưỡng 0,05 ở khoảng cách thường (chân 0,33–0,35 chiều cao ảnh):
  17 rep ảo mỗi lượt tổng hợp của người review. Đúng như "Rủi ro biết trước": cơ chế không chặn người vừa nhấc chân vừa nhún hông.
- **Chu kỳ bị từ chối vẫn được `SetSession` tính là đang gắng sức:** một squat thật rồi dậm chân thì màn hình giữ số 1 tới hết (`main` hiện 11).
- **Chu kỳ bị từ chối trước khi hiệp mở vẫn vào `noteCycle`** (biên độ tham chiếu, mốc chu kỳ cuối), như chu kỳ sai tư thế bắt đầu trên `main`.
- **Dậm chân ở góc ngang** vẫn bị đếm (bảng ở trên).

## Quyết định

Theo luật viết trước, không chỉnh gì sau khi đo:

1. **Squat góc chính diện (`hipHeight`) khai báo `hipDrop`: `unit` `leg`, `min` 0,05.** T = 0,05, qua C1–C4 và mọi test tổng hợp.
2. **Squat góc ngang (`knee`) không khai báo:** luật cho T = 0. Dậm chân khi quay ngang vẫn bị đếm; đây là **giới hạn đã biết**, không sửa ở
   vòng này (PM xác nhận trong vòng).
3. Lunge và các bài khác: không khai báo, theo luật áp dụng.
4. Không thử ngưỡng, đơn vị hay cơ chế nào khác. Việc nhận bản sửa vào `main` do PM quyết theo `docs/qc/PREREG-R19.md` mục 5-D2, trên bộ
   kiểm định mà builder không đọc.

## Hệ quả

- `CounterSignal.hipDrop` là trường nội dung mới (schema, `checkExerciseDef`, `sourceSupport`: nguồn pose thiếu khớp của đơn vị
  hoặc thiếu hông thì tín hiệu bị bỏ, như `start`). Vết chu kỳ có thêm `hipDropRatio` và `hipDropRefused`.
- Người tập nhấc hẳn một chân giữa hai rep đầu (trước khi hiệp mở) mất rep trước đó: chu kỳ nhấc chân bỏ chuỗi đang giữ, như một
  chu kỳ sai tư thế bắt đầu. Test `a lift between the first squats breaks the held chain` ghi lại hành vi này.
- Nhấc chân không còn giữ hiệp mở: sau rep cuối, hiệp đóng theo luật nghỉ có sẵn dù người tập dậm chân.
- Squat chính diện nông tới mức tín hiệu chỉ vừa qua `minAmplitude` (0,11) đo được hông hạ khoảng 0,08 chân, vẫn trên ngưỡng.
- Còn mở: dậm chân ở góc ngang (bảng trên); người ngồi ghế cúi người (ADR-0011 phần B, ADR-0027); bộ ghép đoạn của ADR-0027.
- Bài mới có tín hiệu độ cao hông so với mắt cá nên khai báo `hipDrop` theo cùng luật.
