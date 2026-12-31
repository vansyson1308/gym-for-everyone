# R27 (Tâm) — Người mới xem được buổi tập mẫu ngay sau một chạm

31/12/2026, tiếp PR #27 trên R26 `e1dd6921eef4841f5e48f4ead75dc5ecdcdf7786`. R26 CI 52890533362 và Device 52890533372 đã xanh đúng SHA, chưa phải điện thoại thật; #26/#27 vẫn draft, chưa merge.

## 1. Vấn đề đã thấy trên trình duyệt

Người mới chưa muốn cấp quyền camera: thẻ buổi mẫu ở phía dưới nhiều lựa chọn. Trên màn hình **320 × 568 CSS px**, chạy web production R26 bằng Chrome for Testing, bài kiểm thử mới đỏ: tỷ lệ thẻ mẫu nằm trong viewport = 0. Thẻ cũ dẫn vào chọn bài và đặt điện thoại mặc dù nguồn là phát lại; phải đi thêm nhiều bước. Trong setup của nguồn mẫu vẫn hiện hướng dẫn camera. Tổng kết buổi mẫu hoàn thành còn có thể mời cài như thể người tập vừa hoàn thành buổi của mình.

## 2. Thay đổi nhỏ, giữ đường tập thật

- Home: hai cách bắt đầu cùng ở vùng trên: nút chính tập 5 squat với camera giữ **nguyên href và hành vi**; nút thứ hai “Xem mẫu 5 squat (không cần camera)”, một lần chạm, 1 hiệp, 5 rep, `src=replay:squat-clean`. Lời mô tả nói rõ xem số liệu mẫu, không lưu. Desktop hai cột, màn nhỏ xếp dọc.
- Dùng lại `try5Href` và `Guided` thật, không tạo bộ đếm riêng, không giả người tập. Không đổi chế độ tập camera, bài học, dữ liệu, ngưỡng, engine, lưu lịch sử tập thật hay các đường dẫn phát lại cũ. Nếu tải lại trang thì không tự bắt đầu, đúng hành vi quick cũ.
- Setup của **sample** có tiêu đề riêng, nói dữ liệu mẫu, không yêu cầu đặt máy; đường tập thật (kể cả fixture `drive=1` của CI) vẫn có cảnh báo an toàn, hướng dẫn đặt máy và đồng hồ.
- Không tính buổi mẫu là buổi tập đã hoàn thành để hiện lời mời cài app. Các rào bảo vệ cũ (không viết lịch sử/draft, lời khuyên, chia sẻ hay rating) vẫn giữ nguyên. Cả vi/en.

## 3. Bằng chứng trình duyệt production

Lần này chạy được browser thật ở VM Linux x86_64 bằng **Google Chrome for Testing headless 159.0.8154.112**, lấy từ manifest chính thức `https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json`. ZIP chính thức SHA-256 đã đo `698e182d4e1144476a76e1453057a7cd8b4a5532270ff8813942df620b02a802` (không có checksum công bố riêng trong manifest). Chạy Playwright của repo với file cấu hình cục bộ trỏ đúng executable, Vite preview loopback; không sửa cấu hình CI hay chạy server ra ngoài.

- Test mới trong `cross.spec.ts` đỏ trên bản production cũ: viewport 0, xanh sau sửa (21,5 giây lượt đầu). Một chạm trên 320×568, không gọi getUserMedia (giả lập người từ chối), vào precheck, không nút setup, thấy nhãn “Phát lại”, hiệp 1/1, đủ 5 rep và tổng kết “không phải của bạn”. Không nút lưu/chia sẻ/gợi ý/đánh giá/mời cài; không có record mẫu trong storage. Tải lại không tự chạy; chữ tiếng Anh và tràn ngang được kiểm.
- Không lấy mẫu này làm bằng chứng đo form của cơ thể thật. Không chạy WebKit/Firefox cục bộ; test mới nằm trong cross suite để CI chạy những engine đó.
- Browser là Chrome Linux headless, kích thước màn nhỏ mô phỏng chứ không phải Safari/Android vật lý. Không Test Lab, không upload camera, không dữ liệu holdout.

## 4. Cổng local

- Chromium production: 7/7 bài liên quan qua, gồm home, one-tap sample, guided 2 hiệp, denied camera, sample cũ, quick start và lời mời cài sau buổi thật (test script clock). Test mới cuối cùng chạy lại 1/1 sau khi thêm kiểm lỗi trang và history key. Thử E5 của đường quick cũ 5 lần: lần đầu hiện **1/5**, median sau mốc rep 1 thật của clip 26 ms (giới hạn 300 ms). Đây là thời gian phát lại khớp, không phải độ trễ camera thật.
- Jest 24 suite, 438/438 (session và web-demo); typecheck đủ 4 project, content pass, lint 0 lỗi (4 cảnh báo no-void sẵn có trong Guided). Build 165 module, SW 6de709098c80, model kiểm đúng SHA; không thay CI hay toolchain.
- Chưa đạt: CI/Device SHA mới, thiết bị thật, F9 mất toàn khung và P1–P3/SQ-9. Không merge, không publish.
