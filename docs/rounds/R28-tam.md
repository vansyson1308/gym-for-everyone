# R28 (Tâm) — Camera mất nguồn khung hình không phải là người tập sai tư thế

01/01/2027. Nền R27 `66b04d69ec600e05df31df0e62233fa2399cee97`: CI 52918366342 (12/12 job), Device 52918366259 đều xanh. #27 vẫn draft, xếp trên #26 R24, không merge.

## 1. Tái hiện độc lập hai lỗi transport

- Nguồn web `CameraSource` chỉ đưa vào queue khi có callback. Ảnh đã đến nhưng không có khớp được gửi `frame:null`; khi camera ngừng cấp callback, queue rỗng và `GuidedRun.tick` không đẩy gì vào engine. Trên mã R27, test dùng nguồn camera giả định với khớp plank công khai đã có trong bộ preview: giữ ổn rồi ngừng cấp sample 4 giây vẫn còn frame cuối; precheck ngừng sample 3 giây vẫn còn frame cuối. Hai test đỏ, control nguồn chậm 200 ms/khung xanh (1/3).
- Trên bản watchdog thử đầu tiên, nếu chỉ đẩy null như mất khớp thông thường, hai đoạn mất transport 600 và 800 ms vẫn được cộng thời gian khi thấy người lại (1.650 và 1.848 ms thêm trong khi chỉ quan sát thêm khoảng 1.000 ms). Hai test mới đỏ. Không dùng ngưỡng dung sai landmark để bù dữ liệu transport không hề đến.
- Trình duyệt có fallback requestAnimationFrame khi thiếu requestVideoFrameCallback. Chạy Chrome headless với camera giả, đóng băng currentTime của video: trước bản sửa fallback, trong 5 giây không xuất hiện cảnh báo mất hình vì code vẫn timestamp cùng thời gian video như frame mới. Test browser đỏ.

## 2. Bản sửa

- Web live-only `CameraTimeline`: khi khoảng từ sample thật cuối đạt 500 ms, tạo tick **không có dữ liệu** trên đồng hồ đã qua, theo từng 200 ms; tách khỏi ảnh đã giao nhưng detector không thấy người. Không tạo landmark, không thêm vào FPS hay lịch sử tín hiệu; không phát hiện giả. Bỏ timestamp cũ đến muộn, dùng đồng hồ set sau khi trừ pause; không vá thời gian người chủ động pause. Không đưa mẫu trước mốc go vào set. Không động tới replay hay native camera adapter.
- Engine có đối số tùy chọn xác nhận mất transport: ngắt hold/cycle đang dở, bỏ chuỗi rep chưa xác nhận theo cơ chế sẵn có; không cộng khoảng khuất này như landmark chập chờn. Cả sàn visibility và các ngưỡng/form rule hiện tại giữ nguyên. Không đoán tư thế trong khoảng không quan sát. Session ghi thời gian mù, không biến tick giả thành FPS; camera phục hồi thì đánh giá lại bằng khung thật mới.
- RAF fallback không xử lý lại cùng currentTime của video. Kiểm tra timestamp, không so ảnh hay tư thế bất động. Không coi người đứng yên là camera đứng.
- Web hiển thị cảnh báo vi/en “Camera chưa gửi hình ảnh mới” / “No new camera frames”, khuyên tạm nghỉ, kiểm tra camera. Xoá avatar và ẩn ảnh video cũ trong thời gian mất (video vẫn gắn trên DOM); không hiện muscle/coach cũ như đang có đo. Giữ cảnh báo an toàn đã thấy nếu còn hiệu lực, cùng thông báo transport. Không tự bấm pause hay tự gửi lời chẩn đoán. Khung đã giao nhưng không phát hiện người vẫn là trường hợp khác; không hiện cảnh báo transport cho nó.

## 3. Bằng chứng local

