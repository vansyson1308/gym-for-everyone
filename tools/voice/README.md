# tools/voice — gói giọng HLV (VieNeu-TTS)

Quyết định: `docs/adr/0015-web-voice-pack.md`. Quy trình chung: `docs/VOICE_PIPELINE.md`.

```bash
# 1. Danh sách câu (từ chính nội dung trang dùng) → .cache/voice/clips.json
yarn voice:clips
# 2. Môi trường Python riêng (một lần)
python3 -m venv .cache/voice/venv
.cache/voice/venv/bin/pip install -r tools/voice/requirements.txt
# 3. Sinh gói vào apps/web-demo/public/voice (chỉ sinh lại câu đổi chữ)
HF_HOME=.cache/voice/hf .cache/voice/venv/bin/python -I tools/voice/build.py
# 4. Kiểm gói khớp nội dung
yarn jest tools/voice
```

Trên Windows: thay `.cache/voice/venv/bin/` bằng `.cache\voice\venv\Scripts\`; cần `ffmpeg` trong PATH.
Lần đầu VieNeu tải model (~0,6 GB) từ Hugging Face vào `HF_HOME`.
Nghe duyệt: mở `/voice.html` của bản demo.
