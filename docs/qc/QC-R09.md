# QC-R09 — lõi đã chịu được khung/s thấp; còn một lỗ: mở hiệp dưới nhiễu

- Người chấm: PM/QC · Ngày: 07/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `5f10b10` (code cuối `dce2e17`).
- Cổng thiết bị (luật 13): CI 47733235452 và Device 47733235497 trên `dce2e17` đều xanh (21 job Device, 4 job `dev-gates`). Không có lượt Test Lab nào chạy máy thật. Round đóng được về mặt cổng.

## QC tự kiểm

1. **Chạy lại cổng trên máy QC:** `yarn tsx tools/fixtures/eval.ts --gates --detector mp-full` tại `5f10b10`. Kết quả trùng round log từng dòng: G1 46/48, G2 đạt tới 5 khung/s, G3 100%, G5 trượt ở cả ba ô σ = 0,004 vì `neg-mmfit-w16-rest1`.
2. **Thứ tự commit:** ADR (`bf4a395`) trước công cụ đo (`0389cfc`) trước mọi số đo. Đúng yêu cầu.
3. **Hai điểm "không còn mù" builder tự khai, QC xác nhận:**
   - bộ ước lượng nhiễu đổi sau khi thấy G5 lần 1 (k 40 → 1);
   - 98 fixture `mp-full` làm mới sau khi đã thấy số trên fixture cũ. Sửa bản cắt là đúng quy tắc và có trước.

   Hệ quả: mọi số dev của R09 là số đã "nhìn thấy đề". Chỉ holdout v3 mới là phép đo sạch.
4. **Thử nhanh của QC** (không commit): siết độ giống của cặp chu kỳ mở hiệp từ [½; 2] xuống [⅔; 1,5]. G5 vẫn trượt đúng như cũ, G2 ở 5 khung/s tệ đi. Vậy độ giống không phải là cần gạt; phải thiết kế lại cách mở hiệp.
5. **Nhãn `squat-mendeley-s003-bad-side` (22):** tín hiệu gối có đúng 21 đáy đều nhau (cách 1,39 s, không có khoảng trống gấp đôi) trong cửa sổ 0,667–30,0 s. QC đã xem tờ contact sheet của CI (24 khung, cách 1,2 s): không đủ dày để đếm bằng mắt. **Nhãn chưa đổi.** Cần tờ slit-scan để QC đếm mù ở round sau.
6. **Nhãn `pushup-mendeley-s016-good-side` (16): giữ nguyên.** Tín hiệu có 16 đáy. Engine bỏ rep đầu vì đỉnh đầu chỉ ở 0,369 (đỉnh thường 0,48): clip bắt đầu giữa động tác, và luật mới "chu kỳ đầu phải rời từ mức nghỉ" loại nó. Đây là sai thật của engine trên clip này, tính vào 46/48. Trong app người tập bắt đầu từ tư thế nghỉ sau hiệu lệnh, nên rủi ro thực tế thấp.

## Đánh giá

**Làm tốt:**
- Ba sửa gốc của bộ đếm (quyết định muộn không cắt rep đầu, neo lại cần nửa biên độ, chu kỳ đầu rời từ mức nghỉ) đưa lõi từ 42 lên 46/48 và giữ 45–46 tới 7,5 khung/s. Không vá theo clip, không đổi nhãn.
- Khớp theo nguồn: plank đo được trên hồ sơ Apple Vision (lệch 0,3–0,5 s, trước là 82 s). Calf-raise bị chặn có lý do.
- Báo cáo trung thực: tự khai sàn nhiễu không có tác dụng, G5 không mù, fixture làm mới sau khi thấy số.

**Chưa đạt hoặc còn hở:**

1. **G5 trượt: rep ảo dưới nhiễu.** Người nằm sấp đung đưa 34–43% ROM. Thêm nhiễu σ = 0,004 thì vài lần đung đưa vượt ngưỡng, hai chu kỳ "giống nhau" mở hiệp, rồi một lần hạ người thật bị đếm. Luật "hai chu kỳ giống nhau" không phân biệt được tập thật với cựa quậy khi có nhiễu.
2. **Sàn nhiễu trong phiên đang vô dụng, và lỗi ở luật của PM.** PM yêu cầu chọn k trên dữ liệu sạch. Trên dữ liệu sạch, nâng ngưỡng chỉ có thể làm mất rep nông, nên luật luôn chọn k nhỏ nhất. Nhiễu đo được phải dùng làm **bằng chứng khi mở hiệp**, không phải để nâng ngưỡng biên độ.
3. **f_min = 5 khung/s là lạc quan, vì hai lẽ.**
   - Mô phỏng lấy mẫu thưa **landmark** mà bộ nhận dạng đã tính trên đủ mọi khung. Bộ nhận dạng thật bám theo khung trước; ở 5–10 khung/s chuyển động giữa hai khung lớn hơn, landmark sẽ xấu hơn. Chưa ai đo điều này.
   - Ngưỡng G2 (p10 ≥ 43) đặt khi mốc gốc là 42. Nay mốc gốc là 46, tụt 3 clip vẫn "đạt".
