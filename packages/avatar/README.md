# @gfe/avatar

Avatar thân người tự vẽ (ADR-0014, `docs/DESIGN.md` mục 6.3): nhận 33 landmark (x, y, độ sâu z nếu có, visibility) và
trả **danh sách hình cần vẽ** đã sắp từ xa tới gần: khối bo tròn cho tay, chân; thân; đầu dạng khối trơn, không mặt.
Mỗi hình có sẵn đường viền (đa giác, đơn vị pixel) nên web vẽ bằng canvas và app M2 vẽ bằng Skia từ cùng một danh sách.

TypeScript thuần, không import React hay React Native. Bộ lọc chống giật (`AvatarSmoother`) chỉ dùng cho tầng vẽ:
dữ liệu đưa vào engine giữ nguyên.

Test: `yarn jest --selectProjects avatar`.
