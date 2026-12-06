# QC-R06 — M1 phần 4 (độ chính xác trên bộ nhận dạng của app, chỉ dev)

- Người chấm: PM/QC · Ngày: 06/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `074f3f5`, code cuối `ad576aa`.
- CI: CI 47578022798, Device 47578022808, Test Lab 47578022869. Cả ba xanh; Test Lab `BLOCKED`.

## Cách kiểm tra

- Tải artifact `device-replay-cda4d8d…` (run 47573925442). Bảng M1-6/M1-7 của hai bộ nhận dạng **khớp từng số** với round log.
- Tự chạy `yarn eval:fixtures --split dev` trên `074f3f5`: MediaPipe 65/71 = 92%, sai số 7/807 = 0,9%, 0 rep ảo. **Khớp.**
- **Luật dữ liệu holdout:** manifest và `plan.json` của phát lại không có người Mendeley nào ngoài 8 người dev, không có URL w00/w12/w13. **Tuân thủ.**
- **Ba nhãn bị giảm** (squat s004-good-side 11→10, squat s002-good-front 14→13, push-up s016-good-side 17→16) đều trùng đúng chỗ engine đếm thiếu ở R04. QC kiểm riêng vì đây là dấu hiệu nhãn bị kéo theo máy.
  - Squat s004-good-side: theo landmark, góc gối ở khung cuối (31,47 s) vẫn chỉ 87°, tức rep thứ 11 **chưa đứng lên** khi clip hết.
  - Câu "rep cuối về gần thẳng ở 31,6 s" trong log R04 là sai; nhãn 10 mới đúng.
  - Hai nhãn còn lại có lý do mép clip ghi rõ trong `window.reason`, đúng quy tắc QC-R04.
  - **Chấp nhận.**

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M1-6 dev, MediaPipe | Đạt trên dev | 92%, 0,9%, 0 rep ảo |
| M1-6 / M1-9 dev, ML Kit | **FAIL** | 77% (75–79%), sai số 2,9%; một lần chạy có 2 rep ảo |
| M1-7 dev | **FAIL** | MediaPipe P 89% / R 12%; ML Kit P 52% / R 18% |
| MT-2, MT-3, MT-6 | PASS | Bấm "Chia sẻ nhật ký" mở ChooserActivity |
| MT-4 | PASS (chỉ báo cáo) | |
| MT-5, MT-7 | **BLOCKED** | Chờ anh Sơn tạo Firebase project |

**Đánh giá cách làm: tốt và trung thực.**

- Builder đo nhiễu thật (không vòng tròn) và chọn tham số theo lý do vật lý.
- Có test chặn dữ liệu dành riêng cho holdout.
- Dừng lại hỏi PM thay vì đoán ngưỡng cho ML Kit.

## Phân tích của QC

1. **Gốc của mọi sai lệch còn lại: app và thước đo dùng hai bộ nhận dạng khác nhau.**
   - Cùng engine: MediaPipe đạt, ML Kit không đạt.
   - Precision lỗi tụt từ 89% xuống 52%, vì điểm hông của ML Kit lệch có hệ thống.
   - Chỉnh ngưỡng riêng cho ML Kit là chữa triệu chứng. Gốc là hai nguồn sự thật.
2. **Sự kiện từ tài liệu chính thức:**
   - ML Kit Pose Detection vẫn là **beta**; bản cuối `18.0.0-beta5` ra 07/08/2024 và không được cập nhật trong các bản phát hành 2026.
   - ML Kit tự chọn cấu hình phần cứng lúc chạy: các lần gọi đầu có thể chạy CPU, sau đó mới chuyển cấu hình tối ưu. Đây là một nguồn khả dĩ của việc phát lại không tất định.
   - MediaPipe Pose Landmarker (`com.google.mediapipe:tasks-vision`) có chế độ VIDEO xử lý mọi khung theo thứ tự, không bỏ khung. Nó có cho Android, iOS, Web và Python.
   - Fixture của mình được trích bằng **chính MediaPipe Pose Landmarker** (model full, chế độ VIDEO).
3. **Hệ quả nếu đổi sang MediaPipe trên máy:**
   - Android, iOS và eval Node dùng cùng một họ model: một nguồn sự thật, đúng tinh thần luật vàng 7.
   - iOS khỏi phải ánh xạ Apple Vision (19 khớp) sang 33 điểm.

   Rủi ro chưa biết là **hiệu năng trên chip yếu** (lite vs full, CPU vs GPU delegate). Chỉ máy thật mới trả lời được, vì vậy **Test Lab nay là điều kiện để chốt quyết định**, không chỉ để thử lỗi đơ.
4. **M1-7 đang đo cả những lỗi app không hề nói ra.**
   - Squat: `torsoLean` và `headDown` không tách được tốt/xấu bằng 2D, nên đã câm. Vậy mà nhãn của chúng vẫn nằm trong mẫu số recall.
   - Push-up: 4/6 nhãn lỗi là lệch hông **nhẹ**, gần như clip tốt của cùng người.

   Recall phải đo trên đúng các lỗi app cam kết phát hiện, ở mức độ người huấn luyện sẽ nhắc. Lỗi nhẹ báo cáo riêng, không giấu.
5. **Sự thật sản phẩm phải nói thẳng:** với dữ liệu hiện có, **squat v1 không có lỗi tư thế nào đo tin cậy được bằng một camera 2D**. Phản hồi squat ở v1 là độ sâu và nhịp. Lỗi tư thế squat để v1.1 khi có dữ liệu lỗi rõ. Không được hứa với người dùng điều app chưa làm chắc.
6. **Hiệu năng emulator ở màn 1080×2400** (1,9 khung/s, suy luận p95 923 ms) trái hẳn với phát lại trên cùng emulator (suy luận p95 12–15 ms). Gần như chắc chắn emulator đang dựng cảnh 3D của camera ảo bằng CPU nên tự nghẽn. Đây không phải số đáng tin để hoảng hay để yên tâm. Smoke nên dùng camera giả lập nhẹ hơn cho phần đo, giữ 1080×2400 cho ảnh chụp.

## Quyết định PM

1. **Trả lời câu hỏi của builder:** **ĐỒNG Ý** cho phát lại xuất chuỗi toạ độ khớp của bộ nhận dạng trên máy.
   - Cùng dạng fixture, bỏ điểm mặt chi tiết, không ảnh.
   - **Commit** vào repo dạng `<id>.<detector>.landmarks.json` (nén nếu > 5 MB), để eval Node chạy theo từng bộ nhận dạng và QC tự chạy lại được.
   - Dữ liệu này lấy từ video có license, không phải camera người dùng, nên không vi phạm luật 5.
2. **ADR-0006 — chọn bộ nhận dạng của app**, đo bằng chứng trước, theo tiêu chí viết trước khi đo (prompt R07). Ứng viên:
   - ML Kit (hiện tại);
   - MediaPipe Pose Landmarker trên máy, model lite và full.
3. **M1-7 sửa phạm vi** (MILESTONES): chỉ lỗi "đo được" + có giọng + nhãn mức "rõ". Mức độ gắn bằng mắt theo tiêu chí viết trước, commit riêng trước khi chạy engine. QC sẽ kiểm ngẫu nhiên.
4. **Đóng M1 theo nhóm lõi** squat + push-up + plank, các bài khác có thể vào app với nhãn "Thử nghiệm". Tối đa hai lần đo holdout (v3, v4). Đã ghi vào MILESTONES trước khi đo.
5. **Test Lab:** nhắc lại anh Sơn. Đây là điều kiện chặn ADR-0006, MT-7 và M0-8.