- 9/9 test mới: mất frame 4 s, FPS không bị làm giả, giữ không tăng và sau phục hồi không cộng cả đoạn mù, summary ghi >3,5 s mù; hai đoạn loss 600/800 ms chỉ tăng <1.100 ms sau khoảng 1.000 ms quan sát mới; precheck phải đủ thời gian mới, countdown không tính giây trước go; nguồn chậm 200 ms/khung, null do detector, pause/rest, rep đã xác nhận không tăng khi mù hoặc khi chỉ thấy lại tư thế đứng, đếm lại khi có chuỗi chuyển động thật, ghi thời gian mù giữa các rep. Phát lại khớp preview sẵn có; không phải dữ liệu điện thoại/camera thật, không dùng holdout.
- Lượt sweep 55 suite core/session/web: 907/907 trên mã R28 trước test countdown cuối. Lượt cuối 25 suite session/web: 447/447, gồm 9 test mới. 4 dự án TS, validate content và lint (0 lỗi, 4 cảnh báo no-void cũ của Guided); Vite production 166 module, SW `153269fc8dfc`.
- Chrome for Testing 159.0.8154.112 Linux headless: tải đúng ZIP đã kiểm SHA ở R27. Production 320×568, giả ngừng callback thật và timestamp đứng trong fallback, cảnh báo xuất hiện trong viewport, số lần detector không tăng qua 1 s ngừng, khôi phục callback/clock thì detector tăng và cảnh báo biến mất. Hai test browser đạt. Lượt 5/5 gồm 2 transport, sample một chạm 5/5, guided 2 hiệp, quyền camera từ chối. Đã chạy bằng fake device Chromium (không có người), không phải test máy thật. Lượt production cuối ghi dưới đây.

## 4. Giới hạn và vòng sau

F9 nhiều đoạn landmark mất liên tiếp trong khi camera *vẫn giao frame* không đóng: R28 chỉ sửa mất transport được xác nhận. Không có bằng chứng khi stream tiếp tục tăng timestamp nhưng tự gửi lại cùng ảnh, mất hardware/driver trên máy thật, WebKit/Firefox vật lý, hay hành vi camera native. Vẫn chờ P1–P3, SQ-9 và kiểm thử cuối M6-6. Không tuyên bố buổi mẫu là hướng dẫn kỹ thuật được HLV thẩm định. Không merge, publish, Test Lab hay gửi frame ra ngoài.

### Kiểm lại production cuối và màn hình mẫu 320 × 568

- Lượt cuối SW `153269fc8dfc`: 3/3 (callback ngừng, RAF clock ngừng và sample một chạm hoàn tất 5/5); không có lỗi do quyền camera. File test browser chỉ đổi tên biến local để hết cảnh báo lint, không đổi hành vi. Không commit cấu hình browser riêng, ảnh hay script thử.
- Mở Home → xem mẫu thực tế trên Chrome; chụp 3 thời điểm khoảng 0,7 / 1,35 / 2 giây sau khi vào set. Nhãn “Phát lại” và bộ đếm 0/5 rõ, muscle legend có “Nhìn cơ”, gradient Thấp–Rất cao. Nhưng ở pha hạ xuống, chân xa mờ chồng lên chân gần, bàn chân thành hình nêm xiên, góc nghiêng camera và hình chiếu không cho người mới biết đặt hai bàn chân rộng/xoay thế nào; dải màu không gọi tên nhóm cơ đang tô. Đây là quan sát UI, không phải kết luận sinh cơ học. Phản hồi 22/12 về bàn chân/avatar và cơ bắp vẫn có cơ sở để ưu tiên làm lại phần hướng dẫn: tách (a) sai hình chiếu hoặc asset khỏi dữ liệu khớp, (b) cue đặt chân nhìn được từ chính diện / bên, (c) tên nhóm cơ cạnh hình. Không sửa xoay khớp, không tạo tư thế “chuẩn” từ suy đoán, không thay bộ đếm trong vòng này.

CI/Device trên SHA R28 mới: chờ chạy sau khi push, kết quả sẽ được ghi vào PR.
