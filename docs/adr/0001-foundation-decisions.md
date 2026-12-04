# ADR-0001: Các quyết định nền tảng

- Trạng thái: Chấp nhận (PM, 04/12/2026, theo quyết định của product owner)

## Quyết định

1. **Repo nền:** fork `react-native-nitro-pose-exercises` (MIT): 41 cấu hình bài, pose native (Apple Vision / ML Kit) không phải đóng gói model, VisionCamera v5, Skia. Thiếu toàn bộ phần app → tự hoàn thiện trong fork.
2. **Logic bài tập chuyển sang TS core** (M1). Native chỉ trả landmark. Lý do: một nguồn sự thật cho 2 nền tảng, test bằng fixture trên Node.
3. **Android trước.** iOS: CI build bản Simulator trên macOS runner làm cổng biên dịch; thử máy thật khi có Mac/iPhone hoặc dịch vụ cloud (EAS) — ADR riêng khi tới lúc.
4. **Giọng nói:** VieNeu sinh sẵn kho câu offline → voice pack; điện thoại chỉ phát và ghép slot; TTS hệ thống là dự phòng.
5. **HLV ảo:** hệ thoại dựa trên luật + đạo diễn + ký ức (kiểu dynamic dialog của Valve), không dùng LLM trong app v1.
6. **Avatar:** tự vẽ bằng Skia 2.5D, chuyển động trích từ video công khai có license; không dùng file Mixamo; không mặt người thật.
7. **Dữ liệu đánh giá:** video công khai có license → landmark JSON + nhãn; không commit video.
8. **Mô hình phân phối:** miễn phí, mã nguồn mở MIT, không tài khoản, không telemetry.

## Hệ quả

- M1 phải viết lại phần đếm rep/luật form đang nằm trong Swift/Kotlin.
- Độ chính xác trên iOS (19 khớp Apple Vision) có thể khác Android (33 điểm ML Kit) → bài phụ thuộc điểm không có trên iOS phải khai báo `requiresLandmarks` và giảm cấp xử lý.
- Voice pack cần workflow CI riêng và quy trình duyệt giọng bởi product owner.
