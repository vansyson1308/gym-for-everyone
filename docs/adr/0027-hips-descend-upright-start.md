# ADR-0027: Rep ảo khi chấm squat — hông phải hạ thật, và thân phải thẳng ở đầu rep

- Trạng thái: **Không nhận** (R18): cả hai lần thử trượt C1, engine không đổi, F3 **chưa sửa**. Mọi mục trước "Kết quả" viết **sau chẩn đoán trên engine hiện tại (`main` @ `9238b67`) và
  trước khi đo bất kỳ ứng viên nào**, commit riêng. Số do builder chạy trên dữ liệu dev; PM đo lại.
- Liên quan: ADR-0004 §4 (chuỗi), ADR-0010 (bằng chứng mở hiệp), ADR-0011 và phần B (tư thế bắt đầu; `hipLeg`, `hipShoulder` bị
  loại), ADR-0021 (thân thẳng ở đỉnh, u = 0,55), ADR-0024 (F3 chưa tái hiện), `docs/qc/QC-R15.md` mục 7.

## Bối cảnh

Holdout v3 (PM đo) đếm 5 rep ảo trên một clip âm khi chấm squat. Builder không đọc holdout. Trên dev sạch, 26 304 lượt của
ADR-0024 cho 0 rep ảo; lề mỏng nhất là bằng chứng mở hiệp 1,60/2 và tư thế bắt đầu B (0,01–0,02 thân, làm tròn 0). Muốn sửa phải
có bộ thử tái hiện được lỗi trên dev.

## Bộ thử khó hơn (chỉ từ clip âm dev)

`tools/fixtures/hardNegatives.ts`, chạy bằng `bun tools/fixtures/r18Study.ts hard`. Nguồn: 24 clip âm dev, không clip nào khác.

1. **Đổi nhịp, cỡ, khung, soi gương**: mỗi clip gốc; nhịp ×0,7 / ×0,85 / ×1,25; cỡ ×0,7 / ×1,2; lệch khung ngang ±0,15; soi
   gương. 216 bản.
2. **Ghép đoạn cúi/ngồi**: luật hình học, không chọn tay. Một đoạn = mọi chu kỳ mà tín hiệu squat thấy khi tắt mọi kiểm tra tư thế
   bắt đầu, cộng mọi lần vai hạ ≥ 0,3 thân rồi lên lại (400–8000 ms). Mỗi đoạn lặp 5 lần; clip có ≥ 2 đoạn thêm bản "mọi đoạn ×2".
   Mối nối trượt 300 ms để không có khung nhảy. 30 bản.
3. Mỗi bản chạy sạch và cộng nhiễu σ 0,002 / 0,004 / 0,006 × 30 seed: 246 × 91 = **22 386 lượt**.
4. **Ba hồ sơ `dark` / `blur` / `lowres`**: cùng cách dựng trên landmark mà job `device-replay` xuất, cắt ở **đúng thời điểm tìm
   trên bản sạch**, sạch và σ 0,004 × 10 seed. Landmark này là artifact của Actions, máy builder không tải được (proxy chặn host lưu
   artifact) nên phần này chạy trong CI và đọc số từ log.

Bộ ghép đoạn khó hơn đời thật: không ai cúi buộc giày năm lần liền đúng một kiểu. Nó là bài thử lề, không phải ước lượng tỉ lệ lỗi.

### Engine hiện tại trên bộ thử

`r18Study.ts hard --seeds 30 --shard i/3`, cộng bằng `r18Study.ts sum`:

| Hồ sơ | Nhóm | σ | Lượt | Lượt mở hiệp ảo | Rep ảo | Bằng chứng lớn nhất khi chưa mở |
|---|---|---|---|---|---|---|
| sạch | ghép đoạn | 0 | 30 | 7 | 35 | 0.00 |
| sạch | ghép đoạn | 0.002 | 900 | 189 | 931 | 1.97 |
| sạch | ghép đoạn | 0.004 | 900 | 165 | 808 | 1.99 |
| sạch | ghép đoạn | 0.006 | 900 | 157 | 775 | 2.00 |
| sạch | đổi nhịp, cỡ, khung | 0 | 216 | 0 | 0 | 1.43 |
| sạch | đổi nhịp, cỡ, khung | 0.002 | 6480 | 0 | 0 | 1.63 |
| sạch | đổi nhịp, cỡ, khung | 0.004 | 6480 | 0 | 0 | 1.49 |
| sạch | đổi nhịp, cỡ, khung | 0.006 | 6480 | 0 | 0 | 1.83 |
| **mọi** | |  | 22386 | 518 | 2549 | 2.00 |

