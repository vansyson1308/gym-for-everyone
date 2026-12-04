---
name: gfe-voice-bank
description: Sinh và đóng gói voice pack tiếng Việt bằng VieNeu-TTS từ nội dung Coach Brain, kiểm tra chất lượng và cập nhật manifest. Dùng khi thêm/sửa câu thoại hoặc phát hành voice pack.
---

# Voice pack bằng VieNeu

Đọc `docs/VOICE_PIPELINE.md`.

1. Chuẩn hoá văn bản (`tools/voice/normalize.py`, có test): số → chữ theo cách đọc miền Bắc (mốt, tư, lăm, linh), đơn vị, viết tắt.
2. Sinh: `python tools/voice/build.py --persona <id> [--only-changed]`. VieNeu v3 Turbo, giọng preset của persona, tối đa 3 take, giữ take có độ dài hợp lý nhất (cách làm của `scripts/tts.py` trong repo srt-whiteboard-animation, MIT).
3. Hậu kỳ: cắt lặng, chuẩn hoá ≈ -16 LUFS, fade 5 ms, mã hoá theo ADR định dạng.
4. Manifest `voicepack.json`: clipId, file, durationMs, textHash, voice, sha256, packVersion. Kiểm tra: mọi câu trong content có clip; không clip mồ côi; pack lõi ≤ 15 MB.
5. Phát hành: workflow `voice-packs.yml` (workflow_dispatch) upload lên Release `voice-packs-v<N>`; cập nhật phiên bản ghim + sha256 trong app.
6. Báo cáo trong round log: số clip, tổng thời lượng, dung lượng từng pack, số take bị loại, danh sách câu nghi phát âm sai để anh Sơn nghe duyệt (kèm clipId).

Nếu không cài/tải được model trong môi trường hiện tại: ghi `BLOCKED`, đảm bảo script chạy được trên Windows của anh Sơn bằng một lệnh và ghi hướng dẫn trong `tools/voice/README.md`.
