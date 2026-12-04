# Giọng nói — pipeline VieNeu-TTS

## Bài toán

VieNeu-TTS (Apache-2.0) cho giọng Việt tự nhiên nhất trong nhóm mã nguồn mở, nhưng chạy bằng Python, model khoảng
1 GB, trên CPU mất ngang thời gian đọc. Không chạy trực tiếp trên điện thoại được. Cách cân bằng:

**Sinh sẵn toàn bộ câu thoại thành clip âm thanh ở máy tính / CI, đóng gói vào app. Trên điện thoại chỉ phát clip và
ghép slot.** Độ "sống" không đến từ việc tổng hợp giọng tức thời, mà từ kho câu lớn + Coach Brain chọn câu thông minh
(`docs/COACH_BRAIN.md`).

## Pipeline (`tools/voice/`, Python)

1. **Nguồn:** đọc `content/coach/<persona>/*.yaml` + bảng số đếm + câu hệ thống.
2. **Chuẩn hoá văn bản tiếng Việt:** số thành chữ đúng cách đọc miền Bắc (21 → "hai mươi mốt", 24 → "hai mươi tư", 15 → "mười lăm", 105 → "một trăm linh năm"), đơn vị ("s" → "giây", "%" → "phần trăm"), viết tắt, tên bài tiếng Anh giữ nguyên chính tả để VieNeu đọc kiểu Anh. Có test.
3. **Tổng hợp:** VieNeu v3 Turbo, giọng preset của persona. Học cách làm trong `scripts/tts.py` của repo `vansyson1308/srt-whiteboard-animation` (license MIT — được tái sử dụng, ghi vào `NOTICE`): nạp model một lần, sinh tối đa 3 take, giữ take có độ dài hợp lý nhất so với số âm tiết.
4. **Hậu kỳ:** cắt lặng đầu/cuối, chuẩn hoá âm lượng (≈ -16 LUFS), fade 5 ms.
5. **Mã hoá:** định dạng phát được trên cả iOS và Android (đề xuất AAC `.m4a`, mono 24 kHz, ~40 kbps; chốt bằng ADR).
6. **Manifest:** `voicepack.json` — `clipId`, `file`, `durationMs`, `textHash`, `voice`, `sha256`, `packVersion`.
7. **Sinh tăng dần:** chỉ sinh lại clip có `textHash` thay đổi.

## Chạy ở đâu

- **Ưu tiên:** workflow GitHub Actions `voice-packs.yml` (chạy tay `workflow_dispatch`) trên Ubuntu runner: cài `vieneu`, sinh pack, upload lên GitHub Release tag `voice-packs-v<N>`. Repo không chứa file âm thanh lớn.
- **Dự phòng:** nếu runner không tải được model, script vẫn chạy được trên máy Windows của anh Sơn bằng một lệnh (ghi hướng dẫn trong `tools/voice/README.md`).
- Build app tải pack lõi từ Release theo phiên bản ghim, kiểm tra sha256, đưa vào assets.

## Gói giọng

| Pack | Nội dung | Phân phối |
|---|---|---|
| Lõi (≤ 15 MB) | Persona mặc định đầy đủ + số đếm 1–100 (2 sắc thái: bình thường, hào hứng) + câu an toàn của cả 3 persona | Đóng trong APK |
| Persona | Trang, Quang | Tải trong app từ GitHub Release, kiểm tra sha256, có thể xoá |

## Trên điện thoại (audio engine)

- Hàng đợi ưu tiên khớp `priority` của Coach Brain; câu `safety` ngắt mọi câu khác.
- **Ghép slot:** câu có số dùng clip tiền tố + clip số + clip hậu tố, crossfade ~10 ms. Câu có ít tổ hợp (vd. "còn {n} cái" với n ≤ 10) thì sinh nguyên câu cho tự nhiên.
- Hạ âm lượng hiệu ứng khi HLV nói; rung đồng bộ với đếm.
- **Fallback:** clip có sẵn → ghép slot → TTS hệ thống (vi-VN) → chỉ hiện chữ. Ghi log số lần fallback để bổ sung câu.
- Thư viện audio chốt bằng ADR (ứng viên: `react-native-audio-api`, `expo-audio`).

## v2 (ngoài phạm vi v1)

"Giọng trực tiếp": người dùng nhập địa chỉ server VieNeu tự host (VieNeu hỗ trợ chế độ remote), app gọi để đọc câu
tổng kết có số liệu tuỳ ý, cache lại. Mặc định tắt.