| Bản thử còn mở hiệp ảo | Lượt mở / lượt |
|---|---|
| w05-rest2 · đoạn 1 (3.2–5.3 s, signal) ×5 | 91/91 |
| w16-floor-up-bends · đoạn 3 (24.9–26.7 s, signal) ×5 | 91/91 |
| w19-enter-floor · 2 đoạn ×2 | 2/91 |
| w19-up-chair · đoạn 1 (3.6–4.2 s, signal) ×5 | 10/91 |
| w05-rest2 · đoạn 2 (13.4–16.4 s, signal) ×5 | 90/91 |
| w19-rest1 · đoạn 2 (6.3–8.4 s, shoulder) ×5 | 26/91 |
| w20-chair-bends · đoạn 1 (3.9–5.5 s, signal) ×5 | 91/91 |
| w20-chair-bends · 6 đoạn ×2 | 21/91 |
| w19-enter-floor · đoạn 2 (5.4–7.8 s, signal) ×5 | 8/91 |
| w19-up-walk · đoạn 2 (7.3–8.2 s, signal) ×5 | 87/91 |
| w20-chair-bends · đoạn 2 (7.8–10.8 s, signal) ×5 | 1/91 |

F3 **đã tái hiện** trên dev: 5 rep ảo mỗi lượt, cùng dạng với holdout v3.

## Chẩn đoán

Chỉ engine hiện tại, thêm vài đại lượng ghi ở từng chu kỳ (không ứng viên nào được đo). Hiệp squat dev: 374 chu kỳ sạch, 1123 chu
kỳ ở σ 0,004 và 0,006.

- `share` = quãng hông hạ ÷ quãng chân ngắn lại mà tín hiệu báo (đáy so với lúc rời nghỉ). Squat thật ≈ 1.
- `rise` = vai cao hơn hông bao nhiêu thân, ở đỉnh chu kỳ (đại lượng của ADR-0021).

| Nhóm | `share` | `rise` ở đỉnh | Đọc |
|---|---|---|---|
| Squat thật | nhỏ nhất 0,72; p1 0,81–0,83; p50 1,05 | nhỏ nhất 0,84; p50 0,99 | — |
| Gập gối, hông đứng yên (co chân, bước, lấy đồ dưới sàn) | −0,33 đến 0,43 | 0,92–1,02 | tín hiệu gối/hông–cổ chân đổi, **hông không hạ** |
| Ngồi hoặc cúi ở ghế | 1,4 đến 3 | 0,57–0,64 | hông hạ, nhưng **không bắt đầu từ đứng thẳng**; qua ngưỡng 0,55 với lề 0,02 |
| Cúi sâu chạm sàn (góc chính diện) | 0,66–0,72 | 0,83–1,0 | hông hạ một phần, vai hạ gấp bốn lần hông |

Một chu kỳ thật lẻ (`share` −0,4 ở σ 0,004, `rise` 0,67) nằm ngoài hiệp; hiệp đó vẫn đếm đúng vì các chu kỳ khác tự mở hiệp.

Vậy lỗi có hai nguyên nhân khác nhau: (1) engine tin góc gối mà không hỏi hông có hạ không; (2) "đứng thẳng" của ADR-0021 nhận cả
người đang gập 50° ở đỉnh.

## Hai cơ chế (hạn của vòng)

Cả hai chỉ hỏi ở **chu kỳ đang được giữ để mở hiệp**. Trong hiệp đã mở không đổi gì: cơ chế không thể làm mất một rep giữa hiệp, chỉ
có thể làm hiệp mở muộn hoặc không mở.

### Cơ chế 1 — hông phải hạ (khai trong nội dung squat)

Với mỗi chu kỳ: lấy các khung mà tín hiệu đã đi ≥ một nửa biên độ của chu kỳ.

