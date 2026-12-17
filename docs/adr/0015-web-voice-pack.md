# ADR-0015: Gói giọng HLV cho web: định dạng, cách phát hành, đường lui

- Trạng thái: **Chấp nhận** (R13, MS-12).
- Liên quan: `docs/VOICE_PIPELINE.md`, `docs/DESIGN.md` §6.10, skill `gfe-voice-bank`, luật vàng 3 (license), 5 (riêng tư), 6 (an toàn).
- Code: `tools/voice/{normalize.ts,clips.ts,build.py}`, `apps/web-demo/src/lib/{voiceCore.ts,voice.ts}`, trang `apps/web-demo/voice.html`;
  test `tools/voice/__tests__/{normalize,pack}.test.ts`, `apps/web-demo/src/__tests__/ui.test.ts`, `apps/web-demo/tests/cross.spec.ts`.

## Bối cảnh

R13 cần HLV nói tiếng Việt trong bản demo web: đếm 1–20, đếm ngược, "Bắt đầu", nghỉ, lời an toàn và mọi câu trong
`content/coach/session/lines.json`. `VOICE_PIPELINE.md` đề xuất AAC `.m4a` cho app mobile, nhưng trang web phải phát
được trên Chromium, WebKit (Safari) và Firefox, kể cả bản Chromium mã nguồn mở mà Playwright dùng trong CI (bản này không
có bộ giải mã AAC/H.264 độc quyền). Trang không được kết nối ra ngoài nguồn của nó (CSP `connect-src 'self'`).

## Các lựa chọn định dạng

| Định dạng | Chromium (Playwright, mã nguồn mở) | Safari / WebKit | Firefox | Ghi chú |
| --- | --- | --- | --- | --- |
| AAC `.m4a` | không chắc (bản mã nguồn mở thiếu codec độc quyền) | có | có (qua hệ điều hành) | đề xuất cũ cho app |
| Opus `.ogg`/`.webm` | có | chỉ từ Safari 17, tuỳ vỏ chứa | có | nhỏ nhất, nhưng máy iOS cũ không phát |
| **MP3** (chọn) | có | có | có | bằng sáng chế hết hạn 2017; `libmp3lame` có sẵn trong ffmpeg của Ubuntu |
| WAV PCM | có | có | có | lớn gấp ~8 lần |

## Quyết định

1. **Định dạng:** MP3 mono, 24 kHz, 48 kbps (CBR), `libmp3lame`. Mỗi câu một file `<clipId>.mp3`.
2. **Nguồn câu:** danh sách clip sinh từ **chính hàm trang dùng để chọn clip** (`clipTexts` trong `voiceCore.ts`), nên
   không có câu trang cần mà gói thiếu: số `num.1`…`num.20` (cũng dùng cho đếm ngược 3-2-1), phần câu sau số của mỗi câu
   đếm (`sfx.<lineId>`, câu có `{left}` sinh hai bản "một"/"hai"), câu bài giữ (`line.<lineId>`), lời an toàn ghép từ
   `safety.prefix` + `cue.<concept>` (concept của các luật mức `danger`), và 4 câu bước buổi tập (`flow.*`,
   `content/coach/session/flow.json`).
3. **Chuẩn hoá văn bản** trước khi đọc (`tools/voice/normalize.ts`, có test): số đọc kiểu miền Bắc (15 "mười lăm", 21 "hai
   mươi mốt", 24 "hai mươi tư", 105 "một trăm linh năm"), thập phân "không phẩy năm", đơn vị và ký hiệu thành chữ.
4. **Sinh:** VieNeu-TTS v3 Turbo (`vieneu==3.8.7`, Apache-2.0), giọng có sẵn **"Hải Đăng"** (nam, miền Bắc, tự nhiên;
   giọng mặc định của VieNeu, khớp persona Đăng). Mỗi câu 3 lần đọc, giữ lần có độ dài gần nhất với độ dài kỳ vọng tính
   từ số âm tiết; lần dài quá 2,5 lần kỳ vọng bị loại. Giữ watermark âm thanh mặc định của VieNeu (đánh dấu giọng AI).
5. **Hậu kỳ:** cắt lặng đầu/cuối dưới −45 dBFS, `loudnorm` I = −16 LUFS / TP −1,5 dB, fade 5 ms hai đầu.
6. **Phát hành:** gói ≤ 2 MB thì commit vào `apps/web-demo/public/voice/` (lần đầu: 50 clip, 258 378 byte); lớn hơn thì
   lên GitHub Release kèm sha256. `manifest.json` ghi cho từng clip: file, sha256, thời lượng, văn bản, hash văn bản.
   Test `pack.test.ts` đỏ khi gói lệch nội dung (thiếu câu, câu đổi chữ, file thừa, sha256 sai, > 2 MB).
7. **Trên trang:** chỉ tải sau lần chạm đầu của người dùng; tải hết và giải mã trước khi tập, kiểm sha256 từng file;
   clip cùng nguồn với trang (CSP giữ nguyên). Hàng đợi theo DESIGN §6.10.
8. **Đường lui:** không tải được gói → `speechSynthesis` **chỉ** với giọng tiếng Việt có sẵn trên máy
   (`localService === true`, không dùng giọng mạng), hiện nhãn "Giọng tạm"; không có → chỉ hiện chữ.
9. **Tiếng Anh:** gói chỉ có tiếng Việt; khi trang ở tiếng Anh, HLV chỉ hiện chữ.
10. **Workflow `voice-packs.yml`** (Ubuntu): sinh lại cả gói bằng đúng script này khi `tools/voice` hay câu thoại đổi
    (`pull_request`, lọc theo đường dẫn) hoặc chạy tay (`workflow_dispatch`, chỉ hiện sau khi workflow có trên `main`);
    tải gói lên artifact để nghe và so. VieNeu lấy mẫu ngẫu nhiên nên file sinh lại không trùng byte với bản commit;
    bản commit là bản đã nghe duyệt.

## Hệ quả

- Gói nhỏ (≈ 0,25 MB) nên không cần Release; khi thêm persona hoặc số đếm tới 100 sẽ xem lại mục 6.
- App mobile (M3) có thể giữ MP3 hoặc chuyển AAC theo ADR riêng; nguồn câu và chuẩn hoá dùng chung.
- Đổi một câu trong `lines.json` mà quên sinh lại gói thì CI đỏ (`pack.test.ts`), không lọt lên Pages.
- Anh Sơn nghe duyệt toàn bộ ở trang `/voice.html` (đường dẫn trong round log).
