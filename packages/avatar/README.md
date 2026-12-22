# @gfe/avatar

Avatar thân người tự vẽ (ADR-0014, `docs/DESIGN.md` mục 6.3): nhận 33 landmark (x, y, độ sâu z nếu có, visibility) và
trả **danh sách hình cần vẽ** đã sắp từ xa tới gần: khối bo tròn cho tay, chân; thân; đầu dạng khối trơn, không mặt.
Mỗi hình có sẵn đường viền (đa giác, đơn vị pixel) nên web vẽ bằng canvas và app M2 vẽ bằng Skia từ cùng một danh sách.

TypeScript thuần, không import React hay React Native. Bộ lọc chống giật (`AvatarSmoother`) chỉ dùng cho tầng vẽ:
dữ liệu đưa vào engine giữ nguyên.

## Cơ (R20, ADR-0031)

`src/muscles.ts` có bảng mảng cơ tự vẽ: mỗi đoạn thân là một khối trụ, mỗi mảng là một khoảng dọc trục và một khoảng góc quanh trục. Truyền
`muscles: { [nhóm]: { shade: 0..4, dashed? } }` vào tuỳ chọn thì danh sách hình có thêm hình `kind: 'muscle'` ngay trên phần thân tương ứng.
`mapFigure('front' | 'back')` cho hai dáng đứng của bản đồ cơ. Phần thân mang màu lỗi thì mọi mảng cơ chạm vào nó bị bỏ.

Gói này không biết bài tập hay điện cơ: mức lấy từ `content/muscles`, nhịp lấy từ `MuscleTracker` của `@gfe/core`.

Test: `yarn jest --selectProjects avatar`.