- `share` = trung bình (hông thấp hơn mức nghỉ bao nhiêu) ÷ trung bình (chân ngắn lại bao nhiêu theo tín hiệu).
- Mức nghỉ của hông = trung bình các khung vùng nghỉ trong 250 ms cuối trước khi rời nghỉ (một khung lẻ quá nhạy với nhiễu).
- Chân ngắn lại: tín hiệu gối → `leg` × (sin(k₀/2) − sin(k/2)), đùi và cẳng chân dài gần bằng nhau; tín hiệu `hipHeight` → chính
  độ giảm của nó.
- Không đo được (NaN) thì cho qua, như ADR-0011 và 0021.

Ứng viên:

- **1a**: `share` ≥ κ.
- **1b**: 1a, và hông hạ ≥ λ × quãng vai hạ (hai số của ADR-0011 phần B, đo ở điểm thấp nhất). Chặn thêm cúi sâu chạm sàn. Có hai
  hằng số nên phải hơn 1a mới được chọn.

### Cơ chế 2 — thân thẳng ở đầu rep (cả họ `standingUpright`, thay u = 0,55)

- **2a**: trung bình `rise` trong 250 ms tốt nhất ở vùng nghỉ ≥ 0,70 (một khung nhiễu không đủ).
- **2b**: `rise` lớn nhất như ADR-0021, ngưỡng 0,70.

0,70 ≈ cos 45°: dưới mức đó thân gần nằm ngang hơn gần thẳng đứng. Ngưỡng theo định nghĩa, **nhưng viết sau khi đã thấy số ở bảng
trên**; luật chọn không thử số khác.

### Luật đặt ngưỡng κ và λ

0,7 × phân vị 1 của đại lượng trên chu kỳ squat thật dev (sạch, σ 0,004 và 0,006 × 3 seed), làm tròn **xuống** bước 0,05 (luật của
ADR-0011). Dự đoán: κ ≈ 0,55, λ ≈ 0,35. Không thử số khác.

## Đo lề

Trên bộ thử khó và 26 304 lượt cũ, mỗi ứng viên báo:

- **Lề bằng chứng** = 2 − bằng chứng lớn nhất của một chuỗi chưa mở hiệp; bằng 0 khi có lượt mở hiệp ảo.
- **Lề tư thế bắt đầu** = ngưỡng − `rise` lớn nhất trong các chu kỳ bị **riêng** tư thế bắt đầu chặn mà nếu cho qua thì lượt đó mở
  hiệp ảo. Đo bằng cách hạ dần ngưỡng (bước 0,01) tới khi có lượt mở hiệp; bằng 0 khi có lượt mở hiệp ở đúng ngưỡng.
- **Lề phía thật** = giá trị nhỏ nhất của hiệp thật (chu kỳ đang giữ của lượt đếm đúng) − ngưỡng.

## Luật chọn (viết trước khi đo)

### Ràng buộc, mỗi ứng viên

- **C1 kiểm chéo bỏ một người**: với mỗi người dev, κ và λ tính từ những người khác; mọi lượt squat dương của người đó (mọi điều kiện
  của `positives`) mà `main` đếm đúng phải vẫn đúng. **0 lượt mất.** Ngưỡng 0,70 là hằng số nên kiểm bằng cùng phép đếm.
- **C2** `r17Study.ts phantom`: 0 rep ảo / 26 304.
- **C3** `r17Study.ts positives`: lượt đúng ≥ `main` (18 417), đếm thừa ≤ `main` (79).
- **C4** `r17Study.ts f2-floor`: đúng ≥ 3296, 0 lượt mất cả hiệp.
- **C5** cổng G1–G7, `scan-count-ux` và mọi test không lùi so với `main`.

### Chọn

1. Mục tiêu: ít **lượt mở hiệp ảo** nhất trên bộ thử khó. Hoà (chênh ≤ 0,1% số lượt) → lề bằng chứng lớn hơn → ít hằng số hơn
   (1a trước 1b, 2b trước 2a vì không thêm code).
