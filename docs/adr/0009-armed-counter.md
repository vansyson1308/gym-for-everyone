# ADR-0009: Bộ đếm có trạng thái "sẵn sàng" (`arm()` / `disarm()`)

- Trạng thái: **Chấp nhận** (R10, theo QC-R09 "Quyết định PM" mục 6).
- Liên quan: ADR-0004 (bộ đếm v2, cửa "hiệp đang mở"), QC-R09, M2-2 (đếm ngược 3-2-1), M2-3 (hiệp và nghỉ).

## Bối cảnh

- Bộ đếm v2 tự mở hiệp khi thấy hai chu kỳ giống nhau (ADR-0004 §4; R10 đổi thành tích luỹ bằng chứng). Nó không biết
  người tập đã được hô "bắt đầu" hay chưa, nên mọi cử động trước hiệu lệnh (đi tới chỗ tập, cúi chỉnh điện thoại, vào tư
  thế) đều có thể thành bằng chứng mở hiệp hoặc thành rep.
- Trong app thật (M2), huấn luyện viên ảo luôn có hiệu lệnh: đếm ngược 3-2-1 rồi "bắt đầu"; hết hiệp thì "nghỉ". Ngoài
  khoảng đó app không cần đếm.
- Eval và bản demo hiện đếm từ khung đầu tiên. Clip âm phải tiếp tục được chấm như khi người dùng đã được hô bắt đầu
  (trường hợp xấu nhất), nếu không cổng "0 rep ảo" sẽ dễ dãi giả.

## Quyết định

1. `ExerciseEngine` có `arm(t?)`, `disarm()` và `armed`; `EngineSnapshot.armed`. Tuỳ chọn `armed` của engine mặc định
   `true` (đếm ngay, như trước R10). Trình tập M2 tạo engine với `armed: false` và gọi `arm()` đúng lúc HLV hô "bắt đầu",
   `disarm()` lúc hô "nghỉ" hoặc khi hiệp kết thúc.
2. Khi chưa sẵn sàng, engine vẫn chạy mọi thứ khác: cổng tư thế, góc máy, nhiễu đo trong phiên (đếm ngược là lúc tốt để
   đo nhiễu ở tư thế bắt đầu), lỗi form. Chỉ không có `REP_DONE` và đồng hồ giữ (bài giữ) không chạy.
3. `arm(t)`:
   - chu kỳ nào rời tư thế nghỉ **trước** `t` không bao giờ được đếm, kể cả tính lùi (rule f) và rule a; nó cũng không
     được dùng làm bằng chứng mở hiệp;
   - hiệp đang mở (nếu có) đóng lại; hiệp mới phải mở lại bằng chứng cứ của các chu kỳ sau `t`;
   - số rep, nhiễu đo được và tín hiệu đang dùng giữ nguyên.
4. `disarm()`: dừng đếm ngay; chu kỳ đang dở và hiệp đang mở bị bỏ; rep đã đếm giữ nguyên. Bài giữ: đồng hồ dừng như khi
   mất tư thế (có thời gian ân hạn của bài).
5. Bài đếm kiểu cũ (không có `counter`): rep nào bắt đầu trước `t` không được đếm; số thứ tự rep đánh liên tục từ 1.
6. Eval (`tools/fixtures`), phát lại trên thiết bị và bản demo: engine sẵn sàng suốt clip (mặc định). Clip âm vì vậy được
   chấm ở trường hợp xấu nhất: người dùng đã được hô bắt đầu và sau đó không tập.

## Lý do

- Hiệu lệnh của HLV là thông tin chắc chắn nhất về việc người dùng định tập. Bỏ qua nó là bắt bộ đếm đoán điều app đã
  biết.
- Không đếm tính lùi qua mốc `arm`: chu kỳ trước hiệu lệnh thường là vào tư thế, chỉnh máy; đếm nó là rep ảo.
- Mặc định `true` để mọi công cụ hiện có (eval, phát lại, demo) giữ nguyên kết quả; chỉ trình tập M2 cần đổi.

## Hệ quả

- M2 phải gọi `arm()`/`disarm()` theo kịch bản HLV; test của M2 kiểm tra không có `REP_DONE` trước "bắt đầu".
- Rep đầu tiên bắt đầu ngay sau hiệu lệnh (phản xạ nhanh) vẫn được đếm: mốc so sánh là lúc chu kỳ rời tư thế nghỉ, không
  phải lúc nó kết thúc.
- Test: `packages/core/src/__tests__/counter.test.ts` ("armed state"), `counterEngine.test.ts` ("armed state in the
  engine"), `engine.test.ts` ("times the hold only once armed").