4. **Chuỗi dự phòng không có mắt xích đếm nào ngoài `mp-full`.** `mp-lite` trượt G3 và G5. Nhưng với f_min thấp, `mp-full` CPU (7,9 khung/s trên A38) có thể tự đủ điều kiện. Khi đó chuỗi chỉ cần một model: GPU → CPU → hẹn giờ.
5. **`SIGNAL_TOO_NOISY` có báo nhầm.** Trên `mp-lite`, squat s002-good 14→0 vì chuyển động thật lúc vào tư thế bị coi là nhiễu. Chưa thấy trên `mp-full`, nhưng chưa có số tỉ lệ báo nhầm.
6. **Độ trễ cảm biến → sự kiện p95 = 195 ms trên emulator**, trong khi suy luận p95 chỉ 36 ms và JS 17 ms. Phần còn lại (~140 ms) chưa được giải thích. Máy thật suy luận 60–90 ms sẽ vượt ngưỡng 250 ms nếu phần này là thật.
7. **Mọi rep ảo đến từ một clip âm.** Dev có quá ít clip âm khó để thiết kế luật mở hiệp cho chắc.

## Quyết định PM

1. **Chưa giao holdout v3.** G5 chưa đạt.
2. **Mở hiệp bằng tích luỹ bằng chứng** (thay luật "hai chu kỳ giống nhau").
   - Mỗi chu kỳ đóng góp bằng chứng theo: biên độ so với ROM mục tiêu, biên độ so với nhiễu đo trong phiên (đây là việc của sàn nhiễu), thời lượng hợp lý, độ đều nhịp với chu kỳ trước.
   - Hiệp mở khi tổng bằng chứng vượt ngưỡng. Rep sâu, rõ thì mở sau 2 chu kỳ; rep nông hoặc tín hiệu nhiễu thì cần thêm chu kỳ.
   - Các chu kỳ đang giữ vẫn được tính lùi khi hiệp mở (rule f), nên người tập không mất rep.
   - Sau khi hiệp mở, rep nông vẫn được đếm như hiện nay.
3. **Giao thức chống chỉnh theo đề** cho thiết kế trên:
   - Thiết kế và chọn tham số trên dev ở tốc độ gốc và ở **nhiễu thiết kế σ ∈ {0,003; 0,005}**, bằng leave-one-subject-out.
   - Commit luật, tham số và bảng LOSO **trước** khi chạy G5 (σ 0,002 và 0,004) và G6.
   - G5 của dev từ nay chỉ là kiểm tra hồi quy. Phép đo quyết định là holdout v3 có nhiễu.
4. **Thêm clip âm khó vào dev** (ít nhất 12 đoạn, chỉ từ nguồn dev đã đăng ký): nằm sấp nghỉ, ngồi xuống đứng lên, vào và ra tư thế, giãn cơ, chỉnh điện thoại. Gắn nhãn bằng mắt trước khi chạy engine.
5. **G2 siết lại** (viết trước khi đo R10): lõi p10 ≥ max(43; G1 − 2). Với G1 = 46 thì ngưỡng là 44, và f_min của R09 thành 7,5 chứ không phải 5.
6. **Cổng mới G6 — phát lại bỏ khung thật.** `device-replay` có chế độ chỉ đưa cho bộ nhận dạng các khung mà đường ống thật sẽ đưa (15; 10; 7,5 khung/s). Chạy nhóm lõi và clip âm trên emulator.
   - Đạt ở 10 khung/s: lõi ≥ G1 − 2, 0 rep ảo, giữ ≤ 1,5 s.
   - Báo chênh lệch với mô phỏng landmark cùng mức. f_min chính thức = mức thấp nhất đạt ở **cả hai** cách đo.
7. **Chuỗi dự phòng rút gọn:** `mp-full` GPU → `mp-full` CPU → chế độ hẹn giờ. `mp-lite` và `mlkit` ra khỏi chuỗi, code để sau cờ build.
8. **Bộ đếm có trạng thái "sẵn sàng"** (ADR-0009): engine chỉ đếm trong khoảng HLV đã ra hiệu lệnh bắt đầu tới khi hết hiệp. Rep ảo lúc nghỉ giữa hiệp bị loại về cấu trúc. Eval vẫn chấm clip âm ở trạng thái sẵn sàng suốt clip (trường hợp xấu nhất).
9. **Nhãn s003-bad:** builder thêm tờ slit-scan (cột điểm ảnh qua hông, ≥ 60 px/giây) vào workflow Label sheets cho clip này và s016-good. QC đếm mù ở QC-R10. Builder không đổi nhãn.
10. **Chia round:**
    - **R10:** mục 2–9, cộng đường ống camera Android (chứng minh rồi sửa trần 10,9 khung/s, OpenCL, tách độ trễ 195 ms).
    - **R11:** MediaPipe iOS và phát lại iOS (MT-9), bộ điều khiển runtime (MT-10).

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M0-1 … M0-8, M1-1 … M1-5, M1-8 | PASS (giữ) |
| M1-6 (dev) | G1, G2 đạt; G5 trượt (rep ảo dưới nhiễu). Holdout chưa đo |
| M1-7 (dev) | Đạt trên `mp-full`: 17/17 và 160/160 ở 10 khung/s |
| M1-9 🤖 | Chưa đạt: G5 ✗, G6 chưa có |
| MT-1 … MT-4, MT-6, MT-8 | PASS (giữ) |
| MT-5 | PASS: không còn lịch, chỉ chạy tay |
| MT-7 🤖, MT-11 | Chờ lần chạy cuối |
| MT-9 | Chưa làm (R11) |
| MT-10 | Một phần: core xong; runtime ở R11 |