2. Cơ chế 1 và 2 chọn riêng, đo từng cơ chế một mình, rồi đo cặp. Cơ chế nào trong cặp không làm giảm lượt mở hiệp ảo so với bỏ nó đi
   thì bỏ.
3. **Chỉ nhận khi lề tăng**: cặp (hoặc cơ chế) được nhận phải giảm lượt mở hiệp ảo trên bộ thử khó và không làm lề nào trên 26 304
   lượt cũ nhỏ đi.
4. Để tiết kiệm, đo ứng viên trên seed 1–10, chỉ những lượt mà engine hiện tại mở hiệp hoặc có bằng chứng ≥ 1,5: ứng viên chỉ từ
   chối thêm chu kỳ. Ứng viên thắng đo lại **đủ 22 386 lượt** và trên `dark` / `blur` / `lowres`.

### Luật dừng

Ứng viên nào trượt C1–C5 thì loại, thử ứng viên kế của **cùng cơ chế**; hết ứng viên thì cơ chế đó không vào engine. Không cơ chế thứ
ba. Không id clip, người, tên bộ dữ liệu trong `packages/` hay `content/`. Code của ứng viên thua không ở lại trong
`packages/core`. Không sửa ngưỡng cổng, không bỏ test.

## Test

`packages/core/src/__tests__/startRise.test.ts` › "only the standing family declares a start pose so far" ghi "ngưỡng < 0,7". Nếu cơ
chế 2 được chọn, ngưỡng bằng đúng 0,70 nên dòng đó đổi thành "< p1 của hiệp thật (0,88)"; tính chất test giữ nguyên (ngưỡng nằm giữa
người gập và người đứng thẳng). Không test nào khác được lập luận là mã hoá lỗi; mọi test khác phải qua không sửa.

## Rủi ro đã biết trước khi đo

- Bộ thử dựng từ 24 clip âm của 4 người; chuyển động của holdout có thể khác. Chỉ PM đo được F3 thật.
- Hiệp thật quay từ trên xuống hoặc máy nghiêng: hông hạ ít hơn trên ảnh. Dev không có góc này; lề phía thật cho biết còn bao nhiêu.
- Người đứng khom sẵn trên 45° không mở được hiệp squat, lunge, dang tay.

## Kết quả lần 1: trượt C1, không ứng viên nào vào engine

Luật đặt ngưỡng (`r18Study.ts bounds`, 2620 chu kỳ squat dev): κ = **0,55** (p1 0,81), λ = **0,30** (p1 0,49; dự đoán 0,35 sai một bậc).
Bỏ `s002` thì κ 0,60 và λ 0,35; bỏ bất kỳ ai khác không đổi.

Mục tiêu, 216 lượt gần ngưỡng của seed 1–10 (`hard --seeds 10 --near …`; engine không tuỳ chọn cho đúng từng dòng số nền):

| Ứng viên | Lượt mở hiệp ảo | Bằng chứng lớn nhất khi chưa mở |
|---|---|---|
| `main` | 184 | 1,99 |
| 1a | 68 | 1,99 |
| **1b** | **37** | 1,99 |
| 2a | 141 | 1,98 |
| **2b** | **141** | 1,98 |
| 1a + 2a · 1a + 2b | 37 · 37 | 1,72 |
| 1b + 2a · **1b + 2b** | 6 · **6** | 1,72 |

Luật chọn cho 1b (ít nhất) và 2b (hoà với 2a, không thêm code). **C1 trượt**: kiểm chéo bỏ một người trên 8220 lượt squat, cặp làm mất
**7** lượt đúng, cả 7 ở `squat-mendeley-s001-good-side` (18 → 15), khi có nhiễu.

- 1a và 1b mất cả 7; 2b mất 4. 2a cũng trượt: `rise` giữ không bao giờ lớn hơn `rise` lớn nhất, nên 2a từ chối mọi chu kỳ 2b từ chối.
- Theo luật dừng: **cả hai cơ chế, như viết ở trên, không vào engine.**

