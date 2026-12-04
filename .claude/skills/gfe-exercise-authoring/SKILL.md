---
name: gfe-exercise-authoring
description: Thêm hoặc sửa một bài tập trong content/exercises (ExerciseDef JSON) kèm luật form, cue tiếng Việt, nguồn tham khảo và test. Dùng khi làm việc với thư viện bài tập.
---

# Viết một bài tập

1. Xem `docs/EXERCISE_CATALOG.md` (id, nhóm, góc máy, lỗi chính) và JSON Schema của `ExerciseDef` (SPEC §5).
2. Tạo/sửa `content/exercises/<id>.json`:
   - `name.vi` tự nhiên, quen thuộc với người Việt; `name.en`.
   - `camera`: góc nhìn, khoảng cách, độ cao đặt máy — phải khớp hướng dẫn đặt máy hiển thị trong app.
   - `angles`, `phases`, `repSequence` hoặc thông số hold; `rom` mục tiêu; `tempo` khuyến nghị.
   - `formRules`: mỗi luật có `id` dạng `<exercise>.<fault>`, `severity` (`info|warn|danger`), loại điều kiện, tham số, `cueConcept`. Chỉ thêm lỗi có căn cứ từ nguồn uy tín; quan niệm gây tranh cãi để mức `info`.
   - `muscles.primary/secondary`, `avoidIf`, `progressions.easier/harder`, `defaults`.
   - `references`: ≥ 1 nguồn uy tín (ACE, NHS, ACSM, NSCA, bài báo bình duyệt) có URL. Không dùng blog.
   - `requiresLandmarks`: điểm bắt buộc (để xử lý iOS thiếu khớp).
3. Cue tiếng Việt: ngắn (≤ 10 từ), nói được thành tiếng, nói cách sửa chứ không chỉ nói lỗi ("Đẩy gối ra theo hướng mũi chân" thay vì "Gối chụm").
4. Test: ít nhất một test với landmark tổng hợp cho từng luật form và một test fixture thật nếu có (skill `gfe-fixture-pipeline`).
5. Chạy `yarn validate:content && yarn test`.
