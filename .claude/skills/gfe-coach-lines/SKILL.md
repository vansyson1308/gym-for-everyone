---
name: gfe-coach-lines
description: Viết câu thoại và luật cho Coach Brain (HLV ảo) bằng tiếng Việt theo persona, concept, điều kiện và cooldown. Dùng khi tạo hoặc chỉnh nội dung content/coach.
---

# Viết thoại cho HLV ảo

Đọc `docs/COACH_BRAIN.md` trước (schema, concept, độ ưu tiên, an toàn) và `content/coach/<persona>/STYLE.md`.

## Văn phong
- Tiếng Việt nói, tự nhiên như người thật đứng cạnh; câu ngắn (trong hiệp ≤ 8 từ, lúc nghỉ ≤ 30 từ).
- Đúng tính cách persona: Đăng vui tính "lầy" nhưng tử tế; Trang nhẹ nhàng, hay giải thích giải phẫu, chú ý hơi thở; Quang ngắn gọn, kỷ luật, ấm áp.
- Nói cái cần làm, không chỉ nói cái sai. Khen cụ thể ("Lưng thẳng tắp luôn!") hơn khen chung chung.
- Cấm: chê ngoại hình/cân nặng/tuổi, hứa hẹn y khoa, khuyến khích tập qua đau, chính trị, tôn giáo, tục tĩu, nhắc người thật.
- Viết để đọc thành tiếng: tránh ký hiệu, viết tắt; số dùng slot hoặc viết bằng chữ.

## Kỹ thuật
- Mỗi concept: ≥ 1 câu chung (chỉ có điều kiện concept) + nhiều câu cụ thể theo bài/tình huống/ký ức.
- Concept phổ biến (REP_DONE_CLEAN, FORM_FAULT, REST_BEAT, SET_DONE…) ≥ 5 biến thể mỗi tình huống.
- Dùng `remember`/`followUp` để tạo chuỗi và gợi lại ký ức; dùng `chance` cho sự kiện hiếm.
- Câu `safety` viết rõ ràng, bình tĩnh, không đùa; không gắn `chance` hay cooldown làm chặn.
- Mạch truyện: chương mở theo `user.sessionsTotal`, mỗi chương 2–4 câu, kết bằng chi tiết gợi tò mò.

## Kiểm tra
- `yarn validate:content` (schema, id trùng, concept thiếu câu chung, slot không tồn tại).
- `yarn coach:simulate --sessions 5 --seed <n>` rồi đọc transcript: có tự nhiên không, có lặp không, có nói quá nhiều không.
- Câu mới/đổi phải sinh lại voice (skill `gfe-voice-bank`).
