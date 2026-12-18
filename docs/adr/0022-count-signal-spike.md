# ADR-0022: Lọc gai một khung của tín hiệu đếm trước bộ đếm

- Trạng thái: **Đề xuất** (R15, gói C1). Mọi mục trước "Kết quả" viết **trước khi sửa engine và trước khi đo**.
  "Kết quả" và "Quyết định" điền sau khi đo trên dev.
- Liên quan: ADR-0004 (bộ đếm v2), ADR-0006 vòng 4 (G6), ADR-0010 (bằng chứng mở hiệp), `docs/rounds/R15-engine.md`
  mục 4.4, `docs/MVP_CHECKLIST.md` dòng C1.

## Bối cảnh

C1: G6 ở 10 khung/s đạt 44/48 lõi, cần ≥ 45/48 và 0 rep ảo. Chẩn đoán ở R15-engine (mục 4.4): hai clip squat sai ở 10
khung/s đều do **gai một khung của tín hiệu đếm** (góc gối). Ở 30 khung/s bộ làm mượt One Euro hạ được gai; ở 10 khung/s
khoảng cách giữa hai khung gấp ba nên bộ lọc theo kịp gai và giữ gần nguyên.

- Một gai về phía đỉnh ở đáy rep (gối đọc 180° giữa hai khung 75° và 143°) làm bộ đếm coi rep đã về đỉnh: chu kỳ đóng sớm,
  thừa một rep.
- Một gai về phía đỉnh lúc nghỉ (171° khi đỉnh thật khoảng 159°) làm mức nghỉ chốt sai, rep sau không về đủ 65% quãng
  đường.

Bộ đếm đọc mức nghỉ là giá trị "về phía đỉnh" xa nhất và kết thúc rep khi tín hiệu về 65% biên độ, nên một mẫu sai đơn lẻ
đủ để đổi số đếm.

## Quyết định (một luật, một hằng số)

Engine đưa cho bộ đếm mỗi giá trị tín hiệu **trễ một khung đã đưa**. Khi khung sau tới, giá trị giữa `b` được so với hai
mẫu kề `a` (trước) và `c` (sau):

- **Gai** khi `b` lệch khỏi **cả hai** mẫu kề **cùng một hướng**, và mỗi độ lệch lớn hơn `D`:
  `(b − a)` và `(b − c)` cùng dấu, `min(|b − a|, |b − c|) > D`.
- Gai được thay bằng **trung vị của ba mẫu** (`median(a, b, c)`, tức mẫu kề gần `b` hơn). Không phải gai: giữ nguyên.
- `D = SPIKE_FRACTION × m`, với `m` là biên độ tối thiểu bộ đếm đang dùng (`minAmplitude` của nội dung, hoặc ngưỡng nhiễu
  đo trong phiên nếu lớn hơn, như ADR-0004/noise). Tín hiệu `scale: rest` đo theo tỉ lệ mức nghỉ, nên `D` nhân thêm mức
  nghỉ hiện tại của bộ đếm. Chưa có `m` (hoặc chưa có mức nghỉ với `scale: rest`) thì không lọc.
- **`SPIKE_FRACTION = 0,5`.** Nguồn gốc: một rep có biên độ `A` và diễn tiến trơn (dạng sin), lấy mẫu cách `h`, có mẫu
  cực trị cao hơn hai mẫu kề nhiều nhất `(A/2)(1 − cos(2πh/T))`, không quá `A/2` khi rep kéo dài ít nhất bốn khoảng khung
  (`T ≥ 4h`). Bộ đếm chỉ nhận rep ≥ `minRepMs` (ít nhất 400 ms ở mọi bài có bộ đếm), tức ≥ 4 khoảng khung từ 10 khung/s trở lên.
  Vậy một rep ở đúng biên độ tối thiểu không bao giờ bị luật này chạm; một mẫu lệch khỏi cả hai mẫu kề hơn nửa biên độ tối
  thiểu thì một mình nó đã mang nửa rep đi và về trong hai khoảng khung. Hằng số suy từ `minAmplitude` và điều kiện bốn
  khung, không từ clip sai.
- Hai mẫu chỉ là "kề" khi là hai khung **liền nhau** engine xử lý (không có khung mất người, khung bị bỏ qua hay khung
  không đưa vào bộ đếm ở giữa) và cùng một tín hiệu. Không đủ hai mẫu kề thì giá trị đi nguyên.
- Chỉ lọc giá trị đưa vào bộ đếm. Góc dùng cho luật form, `peakLimits`, ROM từng bên không đổi.

Hệ quả biết trước:

- Số đếm và mọi sự kiện của bộ đếm (`REP_DONE`, `PHASE`, `REP_PENDING`…) ra **chậm một khung** (33 ms ở 30 khung/s,
  100 ms ở 10 khung/s). Khi chuỗi khung đứt (mất người, cổng tư thế, view sai) hoặc khi `arm`/`disarm`, khung đang giữ
  được đưa vào ngay, không lọc; khi bỏ chu kỳ (`abandon`) hoặc đổi tín hiệu thì khung đang giữ bị bỏ như chu kỳ.
- Rep sâu và nhanh ở tốc độ khung thấp có thể có mẫu đáy vượt `D`: trung vị chỉ cắt phần vượt mẫu kề gần hơn (biên độ mất
  không quá `(A/2)(1 − cos(2πh/T))`). Cổng G1, G2, G3 đo việc này.

## Tiêu chí chấp nhận (viết trước khi đo)

Đo bằng `tools/fixtures/eval.ts --detector mp-full --gates` và `--g6`, trên commit cha và sau khi sửa:

- **G6 10 khung/s ≥ 45/48 lõi, 0 rep ảo.**
- Không lùi: G1 46/48, 0 rep ảo; G2 f_min 7,5; G3 94% tốc độ gốc / 95% ở 10 khung/s; G5 mọi ô cổng đạt, 0 rep ảo;
  G7 kiểm ở CI.
- Test của core vẫn đạt.

## Luật dừng

Nếu luật trên không đạt mục tiêu mà không lùi cổng nào: dừng, ghi kết quả đo vào đây, **giữ code cũ** (gỡ thay đổi
engine), trạng thái "Không chấp nhận". Không chỉnh theo từng clip, không đổi hằng số sau khi thấy số, không thêm luật thứ
hai.

## Kết quả

(điền sau khi đo)
