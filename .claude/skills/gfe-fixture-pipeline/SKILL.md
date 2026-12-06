---
name: gfe-fixture-pipeline
description: Tìm video tập luyện công khai có license phù hợp, trích landmark bằng MediaPipe, gắn nhãn ground truth và đăng ký license. Dùng khi cần dữ liệu đánh giá độ chính xác hoặc dữ liệu cho motion clip.
---

# Fixture từ video công khai

## Nguồn hợp lệ
Theo `CLAUDE.md` luật 3 (bản sửa ở QC-R02): video tự quay có đồng ý (nguồn chính, xem `docs/fixtures/RECORDING_SCRIPT.md`),
CC0, CC BY (không BY-SA), Public domain đã xác minh. Cấm Mixkit/Envato, Pexels, Pixabay và mọi kho stock. Kiểm tra license trên chính
trang video trước khi tải. Không dùng video không rõ license. Ưu tiên: quay toàn thân, máy đứng yên, đúng góc máy của bài.

## Các bước
1. Thêm mục vào `tools/fixtures/manifest.yaml`: `id`, `url`, `platform`, `license`, `author`, `exercise`, `trim` (giây), `view`.
2. Tải vào `.cache/videos/` (gitignore). Nếu môi trường chặn mạng tới nguồn: ghi `BLOCKED` trong round log, liệt kê URL để anh Sơn tải và đặt vào `.cache/videos/` hoặc chạy script trên máy anh.
3. `python tools/fixtures/extract.py <id>`: MediaPipe Pose Landmarker → `fixtures/<exercise>/<id>.landmarks.json` theo kiểu `PoseFrame` (src = `mediapipe`). Xoá chi tiết mặt (chỉ giữ mũi, mắt, tai nếu cần cho hướng đầu; không lưu ảnh).
4. Ghi sha256 của video vào manifest và một dòng vào `docs/ASSET_LICENSES.md`.
5. Nhãn `fixtures/<exercise>/<id>.labels.json`: số rep, mốc thời gian từng rep (ms), lỗi form theo `faultId` + khoảng thời gian, hoặc thời gian giữ. Cách gắn nhãn: xem khung hình trích (ảnh tạm trong `.cache/`, không commit) và ghi chú phương pháp trong labels. QC sẽ kiểm tra ngẫu nhiên.
6. Test hồi quy: `packages/core` có test đọc toàn bộ fixtures và so với nhãn; in bảng độ chính xác để đưa vào round log.
7. Xoá video sau khi trích (trừ khi round sau còn dùng ngay).
