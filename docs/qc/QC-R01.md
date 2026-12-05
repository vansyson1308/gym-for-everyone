# QC-R01 — Milestone M0 (Nền móng)

- Người chấm: PM/QC · Ngày: 05/12/2026
- Đối tượng: PR #2 `m0-foundation` @ `18a7d54`, CI run 47366752048 và 47377865264.

## Cách kiểm tra

QC không dựa vào lời khai trong round log. Các việc đã tự chạy:

- Kéo nhánh về, chạy `yarn install --immutable`, `yarn lint`, `yarn typecheck`, `yarn test`.
- Đọc toàn bộ diff so với `main`, kể cả các file bị xoá.
- Đọc ADR-0002, `turbo.json`, `ci.yml`, sửa lỗi Gradle, `packages/core/src/pose.ts`, `NOTICE`.
- Tải artifact APK của run 47366752048 về và soi: sha256, manifest, thư viện native, bundle.

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M0-1 | PASS | Đã xoá `publish.yml`, `release.yml`, `FUNDING.yml`. Root đặt `private: true` |
| M0-2 | PASS | 6/6 job xanh trên `18a7d54`, đối chiếu qua GitHub API |
| M0-3 | PASS | APK tải về khớp sha256 `522f2ca1…a604`, package `com.gymforeveryone.app`, chỉ có `arm64-v8a`, không còn `RECORD_AUDIO` |
| M0-4 | PASS | Có khung workspace và test Node. Xem lỗi R01-1 về số liệu |
| M0-5 | PASS | Test chống chuỗi hard-code chạy thật, cách làm tốt |
| M0-6 | PASS | `README.md`, `NOTICE`, `LICENSE` đúng yêu cầu |
| M0-7 | PASS | **ADR-0002 được duyệt.** Xem mục "Quyết định PM" |
| M0-8 📱 | CHỜ | Chờ anh Sơn thử trên máy thật |

**Kết luận:**

- PR #2 đủ điều kiện merge.
- Milestone M0 chưa đóng, chỉ còn chờ M0-8.
- M0-8 không chặn việc bắt đầu M1. Nếu anh Sơn báo lỗi trên máy thật, lỗi đó thành ưu tiên số 1 của round đang chạy.

## Điểm tốt

- Chẩn đoán lỗi trùng class Skia khi build release rất chuẩn: tìm đúng nguyên nhân gốc, có kiểm chứng bằng codegen CLI.
- Tự nhận ra mấy lỗi có sẵn từ upstream mà không đợi ai chỉ:
  - lint chạy với `--fix` nên che mất lỗi;
  - turbo cache không bao giờ lưu được;
  - lockfile lẫn định dạng v1;
  - `cameraPosition` không được truyền vào overlay.
- Ghi lịch sử từng lần CI fail kèm cách xử lý. Đây đúng là kiểu báo cáo QC cần.

## Lỗi phải sửa

**R01-1 (vi phạm luật vàng 2: trung thực số liệu, mức nhẹ).** Round log viết sai hai chỗ so với thực tế:

| Round log ghi | Thực tế |
|---|---|
| `yarn test` → 10 suite / 45 test | 9 suite / 43 test. QC chạy lại ra con số này, log của job `test` trong CI cũng vậy |
| Có `tools/lib/hash.ts` (sha256) | Không có file này trong repo. ADR-0002 dòng 27 cũng liệt kê `tools/{…,lib}` |

Khả năng cao file bị gỡ giữa round mà log không cập nhật. Yêu cầu:

- (a) Từ R02, mọi số liệu trong round log phải lấy từ lần chạy trên **commit cuối cùng** của round. Số test thì đối chiếu thêm với log job `test` trên CI.
- (b) Sửa ADR-0002 cho khớp repo. Phần băm sha256 sẽ viết lại khi làm `tools/fixtures` ở R02.
- (c) Ghi một dòng "Đính chính R01" trong R02.md.

## Nợ nhỏ, xử lý ở R02

- Tách `tsconfig` cho app và cho Node như builder đề xuất, để code app không gọi nhầm API của Node.
- Đồng bộ iOS `MARKETING_VERSION` thành `0.1.0` cho khớp Android, có test khoá phiên bản.
- Sửa bước "Check turborepo cache" báo MISS sai.
- Quyền `INTERNET` có trong APK (mặc định của RN). Chấp nhận được, vì sau này cần để tải voice pack. Nhưng app không được gọi mạng ở bất kỳ chỗ nào khác; QC sẽ soát lại ở M6.

## Quyết định PM cho các câu hỏi của builder

1. **ADR-0002: duyệt**, trạng thái chuyển thành "Chấp nhận". Giữ nguyên các điều kiện builder tự đặt ra:
   - phải làm spike audio đầu M3;
   - `react-native-tts` chỉ là phương án dự phòng.
2. **armeabi-v7a: chưa cần.** Đến M6 mới làm bản phát hành có cả 32-bit, bằng APK tách theo ABI.
3. **E2E / chụp màn hình sớm hơn: có, nhưng làm ở M2.** Đã thêm tiêu chí M2-8: CI chạy emulator chụp màn hình các màn chính để QC xem giao diện mỗi round. Ở M1 thì chưa có giao diện gì mới để chụp.
