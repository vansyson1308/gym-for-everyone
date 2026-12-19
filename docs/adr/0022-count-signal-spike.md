# ADR-0022: Lọc gai một khung của tín hiệu đếm trước bộ đếm

- Trạng thái: **Không chấp nhận** (R15, gói C1). Mọi mục trước "Kết quả" viết **trước khi sửa engine và trước khi đo**
  (commit `380d3d5`). Code đo ở commit `1dc6017`, đã gỡ ở `936c255` theo luật dừng: G6 10 khung/s không đạt 45/48.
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

Đo tại máy, `eval.ts --detector mp-full --gates` và `--g6`, fixture dev đã commit. "Trước" = commit cha `b07ff4f`
(engine giống `380d3d5`); "Sau" = commit `1dc6017`.

| Cổng | Trước | Sau (`1dc6017`) | Chẩn đoán: sau + đưa khung giữ vào khi hết clip |
|---|---|---|---|
| G1 lõi (tốc độ gốc) | 46/48, ảo 0 | **45/48**, ảo 0 | 46/48, ảo 0 |
| G2 f_min | 7,5 (5: p10 43 ✗) | **15** (10: p10 42 ✗) | 5 (mọi mức ✓) |
| G3 tốc độ gốc / 10 khung/s | 94% / 95% | 94% / 95% | 94% / 95% |
| G5 ô cổng | đạt cả 6, ảo 0 | **trượt** (σ 0,004 · 10: p10 41 < 42), ảo 0 | đạt cả 6, ảo 0 |
| G6 15 khung/s | 46/48, ảo 0 | 45/48, ảo 0 | 46/48, ảo 0 |
| G6 10 khung/s | 44/48, ảo 0 | **43/48**, ảo 0 | **44/48**, ảo 0 |
| G6 7,5 khung/s | 43/48, ảo 0 | 40/48, ảo 0 | 44/48, ảo 0 |
| G7 | CI | không chạy (đã gỡ trước khi push) | — |

**Mục tiêu trượt:** G6 10 khung/s 43/48 (cần ≥ 45), và G1, G2, G5 lùi. Theo luật dừng: gỡ thay đổi engine, giữ code cũ.

### Chẩn đoán (sau khi đo, không đổi luật)

1. **Phần lùi do độ trễ một khung, không do luật lọc.** Bản chỉ trễ (`SPIKE_FRACTION` = ∞, không lọc gì) cho cùng kiểu lùi:
   G1 45/48, G2 f_min 10, G6 10 / 15 / 7,5 = 43 / 45 / 41. Nguyên nhân: công cụ đánh giá không báo hết clip, nên khung cuối
   của clip không bao giờ vào bộ đếm. Clip dev cắt sát rep cuối; ví dụ `squat-mendeley-s016-bad-side` (tốc độ gốc): đầu vào
   bộ đếm trùng từng khung với bản cũ, chỉ thiếu khung cuối 29,33 s, đúng khung kết thúc rep 12 → đếm 11. Trên máy, khung
   vẫn tới tiếp hoặc `disarm` đưa khung giữ vào, nên lỗi này chỉ có trong đánh giá.
2. **Có đưa khung giữ vào khi hết clip** (chỉ để chẩn đoán, trong thư mục tạm, không commit): bản chỉ trễ cho **bảng cổng
   và bảng G6 trùng từng ký tự** với bản cũ; bản có lọc cho cột cuối của bảng trên: không lùi cổng nào, G2 tốt lên
   (f_min 5), G6 7,5 lên 44, nhưng **G6 10 khung/s vẫn 44/48**.
3. **Vì sao luật không sửa được clip squat ở 10 khung/s.**
   - `squat-mendeley-s001-good-side` (19, nhãn 18): ở đáy rep 15 nhiễu kéo dài **hai khung**, không phải một: gối đọc
     75,0° → **179,8° → 142,7°** → 91,0° (hai khung liền nhau, 25,33 s và 25,40 s). Luật thay 179,8° bằng mẫu kề gần hơn là 142,7°, nên vẫn còn
     một bước về đỉnh 67,7° (> 65% biên độ khoảng 81°): rep vẫn bị tách. Mục 4.4 của R15-engine coi 143° là mẫu thật;
     đo lại từng khung thì không phải.
   - `squat-mendeley-s002-good-side` (12, nhãn 14): không đổi.

Câu hỏi cho PM (không làm trong round này): bản có lọc kèm việc đưa khung giữ vào khi hết input tốt hơn bản cũ ở G2 và G6
7,5 mà không lùi cổng nào trên dev, nhưng không đạt C1. Giữ nó hay không là quyết định riêng; nếu giữ, engine cần một lệnh
kết thúc input (vd. `finish()`) và công cụ đánh giá phải gọi lệnh đó.

## Quyết định

Không chấp nhận. Code cũ giữ nguyên (`936c255`). C1 vẫn 44/48. Không thử luật thứ hai, không đổi hằng số.
