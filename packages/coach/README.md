# @gfe/coach

Coach Brain — HLV ảo kiểu NPC (luật thoại theo dữ kiện, đạo diễn nhịp, ký ức). Thiết kế: `docs/COACH_BRAIN.md`.
TypeScript thuần, không import React Native.

Hiện có (M0): thứ tự ưu tiên câu thoại (`safety` cao nhất, `canInterrupt`), bộ sinh số ngẫu nhiên có seed
(`createRng`) để mô phỏng headless tái lập được.

Sẽ có (M3): blackboard, chọn câu "cụ thể nhất thắng", cooldown, đạo diễn, ký ức giữa các buổi.

Test: `yarn test --selectProjects coach`.
