# R25 (Tâm) — Không quy lỗi thiếu thời gian giữ cho người tập khi camera bỏ lỡ

Ngày 31/12/2026 (VN). Nhánh riêng `m4-r25-tam-reliability`, xuất phát từ đúng head của PR #26 (`c68d57a7e41484b74b3b492202f660a64c3ed8b8`).
Đây là bản sửa tiếp nối R24, không thay thế hay tự gộp PR #26; không đóng milestone.

## 1. Hiện trạng và phạm vi

- `main` R23 và PR #26 R24 là hai trạng thái khác nhau. R24 báo CI và Device xanh 2 lần; GitHub có các lượt thành công trên đúng head. Kết quả đó chưa phải thiết bị thật, cũng không chứng minh độ chính xác form.
- F4 trong R24: khoảng mất hình dưới 5 giây đôi khi đủ giải thích toàn bộ thời gian còn thiếu của bài giữ, nhưng khuyến nghị vẫn coi là người tập không đủ mục tiêu. Bản sửa này chỉ xử lý F4.
- Không đọc nhánh holdout, không tải video mới, không điều chỉnh hằng số form/plank, không đổi bộ đếm rep, camera native, lời thoại, hay thuật toán chấm form. Hai nguồn holdout R24 đã lộ vẫn không được coi là kiểm thử kín.

## 2. Chứng cứ tái hiện và thay đổi

Máy ảo Linux Debian 13 x86_64, Node 24.24.0, Yarn 4.11.0, lockfile bất biến. Dùng thêm hai test trên đúng bản R24:
- Unit `advice.test.ts`: mục tiêu giữ 40 s, đo 39.600 ms, camera không đo được 400 ms, tự đánh giá nặng. Bản cũ trả `less` (35 s, `missedTarget`); đúng phải giữ mục tiêu 40 s, có thêm nghỉ và lý do `cameraShort`.
- Phát lại qua GuidedRun `plank.test.ts`: dùng khớp dev được phép, 15 s có hình, chân khuất 1,2 s ở giữa, rồi 24,15 s có hình. Phần thời gian đo thiếu được bù đủ bởi thời gian camera không thấy nhưng dưới 5 s. Test đỏ đúng tại gợi ý (35 s thay vì 40 s), không phải lỗi fixture.
- Sửa `camerasFault` trong `packages/session/src/advice.ts`: với hold, so sánh số ms thiếu với số ms không đo được; trước đây ngưỡng lời tổng kết 5 s lại chi phối quyết định. Không tự cộng thời gian bỏ lỡ vào kết quả thật, không đổi luật rep, không tăng mục tiêu từ số chưa đo.
- Test đối chứng: thiếu 400 ms, camera chỉ mất 399 ms vẫn là thiếu; không mất hình vẫn giảm; thấy dễ nhưng chưa đo đủ thì không tăng; thiếu nhiều mà mất ít vẫn giảm. Các test R24 về đi tới điện thoại còn nguyên.

## 3. Đã kiểm thử

- Hai test mới: đều đỏ trên logic R24, xanh sau sửa.
- Hai bộ `advice.test.ts` và `plank.test.ts`: 72/72 đạt, gồm các kịch bản R24 hiện có.
- Typecheck: cả 4 project tsc đạt. ESLint 3 tệp TS thay đổi: 0 lỗi; 1 cảnh báo no-shadow có sẵn ở plank.test.ts. Kiểm tra content đạt.
- Khi dựng web, CLI tsx cần Unix socket mà môi trường không cho dùng; dùng `node --import tsx apps/web-demo/scripts/prepare-assets.ts` và Vite trực tiếp. Build production từ nền R24 thành công, SHA256 model khớp, preview sets 6. Build lại sau patch cũng đạt (165 module, SW build 3388d2c59026).
- Trình duyệt cloud Chrome: **bản đang deploy từ main**, không phải R25. Từ trang chủ, mở buổi mẫu, đặt máy, bắt đầu, hiệp 1 đủ 5, chọn vừa sức, bỏ qua nghỉ bằng “Sẵn sàng, tập tiếp”, hiệp 2 đủ 5, tổng kết 10 rep, quan sát đủ 10. Có diễn giải mẫu không phải buổi thật và không lưu. Không thử camera vật lý. Trải nghiệm nền đã vận hành; hình người còn rất sơ giản, thông tin cơ bị lặp giữa khu nghỉ/tổng kết và thanh chi tiết trên desktop.
- Local Playwright chưa chạy được: binary Chromium hệ thống không có; cổng tải chính thức Playwright trả 403/đứt kết nối. Không đổi quy trình CI để lách hạn chế.
- Lần full Jest đầu có lỗi môi trường ở prepareClips vì thiếu bc; đã bổ sung gói Debian bc cục bộ (không commit), chạy lại đúng suite: 15/15 đạt. Lúc chuẩn bị PR nháp full suite vẫn đang chạy; chưa có tổng kết toàn bộ, không suy diễn từ suite con.
- CI/Device của commit này: chờ PR.

## 4. Cổng tiếp theo (chưa coi là xong)

1. F9: phản biện độc lập các kịch bản mất khung/lật gương với hông chạm sàn, có kiểm soát false positive ở người nghỉ và plank gối. Không chỉnh ngưỡng theo những nguồn holdout đã lộ. Không tuyên bố là PT an toàn/được kiểm chứng y tế.
2. Cần đủ dữ liệu P1–P3 đúng giấy phép và đồng ý; không giả lập rồi gọi là người thật. SQ-9 cần huấn luyện viên và người làm y tế đánh giá nội dung; quy trình đưa lên điện thoại thật ở cổng cuối còn chưa đạt.
3. Ưu tiên trải nghiệm người lần đầu: xem mẫu không bật camera ngay từ đầu, học và thử một bài hoàn chỉnh, phản hồi có lý do và tách rõ tập thật với phát lại. Kiểm thực tế màn nhỏ, từ chối quyền camera, ngoại tuyến, gián đoạn và xoá dữ liệu, sau đó mới mở rộng bài/hiệu ứng.
4. Sau khi nhánh R24 được review và merge theo quyền của chủ repo, rebase/retarget PR R25 theo HEAD lúc đó và chạy lại mọi cổng. Không merge nhánh draft khi còn thiếu kiểm chứng.
