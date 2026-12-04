---
name: gfe-motion-clip
description: Tạo motion clip cho avatar virtual body từ video công khai có license (MediaPipe world landmarks → làm mượt → chuẩn hoá xương → lặp mượt) và kiểm tra chất lượng. Dùng khi làm M4 hoặc thêm bài tập mới cần mô phỏng.
---

# Motion clip cho avatar

Đọc `docs/VIRTUAL_BODY.md`. Không dùng file Mixamo. Không lưu ảnh/mặt người.

1. Chọn video demo đúng kỹ thuật theo skill `gfe-fixture-pipeline` (cùng manifest, đánh dấu `use: motion`).
2. `python tools/motion/build.py <exerciseId> --source <fixtureId>`:
   world landmarks → One Euro filter → bộ xương chuẩn (độ dài xương cố định) → gốc tại hông, căn sàn → cắt rep sạch nhất → khép vòng lặp → 30 fps → `content/motion/<exerciseId>.json` (≤ 40 KB) kèm `sourceId`, `license`, `phaseMarks`.
3. Kiểm tra tự động (fail thì không dùng clip): phương sai độ dài xương, trượt chân, góc khớp vượt giới hạn giải phẫu, lệch đối xứng ở bài hai bên.
4. Xem trước: xuất ảnh dải khung hình (stick figure) vào `.cache/motion-preview/` để tự soát; đính kèm nhận xét vào round log.
5. Đăng ký nguồn trong `docs/ASSET_LICENSES.md`.
