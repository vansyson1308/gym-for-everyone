---
name: gfe-round-protocol
description: Quy trình chạy một round build của Gym for Everyone, từ đọc phản hồi QC tới viết round log. Dùng ở đầu mỗi phiên làm việc trong repo này.
---

# Quy trình một round

## 1. Nạp bối cảnh (không bỏ bước)
1. Đọc `CLAUDE.md`, `docs/SPEC.md`, phần milestone hiện tại trong `docs/MILESTONES.md`.
2. Đọc round log mới nhất `docs/rounds/R*.md` và phản hồi QC mới nhất `docs/qc/QC-R*.md`.
3. Xác định số round mới (`R<NN>` = số lớn nhất + 1) và branch milestone (`m<n>-<slug>`); checkout hoặc tạo branch từ `main` mới nhất.

## 2. Lập kế hoạch
- Liệt kê việc cần làm: mục "Yêu cầu sửa" của QC trước, rồi tới AC chưa PASS.
- Ước lượng vừa một phiên. Việc không kịp → ghi vào "Đề xuất round tiếp theo", không làm dở dang mà không ghi lại.
- Dùng task list để theo dõi.

## 3. Làm
- Commit nhỏ, Conventional Commits, tiếng Anh.
- Mỗi thay đổi logic có test. Chạy `yarn lint && yarn typecheck && yarn test` (và `yarn validate:content` từ M1) trước mỗi lần push.
- Dùng skill chuyên đề khi cần: `gfe-exercise-authoring`, `gfe-fixture-pipeline`, `gfe-coach-lines`, `gfe-voice-bank`, `gfe-motion-clip`.
- Gặp quyết định lớn → viết ADR (`docs/adr/NNNN-<slug>.md`).
- Gặp chặn khách quan (mạng, SDK, thiết bị) → thử một cách thay thế hợp lý, nếu vẫn chặn thì ghi `BLOCKED` + cách gỡ, chuyển việc khác.

## 4. Kiểm tra trước khi kết round
- Tự soát theo từng AC của milestone: có bằng chứng chạy thật chưa (lệnh + output)?
- Push, mở/cập nhật PR vào `main` (không merge). Đợi CI, ghi trạng thái từng job.
- Không có số liệu bịa. Không có file vi phạm license, video, mặt người.

## 5. Round log
- Viết `docs/rounds/R<NN>.md` theo `docs/rounds/TEMPLATE.md`, commit và push.
- Tin nhắn cuối cùng của phiên: in **toàn bộ** nội dung round log (anh Sơn sẽ copy gửi QC).

## 6. Dọn dẹp
- Tắt Metro, Gradle daemon (`./gradlew --stop`), server tạm; xoá `.cache/` tạm không cần giữ, video đã tải. Ghi vào mục "Dọn dẹp".
