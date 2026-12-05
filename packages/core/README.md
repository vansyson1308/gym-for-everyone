# @gfe/core

TypeScript thuần (không import React Native), chạy được trên Node, trong app và trong worklet.

Hiện có (M0):
- `PoseFrame`, `Landmark`, bảng chỉ số `LM` (33 điểm MediaPipe) — hợp đồng dữ liệu theo `docs/SPEC.md` §5.
- `validatePoseFrame` / `isPoseFrame`.
- `DETAILED_FACE_LANDMARKS`: các điểm mặt chi tiết phải bỏ khỏi fixture.

Sẽ có (M1): làm mượt One Euro, cổng tư thế, máy trạng thái rep/hold, luật form, metrics.

Test: `yarn test --selectProjects core`.
