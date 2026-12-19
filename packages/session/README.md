# @gfe/session

Trạng thái hiển thị của một hiệp tập (ADR-0012): nhận sự kiện của `@gfe/core` (`ExerciseEngine`) và mục tiêu hiệp, trả về
một đối tượng mà giao diện chỉ việc vẽ: số hiện (đã xác nhận + đang giữ, ADR-0020) / số đã xác nhận / mục tiêu / còn lại, pha, nhịp rep vừa xong, biên độ,
điểm từng rep kèm danh sách mục kiểm, đường tín hiệu đếm, cảnh báo chậm dần (ADR-0013), một lời sửa ưu tiên, lời HLV dạng
chữ, tổng kết hiệp và đồng hồ nghỉ.

TypeScript thuần, không import React hay React Native. Demo web (`apps/web-demo`) dùng ngay; app mobile dùng lại ở M2.

Test: `yarn jest --selectProjects session`.
