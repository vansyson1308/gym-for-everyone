# R26 (Tâm) — Đọc đúng gối còn thấy khi một bên bị che

31/12/2026. Tiếp nối R25, PR #27, head trước sửa `0d14272b16065e13407c65accd78b6fb0782d474`, vẫn trên PR #26 draft. CI và Device của R25 đã thành công trên đúng SHA (52806625596, 52806625671); không phải máy thật. Không dùng holdout, không tải video, không đổi ngưỡng hình học, thời gian cảnh báo, ngưỡng nhìn thấy, thời gian giữ hay logic rep.

## 1. Một nguyên nhân cụ thể trong F9

Trong `RuleEvaluator.readResting`, luật có `restsAt` (plank khi gối đã xuống) cần bốn điểm vai, hông, cổ chân **và gối**. Trước R26, `sideFor` chỉ được đưa ba điểm vai/hông/cổ chân. Nó có thể chọn bên có ba điểm rõ hơn nhưng mất gối, trong khi bên còn lại thấy đủ cả bốn. Sau đó `sidePoints` trả null, bỏ lời nhắc dù có dữ liệu cần thiết. Sửa đúng danh sách tham chiếu chọn bên, không suy diễn tọa độ gối bị che. Giữ nguyên hysteresis, quy tắc `restsAt`, 8°, 25°, 2 giây và mọi ngưỡng khác.

## 2. Kiểm thử hồi quy

- Unit `formRules.test.ts`: ở cùng hình học, che gối bên ưu tiên trong lúc gối còn lại nhìn thấy; cả thân thẳng trên gối và hông sụp, hai chiều ảnh. So với lúc đủ điểm, quyết định phải giữ nguyên. Hai gối mất vẫn trả không đo được. 
- `plankKnees.test.ts`: 12 kịch bản **synthetic** từ khớp study cho phép ở `fixtures/_prone`. Lặp 8 giây HOLD rồi 12 giây posture. Khi có một bên đầy đủ (min visibility >= 0.3), mô phỏng bên ưu tiên được thấy vai/hông/cổ chân 0.95 nhưng gối mất, bên còn lại có khớp đủ 0.8; dùng hình học bên đủ điểm với độ lệch ngang hai bên gốc, phản chiếu toàn bộ chuỗi. Không coi biến thể này là 12 người hay phép thử detector thật.
- 6 biến thể hông sụp (cobra-c, 923591-cobra, prop × hai chiều): 2/6 có cảnh báo ở bản cũ, 6/6 ở bản sửa, trong 5 giây tính từ khi chuyển tư thế. 6 biến thể chống gối thân thẳng (154390-knees-a, 154450-knees-b, 154524-knees × hai chiều): 0/6 cảnh báo danger ở cả hai bản. 54/59 test đạt trước sửa, 59/59 sau sửa, lỗi unit và 4 kịch bản dương chuyển đỏ→xanh.
- Đây chỉ là sửa một nguyên nhân bỏ sót, **không** phải đóng F9.

## 3. Đo riêng trường hợp không thấy người (không đổi luật)

Probe tạm thời dùng cùng ba clip study hông sụp và HOLD, lặp 2 giây, che toàn bộ khung liên tục 0/400/700/800 ms (visibility=0), hai chiều ảnh × ba độ lệch blackout 0/400/800 ms, mỗi ô 6 lượt. Chạy bằng engine trên bản sửa. Không dùng kết quả để điều chỉnh ngưỡng.

| Study clip | 0 ms | 400 ms | 700 ms | 800 ms |
|---|---:|---:|---:|---:|
| cobra-c | 6 | 4 | 0 | 0 |
| 923591-cobra | 6 | 4 | 0 | 0 |
| prop | 6 | 6 | 2 | 0 |

Số lượt có `FORM_FAULT` danger với `announce: true`, không phải độ nhạy lâm sàng. Mất toàn bộ khung khác hẳn mất một gối nhưng có bên thay thế. Nới grace hoặc ghi nhận thời gian mất hình là vi phạm nguyên tắc không suy diễn; phải nghiên cứu thêm cách nhắc người tập dừng/đặt lại camera khi không đủ quan sát, kiểm soát cả người đã nghỉ, rồi mới cân nhắc thay đổi. Giữ toàn bộ F7/F9 và P1–P3, SQ-9 ở trạng thái mở.

## 4. Cổng thử nghiệm

- Cài Yarn 4.11.0 immutable, Node 24.24.0 trên Linux Debian 13.
- Chạy lại baseline trên bản sao độc lập của core với cùng test cuối: 5 lỗi đúng như trên. Bản sửa: 59/59; 6 suite liên quan (core/form, plank, holdStop, engine, session/advice, web/plank) **149/149**; cả ba project core/session/web-demo **54 suite, 899/899** (chạy đồng thời khi hoàn tất tinh chỉnh test, sáu suite liên quan chạy lại trên test cuối).
- 4 project typecheck, lint 3 file TS sửa, content validation đều 0 lỗi. Build web production 165 module, model SHA kiểm đúng, service worker 2e6b10004632. Không chạy GUI/camera vật lý hoặc Test Lab trong lượt này; CI/Device phải chạy lại trên SHA mới.
- PR #27 vẫn draft, stacked trên #26, chưa merge. Cần xem lại cảnh báo toàn khung mất liên tục và UI báo camera đang mất, không lấy lệch góc hay suy đoán tư thế chưa đo để "fix" các ô 0/6.
