# QC-R05 — Milestone MT (phòng thử thiết bị)

- Người chấm: PM/QC · Ngày: 06/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `7be2aec` (code app `be38085`).
- CI: Device 47554715014, CI 47554714774, Test Lab 47554714783. Cả ba xanh; Test Lab báo `BLOCKED`.

## Cách kiểm tra

- QC tự tải artifact `device-smoke-*` và `device-replay-*` của commit cuối, đọc `device-report.md`, logcat, xem ảnh màn hình.
- Kiểm bằng chứng "trước khi sửa" ở run 47539859380: logcat có đúng **60** dòng `detectPoseAndroid: Timed out waiting for Task`. **Khớp log.**
- Kiểm cổng bản test:
  - `GFE_TEST_BUILD` mặc định `false`;
  - activity-alias game loop có `android:enabled="${gfeTestBuild}"`;
  - chỉ `device.yml` và `test-lab.yml` build với `-PgfeTestBuild=true`.

  Bản cho người dùng không mở được chế độ phát lại. **Đạt.**
- Kiểm clip trùng: `pushup-mendeley-s010-good-side` và `pushup-mendeley-s013-good-side` cùng sha256 `c27c0902…`, landmark giống hệt. Đây là file trùng ngay trong dataset gốc. Ngoài cặp này, không có cặp trùng nào khác trong 36 clip Mendeley. **Builder phát hiện đúng.**

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| MT-1 | **Một phần** | Tìm và sửa được 3 lỗi thật, có số trước/sau. Lỗi nặng nhất: **từ R02 tới R04, camera demo không đưa được kết quả nào về JS trên bất kỳ máy nào** (`scheduleOnRN` hỏng ở mọi khung). Nguyên nhân đơ trên Oppo vẫn chưa chứng minh được trên máy thật |
| MT-2 | PASS | Ghi chú: màn hình emulator chỉ 320×640, không giống điện thoại thật |
| MT-3 | PASS | Có bảng ML Kit so với MediaPipe. Phát lại chưa tất định, sai ±1 rep giữa các lần chạy |
| MT-4 | PASS (chỉ báo cáo) | Camera chưa có số suy luận vì cảnh ảo không có người |
| MT-5 | **BLOCKED** | Chờ anh Sơn tạo Firebase project. Đây là việc **duy nhất** chặn việc thử trên máy thật |
| MT-6 | PASS phần code | Nút "Chia sẻ nhật ký" phải được thử bằng Maestro, không chờ người |
| MT-7 | Đổi tiêu chí | Anh Sơn chỉ cài APK ở M6-6. MT-7 nay nghiệm thu trên máy thật Test Lab, kèm ngưỡng hiệu năng tuyệt đối |
| MT-8 | PASS | |

**Đánh giá: round tốt nhất tới nay.**

- Builder dựng cổng "không có kết quả tới JS thì KHÔNG ĐẠT" ngoài yêu cầu, và nhờ đó bắt được lỗi 3.
- Báo cáo trung thực cả độ ồn của emulator lẫn việc phát lại không tất định.

## Phát hiện từ ảnh màn hình (để làm ở M2-0)

- Ở màn camera, bảng "Đo hiệu năng" đè lên số rep và dòng "Rep thiếu biên độ".
- Nút "Đổi camera" đè lên bảng đo.
- Ở màn "Hoàn thành hiệp", bảng đo đè lên các dòng tổng kết.

UI hiện là màn kỹ thuật, chưa phải sản phẩm. Từ M2 phải có hệ thiết kế và bản vẽ màn hình được QC duyệt trước khi code (M2-0).

## Quyết định PM

1. **Cách nghiệm thu mới:** anh Sơn chỉ cài APK một lần ở M6-6, khi app đã hoàn chỉnh. Mọi tiêu chí 📱 trước đó chuyển sang 🤖 (CI, phát lại, máy thật Test Lab) hoặc 🎧 (nghe tệp âm thanh). Đã sửa `docs/MILESTONES.md`.
2. **Độ chính xác được tính trên bộ nhận dạng của app** (ML Kit qua phát lại, trung vị 3 lần chạy), không chỉ trên MediaPipe (M1-9 mới). MediaPipe vẫn dùng để lặp nhanh trên dev.
3. **Dữ liệu dành riêng cho holdout v3**, builder không được tải, xem hay trích:
   - Mendeley: mọi người ngoài s001, s002, s003, s004, s007, s010, s013, s016;
   - MM-Fit: các buổi w00, w12, w13.
4. **Bỏ `pushup-mendeley-s013-good-side`** khỏi eval: file trùng của dataset, giữ s010.
5. **ADR-0005: chấp nhận**, kể cả việc đổi đường kết quả về JS sang hộp thư. Skeleton vẽ từ JS, chậm theo JS khi JS bận; sẽ đo lại ở M2 trên máy thật.
6. **R06 làm phần còn lại của M1 trên dev**, theo các quyết định ở QC-R04 cộng phát lại ML Kit. Holdout v3 do PM niêm phong. Chỉ đo khi dev đạt cả hai bộ nhận dạng.