Nguyên nhân (vết chu kỳ của 7 lượt): ở rep 3, nhiễu làm tín hiệu nảy ở **đáy**; luật neo lại (ADR-0004 §2) đóng chu kỳ ở điểm nảy và
mở chu kỳ mới **từ đáy**. Nửa sau đó có `share` −0,43 đến 0,04 và `rise` 0,67–0,72, vì nó không hề bắt đầu ở đầu rep. Từ chối nó phá
chuỗi, mất rep 1–3. Luật ở trên không nói gì về chu kỳ neo lại; đó là chỗ thiếu của luật, không phải của ngưỡng.

## Phụ lục: lần 2, chu kỳ neo lại (viết trước khi đo)

Viết sau khi biết kết quả lần 1 và trước khi đo lần 2. Đây là **lần thử thứ hai trên cùng dữ liệu dev**, nên bằng chứng yếu hơn một
luật viết một lần; PM nên đọc kết quả với điều đó trong đầu. Vẫn đúng hai cơ chế, cùng ngưỡng, không thử lại lưới nào.

**Bổ sung (một câu):** một chu kỳ neo lại không có đầu rep của riêng nó, nên nó **nhận câu trả lời của chu kỳ ngay trước nó** cho hai
câu hỏi mới (hông hạ; `rise` ≥ 0,70). Chu kỳ trước bị từ chối thì nó cũng bị từ chối. Với `rise` của chính nó, nó vẫn phải qua ngưỡng cũ
0,55, nên không chỗ nào dễ hơn `main`.

**Ứng viên:** chỉ cặp 1b + 2b với bổ sung này. Nếu cặp trượt một ràng buộc: thử 1b một mình, rồi 2b một mình, theo thứ tự đó, và nhận cái
đầu tiên qua.

**Ràng buộc:** C1–C5 như trên, không nới. Thêm **C6**: trên 216 lượt gần ngưỡng, số lượt mở hiệp ảo phải ít hơn `main` (184).

**Luật dừng:** không có lần 3. Trượt hết thì engine không đổi và F3 ghi là chưa sửa.

## Kết quả lần 2: trượt C1, dừng

Mã ứng viên ở commit `f9c2e59` (chạy lại được bằng `r18Study.ts` của commit đó), đã gỡ ở commit kế tiếp.

| Ứng viên (có bổ sung) | C6: lượt mở hiệp ảo / 216 (`main` 184) | C1: lượt squat đúng bị mất |
|---|---|---|
| 1b + 2b | **6** (bằng chứng lớn nhất khi chưa mở 1,72) | **7** / 8093 (kiểm chéo bỏ một người, 8220 lượt) ✗ |
| 1b | 37 | 7 / 7 lượt của lần 1 vẫn mất ✗ |
| 2b | 141 | 4 / 7 lượt của lần 1 vẫn mất ✗ |

Vẫn đúng 7 lượt của lần 1. Theo luật dừng: **không có lần 3, engine không đổi, F3 ghi là chưa sửa.** Ứng viên đã trượt C1 nên C2–C5 và bộ
đủ 30 seed không đo.

**Chẩn đoán trong phụ lục là sai.** Vết từng khung cho thấy chu kỳ gây lỗi **không** đến từ luật neo lại (ADR-0004 §2). Rep 3 khép **bình
thường** khi tín hiệu về được 65% biên độ (`RETURN_FRACTION`), lúc gối mới 119°, rồi người tập xuống tiếp ngay ở khung đó. Chu kỳ sau bắt
đầu đúng khung chu kỳ trước kết thúc (4067 ms), nên cũng không có đầu rep của riêng nó, nhưng không mang dấu "neo lại". Bổ sung vì thế
không chạm tới nó. Lỗi là của builder: viết phụ lục từ hình dạng của chu kỳ mà không kiểm nó khép bằng luật nào.

### Để PM quyết (chưa đo, không phải lần 3)

Nếu PM cho mở một vòng mới: định nghĩa "không có đầu rep riêng" = chu kỳ bắt đầu ở đúng khung chu kỳ trước kết thúc, dù khép bằng luật nào.
Phải viết trước, đo lại từ C1, và biết rằng đó là lần nhìn thứ ba vào cùng một người dev (`s001`). Phía được: 184 → 6 lượt mở hiệp ảo
trên bộ gần ngưỡng. Phía mất đã biết: 7/8093 lượt squat đúng, đều của một clip khi có nhiễu, mất 3 rep đầu.
