# Round R14-web — MS (sân khấu, khoe kết quả, vào tập một chạm, cổng nghe giọng) — 17/12/2026

> **Clip trưng bày bản 3:** `docs/showcase/showcase.mp4` (dọc 1080×1920, 16,5 s, H.264 + AAC, 0,52 MB, có tiếng HLV từ gói
> giọng mới) và `docs/showcase/showcase.gif` (360×640, 16,5 s, không tiếng, 0,65 MB); mốc ghép tiếng:
> `docs/showcase/showcase-voice.json`.
> **Ảnh trước/sau:** `docs/showcase/r14-pushup-workout-{before,after}.png`, `r14-pushup-setup-{before,after}.png`,
> `r14-plank-setup-{before,after}.png` (412×915, chỉ avatar và giao diện).
> **Thẻ kết quả mẫu:** `docs/showcase/r14-card-portrait.png` (1080×1920), `r14-card-square.png` (1080×1080).
> **Clip phát lại mẫu (chỉ avatar):** `docs/showcase/r14-replay-clip.mp4` (720×1280, 5,0 s, H.264, 0,66 MB).
> Nhánh `ms-viral` không tự deploy Pages; bản build để xem là artifact `web-demo-<sha>` của CI.

## 1. Mục tiêu round

Theo `docs/prompts/R14-web.md` và QC-R13 ("Đánh giá", "Quyết định PM"): MS-15 … MS-18. Ưu tiên A → B → C → D → E; A, B, C
bắt buộc. Không Firebase Test Lab, không gửi APK.

- **Việc đầu tiên:** sửa test WebKit chập chờn, tìm nguyên nhân gốc, chứng minh bằng ≥ 30 lần chạy lặp trên WebKit, không bật
  `retries`.
- **A (MS-15):** tự căn khung khi không có camera; sân khấu (vạch sàn, bóng, nhịp nảy ở số đếm); sửa hình "Đặt máy" của push-up
  và plank; bộ mẫu chính lấy từ dữ liệu có nhãn form đã kiểm; test Playwright đo tỉ lệ khung bao.
- **B (MS-16):** thẻ kết quả PNG 1080×1920 và 1080×1080 (không cân nặng, chiều cao, tên, nơi chốn); clip avatar 5–8 s bằng
  `MediaRecorder`; Web Share kèm file, không thì tải xuống; không tải lên đâu; bằng chứng riêng tư (kiểu + test; test MS-3 thêm
  bước thẻ + clip và đếm 0 yêu cầu ngoài nguồn).
- **C (MS-17):** "Thử ngay 5 squat" một chạm → camera → kiểm tra nhanh → đếm, đo thời gian chạm → rep đầu; link
  `?c=<bài>-<rep>x<hiệp>` hiện thử thách và nút bắt đầu, in trên thẻ, không dữ liệu cá nhân, mã lạ/ngoài giới hạn thì bỏ qua,
  chạy offline; gợi ý cài sau buổi đầu hoàn tất, một lần, có nút "Để sau".
- **D (MS-18):** cổng nghe máy (ASR mã nguồn mở) trong `tools/voice` và `voice-packs.yml`: tối đa 6 lần đọc mỗi câu, giữ lần có
  lời chép khớp câu gốc sau chuẩn hoá; cách đưa clip ngắn vào máy nghe và bảng tỉ lệ khớp; câu không khớp ghi vào round log
  và thử viết lại qua skill `gfe-coach-lines` (giữ nghĩa); sinh lại gói, manifest, trang nghe; trang nghe đánh dấu câu đã đổi.
- **E:** clip trưng bày bản 3 từ màn tập mới với bộ mẫu chính mới (3 s đầu: avatar lớn và số đếm), có cảnh thẻ kết quả; README
  vi/en: GIF mới, một dòng về chia sẻ không lộ mặt và link thử thách; giữ "Tình trạng dự án" trung thực.
- Không đụng `packages/core`, `content/exercises`, `fixtures`, `android/`, `ios/`, `tools/device`, `tools/fixtures` (builder
  khác đang làm `m1-holdout`). `git diff --stat origin/main...HEAD` trên các đường dẫn này: **rỗng**.
- `docs/qc/MS-9-phan-hoi.md` **không có** trong repo, nên round này không có góp ý nghe nào của anh Sơn để sửa.

## 2. Đã làm

### 2.0 Test WebKit chập chờn (commit `5a53e96`)

- **Nguyên nhân gốc:** ở chế độ buổi tập có hướng dẫn với `drive=1`, `Guided.tsx` gán `window.__gfeSeek` ngay **trong lúc
  render**. React có thể render một bước mới mà chưa commit màn hình đó (WebKit chậm hơn nên dễ gặp); test gọi `__gfeSeek` sớm,
  tua đồng hồ của màn **cũ**, rồi đợi nút "Dừng"/"Bỏ qua" của bước mới, nên thỉnh thoảng hết giờ chờ (`cross.spec`, test "stop
  and skip at every step").
- **Sửa:** chỉ công bố `__gfeSeek` trong `useEffect`, tức là sau khi màn hình chạy đã commit; `cross.spec` đọc bước hiện tại một
  lần rồi mới thao tác. Không bật `retries`.
- **Chứng minh:** CI thêm bước "Flake guard (guided session x30 on WebKit)", chạy `-g "guided session" --repeat-each=30
  --retries=0` trên WebKit. Run CI 50169245501 (commit `5a53e96`): **120 passed (12,8 phút)**, tức 4 test × 30 lần, 0 lỗi. Bước
  này vẫn chạy ở mọi PR (mục 5).

### 2.1 Phần A — MS-15 (commit `435c8b3`)

- `packages/avatar/src/frame.ts` (TS thuần) + test: đo khối avatar đã vẽ thành 16 lát ngang; người đứng cao 60–75% sân (đích
  67%), người nằm dài 80–94% bề ngang (đích 86%); vùng cấm là số lớn, thẻ sửa form, dải HLV. `Framer` giữ khối 2,5 s gần nhất,
  lướt mượt; giảm chuyển động thì chỉ nhảy khi cần.
- Web: `AvatarCanvas.tsx` (sân khấu, `window.__gfeFraming` cho test), `WorkoutScreen.tsx` (đo sân, số nảy khi rep được xác
  nhận), `lib/stage.ts` (bài nằm/đứng, giảm chuyển động), `lib/share/paint.ts` (vạch sàn mờ hai đầu, bóng elip), `styles.css`.
  Chỉ bật khi không có hình camera (`Guided.tsx` truyền `stage={!(camera && showVideo)}`).
- "Đặt máy": `lib/poses.ts` (`onFloor`, `floorBox`) và `SetupGuide.tsx`: push-up và plank nằm trên vạch sàn, cùng khuôn sân khấu.
- Bộ mẫu chính (`apps/web-demo/previewSets.json`, kiểm bằng `scripts/scan-labelled.ts`; bảng quét trên mọi clip có nhãn):

| Bộ | Clip | Nhãn của bộ dữ liệu | Engine | Dùng làm |
| --- | --- | --- | --- | --- |
| `squat-clean` | `squat-mendeley-s004-good-side` | 10 rep, không lỗi (`faultsComplete`), quay nghiêng | không báo lỗi | squat chính, có chấm form |
| `pushup-hips` | `pushup-mendeley-s002-bad-side` (8 rep, tới 18,5 s) | `pushup.hipSag` mức rõ, cả clip, quay nghiêng | báo `hipSag` ở 14/14 rep của cả clip, không lỗi khác | **bộ chính mới** của clip trưng bày |
| `pushup-clean` | `pushup-mendeley-s002-good-side` | 12 rep, không lỗi, cùng người | không báo lỗi | push-up sạch |
| `squat-shallow`, `pushup-slowing`, `plank` | MM-Fit w19, MM-Fit w19, DVIDS | không có nhãn form / góc máy 45° | — | `noForm`: chỉ đếm, không chấm form, ghi lý do |

  Các clip squat "bad" của Mendeley mang nhãn `torsoLean`, `headDown`, `heelsLifting`: engine **không** báo các lỗi này, nên
  không dùng làm mẫu lỗi squat (ghi ở mục 8).
- `scripts/moments.ts`: ảnh tổng kết dùng `pushup-hips` (bộ `pushup-slowing` không còn chấm form, nên không có lời sửa).

### 2.2 Phần B — MS-16 (commit `1baadf6`)

- `src/lib/share/reel.ts`: `ReelRecorder` ghi toạ độ khớp (99 số mỗi khung) và sự kiện rep, tối đa 90 s mỗi hiệp, chỉ trong bộ
  nhớ; `bestRep`, `cardPose`, `clipWindow` (3 rep cuối hoặc rep tốt nhất, 5–8 s; bài giữ: 6 s cuối); kiểu `ShareStats` chỉ có
  bài, số đếm, đạt form, giây giữ, nhịp, số hiệp, liên kết; `checkShareInput` từ chối mọi trường lạ lúc chạy.
- `card.ts`: thẻ 1080×1920 / 1080×1080, mã hoá đồng bộ bằng `toDataURL` (mục 7). `clip.ts`: 720×1280, 30 khung/s,
  `canvas.captureStream` + `MediaRecorder`, ưu tiên mp4 (H.264) rồi webm. `share.ts`: Web Share kèm file nếu
  `navigator.canShare({files})`, không thì tải xuống. Tên file `gfe-<bài>-<card|clip>-<yyyymmdd>.<đuôi>`.
- `SharePanel.tsx` ở tổng kết buổi; `guidedRun.ts` ghi một recorder mỗi hiệp.
- Test: `src/__tests__/share.test.ts` (17 test, có kiểm ở mức kiểu: một "video" không biên dịch được thành `ShareInput`),
  `guided.test.ts` (reels), `tests/share.spec.ts` (squat 6 rep có `c=squat-6x1`, push-up 6 rep), `tests/privacy.spec.ts` thêm
  bước `share` và bảng theo từng chế độ.

### 2.3 Phần C — MS-17 (commit `0153fd4`)

- `src/lib/share/link.ts`: `parseChallenge` theo mẫu `^([a-z][a-z0-9-]{1,30})-(\d{1,3})x(\d)$`, giới hạn lấy từ `PLAN_LIMITS`
  của `packages/session` (rep 3–20, giây 10–120, hiệp 1–5), bài phải có trong nội dung; `challengeUrl`, `challengeHash`.
- `Home.tsx`: nút "Thử ngay 5 squat" (`#/train?exercise=squat&reps=5&sets=1&quick=1`), khối "Bạn được thách …" và nút bắt đầu.
  `App.tsx` đọc `?c` một lần. `Guided` với `quick=1` tự bắt đầu.
- `pwa.ts` + `InstallPrompt.tsx`: nghe `beforeinstallprompt`; sau buổi đầu hoàn tất mới hiện, một lần; chỉ lưu cờ
  `gfe.install.v1` khi người dùng bấm. Trang "Riêng tư" thêm đoạn p5 (vi/en).
- Test: `tests/viral.spec.ts` (chạm → rep đầu × 5, chạm → kiểm tra camera, link thử thách, link sai bị bỏ qua, gợi ý cài đúng
  một lần), `tests/pwa.spec.ts` bước `offline-challenge`, `cross.spec` thêm `home-try5` ở 3 trình duyệt.

### 2.4 Phần D — MS-18 (commit `5370988`, `75a79ec`, `f8bd064`; gói do CI commit ở `15cde2b`)

- `tools/voice/asr.py`: chuẩn hoá (NFC, chữ thường, số → chữ kiểu miền Bắc, bỏ dấu câu; coi "lăm/nhăm" = "năm", "mốt" = "một",
  "tư" = "bốn", "linh" = "lẻ"), tỉ lệ sai âm tiết, ba cách đưa clip vào máy nghe (`pad`: đệm lặng trước sau; `repeat`: đọc hai
  lần liền; `carrier`: ghép giữa hai câu dài đã khớp rồi cắt theo mốc từ), `Recogniser` = faster-whisper large-v3 (int8, CPU,
  tiếng Việt, beam 5, **không** prompt câu gốc để máy không "nghe theo"). 11 unittest.
- `tools/voice/build.py --asr`: (1) nghe lại gói đã commit bằng cả ba cách, lập bảng tỉ lệ khớp (mọi clip / < 1 s / ≥ 1 s),
  chọn cách có tỉ lệ cao nhất (hoà: cách đơn giản hơn); (2) đọc lại câu mới, câu trượt khi nghe lại, và danh sách QC-R13: tối đa
  6 lần, dừng ở lần đầu khớp và đúng độ dài; không lần nào khớp thì giữ lần sai ít nhất và ghi "còn nghi"; (3) manifest thêm
  `rev` và `asr{heard, match, method}`; báo cáo `docs/voice-asr.md`.
- `voice-packs.yml`: chạy cổng ở mọi PR (chỉ kiểm, không commit) và khi chạy tay với `commit=true` thì commit gói về nhánh (không
  bao giờ vào `main`); bước commit rebase trước khi đẩy.
- Lỗi gặp trên CI và cách sửa: PyAV 19 bỏ tham số `metadata_errors` mà faster-whisper 1.1.1 truyền vào `av.open`, nên mọi lần
  nghe đều lỗi (run 50178736034). Sửa ở `75a79ec`: tự đọc mẫu 16 kHz bằng `soundfile` rồi đưa mảng số vào máy nghe.
- Trang nghe `voice.html`: nhãn "Mới (R14-web)" cho câu đọc lại, nhãn "Còn nghi · máy nghe: …" cho câu chưa khớp; test
  `cross.spec` "lines remade this round and lines still in doubt are marked" so số nhãn với manifest.
- NOTICE và `docs/ASSET_LICENSES.md`: faster-whisper, CTranslate2, trọng số Whisper large-v3 (MIT). Chỉ chạy trong CI, không
  đóng gói vào app hay trang.

### 2.5 Phần E (commit `78c1b58`, `9b29f30`, `9226634`)

- `scripts/showcase.ts` bản 3: bộ `pushup-hips` 8 rep, 4 cảnh: (1) 0–4,3 s "Đếm rep, sửa form, ngay trên máy bạn": avatar lớn
  nằm trên sàn, số đếm và thẻ "Siết bụng, nâng hông lên thẳng hàng · đo được 20° · nên ≤ 15°" ngay từ khung đầu, rep 3 ở
  0,42 s, rep 4 ở 2,89 s; (2) 4,3–9,8 s "HLV đếm bằng giọng nói", tới rep 8 và "Đủ rồi"; (3) 3,2 s thẻ kết quả; (4) 3,4 s "Thách
  bạn bè bằng một liên kết" với `?c=squat-20x1`, câu riêng tư và ghi nguồn Mendeley CC BY 4.0. Script kiểm các mốc bắt buộc rơi
  đúng cảnh (rep 3 và 4 ở cảnh 1, rep 8 ở cảnh 2). Chữ của liên kết tắt `calt`/`liga` để "20x1" không bị vẽ thành "20×1".
- README vi/en: GIF mới, alt mới, độ dài 16,5 s, một dòng "Chia sẻ không lộ mặt" kèm link thử thách; đoạn "Điểm form" viết lại
  theo bộ mẫu có nhãn (một clip khớp nhãn chưa phải độ chính xác). Không thêm con số độ chính xác nào.
- `docs/DESIGN.md` §6.11–6.13, ADR-0019 (số cũ 0017, đổi ở R15-web vì trùng số).

## 3. Trạng thái AC của milestone

| AC | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Việc đầu: test WebKit chập chờn | **PASS** | Nguyên nhân gốc ở mục 2.0; CI run 50169245501: WebKit `--repeat-each=30 --retries=0` 120/120; bước flake guard chạy ở mọi PR |
| MS-15 tự căn khung, sân khấu | **PASS** | `stage.spec.ts` 8/8 (bảng 4.1): đứng 65–67% chiều cao, nằm 83–86% bề ngang, 0 px thân dưới thẻ; `frame.test.ts`; ảnh `r14-pushup-workout-after.png` |
| MS-15 "Đặt máy" đúng tư thế trên vạch sàn | **PASS** | `r14-pushup-setup-{before,after}.png`, `r14-plank-setup-{before,after}.png` |
| MS-15 bộ mẫu chính từ dữ liệu có nhãn đã kiểm, đúng góc | **PASS** | Bảng 2.1; `scan-labelled.ts`; bộ không nhãn ghi `noForm` và không chấm form |
| MS-16 thẻ PNG 2 cỡ, không dữ liệu cá nhân | **PASS** | `share.spec.ts`, `share.test.ts` (`cardText` không có trường nào ngoài `ShareStats`); `r14-card-portrait.png`, `r14-card-square.png` |
| MS-16 clip avatar 5–8 s | **PASS** | `share.spec.ts`: squat 5,0 s, push-up 7,37 s, mp4 H.264 (Chromium); `r14-replay-clip.mp4` |
| MS-16 Web Share hoặc tải xuống, không tải lên | **PASS** | `share.ts`; privacy: bước `share` 0 yêu cầu (bảng 4.2), kết quả "downloaded" ở Chromium headless (không có Web Share với file) |
| MS-16 test riêng tư phủ bước thẻ + clip | **PASS** | `privacy.spec.ts`, bảng 4.2 |
| MS-17 một chạm tới rep đầu, có đo | **PASS** | `viral.spec.ts`, bảng 4.3 |
| MS-17 link thử thách: hiện, bắt đầu, in trên thẻ, bỏ qua mã sai, offline | **PASS** | `viral.spec.ts` (2 test), `pwa.spec.ts` bước `offline-challenge`, thẻ mẫu có `?c=squat-6x1` |
| MS-17 gợi ý cài sau buổi đầu, một lần, có "Để sau" | **PASS** (Chromium) | `viral.spec.ts` "install offer … once, with a no"; Safari không có `beforeinstallprompt` nên không hiện (ADR-0019) |
| MS-18 🎧 cổng nghe máy trong `tools/voice` và CI | **PASS** | `asr.py`, `build.py --asr`, `voice-packs.yml`; run 50179566903 (chạy tay, commit `15cde2b`), run 50179562240 (PR, chỉ kiểm): xanh |
| MS-18 🎧 bảng tỉ lệ khớp, câu đổi, câu còn nghi | **PASS** | `docs/voice-asr.md`, mục 4.4 |
| MS-18 🎧 câu không khớp thử viết lại qua `gfe-coach-lines` | **Không áp dụng được** | Câu duy nhất còn nghi là `num.2` ("Hai."): tiếng đếm số, không có cách viết lại nào giữ nghĩa (mục 4.4) |
| MS-18 🎧 góp ý nghe của anh Sơn được sửa | **CHƯA CÓ ĐẦU VÀO** | Không có `docs/qc/MS-9-phan-hoi.md`; danh sách QC-R13 đã được đọc lại hết (mục 4.4) |
| MS-18 🎧 anh Sơn nghe | **Chờ anh Sơn** | Trang nghe đánh dấu 23 câu mới và 1 câu còn nghi |
| E clip trưng bày bản 3, README | **PASS** | Mục 2.5; 0,52 MB / 0,65 MB (≤ 5 MB) |
| Luật 13: CI, `device-smoke`, `device-replay` xanh trên commit cuối | xem mục 5 | |

## 4. Số liệu đo được

### 4.1 Tỉ lệ khung bao trên sân khấu (`tests/stage.spec.ts`, Chromium)

Lệnh: `GFE_BROWSERS=chromium yarn playwright test tests/stage.spec.ts` (trong `apps/web-demo`). Đứng: chiều cao thân / chiều
cao sân; nằm: chiều dài thân / bề ngang sân. Vùng thân nằm dưới thẻ: 0 px ở mọi ô.

| Bộ | 1440×900 | 412×915 | Yêu cầu |
| --- | --- | --- | --- |
| `plank` (nằm) | 85,8% | 85,7% | ≥ 80% |
| `pushup-hips` (nằm) | 83,0% | 83,3% | ≥ 80% |
| `squat-clean` (đứng) | 65,3% | 67,2% | 60–75% |
| `squat-shallow` (đứng) | 66,7% | 65,5% | 60–75% |

Ảnh trước/sau (412×915; "trước" dựng từ `origin/main`, "sau" từ nhánh này): `docs/showcase/r14-pushup-workout-before.png` (avatar
push-up nhỏ, lơ lửng giữa màn) → `r14-pushup-workout-after.png` (avatar lớn nằm trên sàn, có bóng, thẻ sửa form không che thân);
`r14-pushup-setup-before.png` / `r14-plank-setup-before.png` (avatar nghiêng chéo) → `-after.png` (nằm trên vạch sàn).

### 4.2 Test riêng tư (MS-3 + bước thẻ/clip)

Lệnh: `GFE_BROWSERS=chromium yarn playwright test` (cả bộ, 63/63 đạt, 3,7 phút); báo cáo `.cache/web-demo/privacy.json`.

| Chế độ | Yêu cầu mạng | Ngoài nguồn trang |
| --- | --- | --- |
| Tải trang | 54 | 0 |
| Xem thử | 30 | 0 |
| Buổi tập có hướng dẫn | 0 | 0 |
| **Thẻ + clip (`share`)** | **0** | **0** |
| Camera (thiết bị giả) | 3 (model + wasm, cùng nguồn) | 0 |
| Chấm video | 0 | 0 |
| **Tổng** | **87** | **0** |

Cookie 0; `localStorage` 0, `sessionStorage` 0 sau cả buổi; 0 vi phạm CSP; 0 lỗi trang. Ở bước `share` trang đã làm thẻ vuông
992 690 byte, clip `video/mp4;codecs=avc1` 662 292 byte dài 5 000 ms, kết quả "downloaded".

### 4.3 Từ một chạm tới rep đầu (`tests/viral.spec.ts`, Chromium headless)

Phát lại toạ độ khớp của `squat-clean` thay cho camera (`src=replay`), 5 lần, tính từ lúc chạm nút "Thử ngay 5 squat":

| Mốc | Lần 1 | Lần 2 | Lần 3 | Lần 4 | Lần 5 | Trung vị |
| --- | --- | --- | --- | --- | --- | --- |
| Qua kiểm tra trước khi tập | 175 ms | 39 ms | 37 ms | 44 ms | 37 ms | **39 ms** |
| Bắt đầu hiệp (sau giữ tư thế 1 s + đếm ngược 3 s) | 4 505 | 4 877 | 4 370 | 4 886 | 4 877 | **4 877 ms** |
| Rep đầu được đếm | 12 886 | 12 815 | 12 766 | 12 781 | 12 816 | **12 815 ms** |

- Phần app tự thêm là chạm → bắt đầu hiệp ≈ 4,4–4,9 s, trong đó 4 s là giữ tư thế và đếm ngược theo thiết kế (DESIGN §6.8).
- Phần còn lại (≈ 8 s) là nhịp của **người trong clip** (đứng yên rồi mới xuống, rep đầu xác nhận khi đứng lên lại), không phải
  độ trễ của app. Người thật làm squat ngay sau "Bắt đầu" thì rep đầu đến sớm hơn; chưa đo trên người thật.
- Chạm → màn kiểm tra camera, thiết bị camera giả, lần tải model đầu: **2 313 ms** (lần chạy trước: 2 199 ms).

### 4.4 Cổng nghe giọng (MS-18)

Máy nghe faster-whisper large-v3, int8, CPU runner GitHub. Nguồn: `docs/voice-asr.md` (run 50179566903, gói commit `15cde2b`).

**Tỉ lệ khớp khi nghe lại gói đã commit (50 clip, trước cổng):**

| Cách đưa vào | Mọi clip | Clip < 1 s (33) | Clip ≥ 1 s (17) |
| --- | --- | --- | --- |
| `pad` (đệm lặng) | **66%** | **67%** | **65%** |
| `repeat` (đọc hai lần) | 56% | 67% | 35% |
| `carrier` (ghép giữa câu dài) | 46% | 36% | 65% |

Cổng dùng `pad` (tỉ lệ cao nhất). **Đọc số này cho đúng:** tỉ lệ trộn cả lỗi đọc của TTS lẫn lỗi nghe của máy. Với clip một âm
tiết, máy nghe hay "bịa" (ảo giác kiểu kênh YouTube: `num.2` → "Hãy subscribe cho kênh …", `num.9` → "Hãy đăng ký kênh …",
`num.8` → "Tạm biệt."). Không cách nào ở trên là tin cậy tuyệt đối cho clip một âm tiết; cổng chịu sai về phía "đọc lại" (chỉ tốn
thời gian CI), câu nào vẫn không khớp thì vào danh sách còn nghi để người nghe.

**Câu đã đọc lại (23 câu, nhãn "Mới (R14-web)" trên trang nghe):**

| Clip | Câu | Máy nghe trước | Lần đọc | Máy nghe sau | Khớp |
| --- | --- | --- | --- | --- | --- |
| `flow.restOver` | Hết giờ nghỉ. Vào tư thế nào. | Hết giờ nghỉ, vào tư thế nào? | 1 | Hết giờ nghỉ, vào tư thế nào? | có |
| `flow.restStart` | Nghỉ chút, thở đều nhé. | Nghỉ chút thở đều nha. | 4 | Nghỉ chút thở đều nhé! | có |
| `line.session.hold.done.01` | Xong! Hạ xuống nghỉ. | Xong, hạ xuống nghi. | 2 | Xong, hạ xuống nghỉ. | có |
| `line.session.hold.half.01` | Được nửa thời gian rồi. | Được nửa thời gian rồi. | 1 | Được nửa thời gian rồi. | có |
| `line.session.hold.half.02` | Nửa chặng rồi, thở đều. | Nửa chặng dôi, thở đều. | 1 | Nửa chặng rồi, thở đều | có |
| `num.15` | Mười lăm. | 15 | 1 | 15. | có |
| `num.17` | Mười bảy. | Mười bảy | 2 | 17. | có |
| `num.18` | Mười tám. | 18. | 1 | 18. | có |
| `num.2` | Hai. | Hãy subscribe cho kênh … (ảo giác) | 6 | Hi! | **không** |
| `num.7` | Bảy. | Mời! | 6 | Bảy | có |
| `num.8` | Tám. | Tạm biệt. | 5 | 8. | có |
| `num.9` | Chín. | Hãy đăng ký kênh … (ảo giác) | 2 | Chín | có |
| `sfx.session.count.half.01` | Được nửa rồi. | Được mở rồi. | 6 | Được nửa rồi. | có |
| `sfx.session.count.half.02` | Qua nửa hiệp rồi. | Qua nửa hiệp rồi. | 1 | Qua nửa hiệp rồi. | có |
| `sfx.session.count.half.03` | Nửa chặng rồi, giữ nhịp. | Người chặn rồi, giữ nhịp. | 1 | Nửa chặng rồi, giữ nhịp. | có |
| `sfx.session.count.plain.03` | Giữ nhịp này. | Giữa nhịp này | 2 | Giữ nhịp này. | có |
| `sfx.session.count.plain.04` | Đều lắm. | Điều lầm | 6 | Đều lắm. | có |
| `sfx.session.count.plain.05` | Thở đều nhé. | Thơ điều nhé! | 6 | Thở đều nhé! | có |
| `sfx.session.done.01` | Xong hiệp! | Sông Hiệp | 2 | Xong hiệp. | có |
| `sfx.session.last.one.02` | Cái cuối nào. | Tái quyền nào! | 2 | Cái cuối nào? | có |
| `sfx.session.last.two.01` | Còn hai. | Tuần 2 | 1 | Còn 2 | có |
| `sfx.session.slowing.02` | Đang chậm lại, giữ form. | Đăng chậm lại giữ form. | 4 | Đang chậm lại giữ form. | có |
| `sfx.session.slowing.near.01.left2` | Đang chậm lại. Còn hai. | Đăng chậm lại, còn 2. | 1 | Đang chậm lại, còn 2. | có |

Cả 14 câu trong danh sách của QC-R13 đều đã được đọc lại (nằm trong bảng trên) và **14/14 khớp**. 9 câu còn lại trong bảng
là câu trượt khi nghe lại gói cũ; trong đó `num.2` (không thuộc danh sách QC) chưa khớp.

**Sau cổng: 49/50 clip khớp (98%).**

**Còn nghi (anh Sơn nghe):**
- `num.2` "Hai." — máy nghe "Hi!" sau 6 lần đọc. "Hai" một âm tiết rất gần "Hi" tiếng Anh, nên có thể là máy nghe sai chứ không
  phải TTS đọc sai; cần tai người. Không viết lại qua `gfe-coach-lines` được: đây là tiếng đếm rep thứ hai, đổi chữ là đổi
  nghĩa. Nếu anh Sơn nghe thấy sai, round sau thử: đọc kèm ngữ cảnh rồi cắt ("Hai, ba" → giữ "Hai"), hoặc đổi hạt giống giọng.

## 5. CI

Không có job nào bị bỏ qua hay tắt để xanh. Playwright không bật `retries`.

| Commit | Workflow | Run | Kết quả |
| --- | --- | --- | --- |
| `5a53e96` | CI | 50169245501 | **xanh**, 11/11 job; web-demo: Playwright 72/72 trên 5 project, flake guard WebKit 120/120 |
| `5370988` | voice-packs (PR) | 50178739751 | đỏ: lỗi PyAV (mục 2.4), sửa ở `75a79ec` |
| `5370988` | voice-packs (chạy tay) | 50178736034 | đỏ: cùng lỗi |
| `75a79ec` | voice-packs (PR) | 50179562240 | **xanh** (cổng chạy hết, không commit) |
| `75a79ec` | voice-packs (chạy tay, `commit=true`) | 50179566903 | **xanh**, commit gói `15cde2b` |
| `75a79ec` | CI | 50179562282 | đỏ ở `typecheck`: test Playwright dùng các hook `window.__gfe*` chỉ khai báo trong mã app; sửa ở `56b6e72` (`tests/hooks.d.ts`) |
| `02f88bc` | CI | 50186671496 | đỏ ở `web-demo`: test nhãn trang nghe mới thêm đếm được 0 nhãn ở cả 5 project, vì danh sách câu chỉ hiện sau khi bấm "Tải giọng và nghe"; tại máy test đã qua nhầm. Sửa test ở commit cuối (bấm tải rồi mới đếm). 87 test khác của Playwright đạt |
| commit cuối | CI, Device, voice-packs | ghi ở mục 5.1 | |

Kiểm tại máy trên `9226634`: `yarn lint` 0 lỗi (16 cảnh báo, không lỗi mới loại error); `yarn typecheck` sạch; `yarn
validate:content` hợp lệ; `yarn test` 86 suite, 1 341 test đạt; `python3 -m unittest test_asr` đạt; Playwright Chromium cả bộ
63/63 (trước khi thêm test nhãn trang nghe), sau đó 2/2 test trang nghe.

### 5.1 Commit cuối

Commit chứa round log này là commit cuối của round. Kết quả CI, Device (`device-smoke`, `device-replay`) và voice-packs trên
commit đó được ghi ở mô tả PR #6 và ở tin nhắn cuối của phiên (đẩy thêm một commit chỉ để ghi số sẽ kích hoạt lại toàn bộ CI).

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có APK, không có yêu cầu thử máy (QC-R05). Hai việc chỉ cần trình duyệt, sau khi QC gộp nhánh và Pages deploy:
- **MS-18 🎧:** mở `/voice.html`, nghe 23 câu có nhãn "Mới (R14-web)", nhất là `num.2` ("Hai.", nhãn "Còn nghi").
- Mở clip `docs/showcase/showcase.mp4` (có tiếng) để nghe giọng mới trong ngữ cảnh đếm rep.

## 7. Quyết định & ADR mới

- **ADR-0019** (`docs/adr/0019-share-from-joints.md`; số cũ 0017): thẻ và clip dựng lại từ toạ độ khớp đã có trong máy, không từ frame
  camera; không làm mờ mặt, không máy chủ. Mã hoá thẻ bằng `toDataURL` đồng bộ vì trong Chromium headless `toBlob` và
  `convertToBlob` có lúc không bao giờ gọi lại ở thẻ thứ hai (test treo). Clip bằng `MediaRecorder` trên `captureStream`, ưu tiên
  mp4. Link thử thách không mang tên hay mã định danh người gửi.
- **DESIGN §6.11–6.13**: tự căn khung, sân khấu, thẻ/clip, thử ngay, link thử thách, gợi ý cài.
- **Cổng nghe chạy trong CI, không chạy tại máy:** môi trường builder chặn `huggingface.co` (tải model) và nơi tải artifact
  của GitHub, nên gói được sinh trong job `voice-packs` và commit ngược về nhánh bằng lần chạy tay `commit=true`. Job này không
  bao giờ commit vào `main`.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

- **Lỗi form squat có nhãn mà engine không báo** (`torsoLean`, `headDown`, `heelsLifting` trên các clip Mendeley "bad"): vì
  vậy round này không có bộ mẫu lỗi squat. Sửa thuộc engine (`packages/core`, đang đóng băng cho `m1-holdout`).
- `pushup-slowing` vẫn đánh dấu "side" trong manifest clip, trong khi QC-R13 nhận xét góc máy khoảng 45°; bộ này đã chuyển sang
  `noForm` (chỉ đếm). Sửa manifest thuộc `fixtures` (đang đóng băng).
- Gợi ý cài chỉ có trên trình duyệt có `beforeinstallprompt` (Chromium/Android); iPhone không hiện. Có nên thêm hướng dẫn chữ
  "Chia sẻ → Thêm vào MH chính" cho Safari không?
- Tỉ lệ khớp của máy nghe trên clip một âm tiết thấp (mục 4.4); cổng vẫn cần tai người cho câu còn nghi.
- Web Share kèm file chưa được thử ở trình duyệt thật (Chromium headless không có); nhánh tải xuống đã được test.
- Thời gian chạm → rep đầu mới đo bằng dữ liệu phát lại và camera giả; chưa có số trên người thật.

## 9. License mới đăng ký

- faster-whisper (SYSTRAN, **MIT**), CTranslate2 (OpenNMT, **MIT**), trọng số Whisper large-v3 bản CTranslate2
  (`Systran/faster-whisper-large-v3`, **MIT**, trọng số gốc của OpenAI MIT). Chỉ dùng trong CI để nghe; không đóng gói.
  Đã ghi `NOTICE` và `docs/ASSET_LICENSES.md`. File LICENSE của hai repo đọc qua raw.githubusercontent; trang model trên
  Hugging Face không mở được từ môi trường builder (bị chặn), license MIT ghi theo thẻ model đã công bố.
- Ảnh và clip mới trong `docs/showcase/` (luật QC-R11): chỉ avatar và giao diện, không người thật, mỗi file ≤ 1,4 MB.
- Không thêm thư viện vào app hay trang.

## 10. Đề xuất round tiếp theo

1. Nghe `num.2` và 23 câu mới; nếu có góp ý, ghi vào `docs/qc/MS-9-phan-hoi.md` (hoặc tệp tương đương) để round sau sửa.
2. Sau khi `m1-holdout` xong: engine bắt các lỗi squat có nhãn (mục 8) để có bộ mẫu lỗi squat.
3. Hướng dẫn cài cho Safari (nếu PM đồng ý).
4. Thử Web Share với file trên trình duyệt thật trong lần chạy thiết bị cuối (trước M6-6).

## 11. Dọn dẹp

- Đã tắt mọi `vite preview` (cổng 4173–4176) và Playwright; không có Metro hay Gradle daemon (không build Android tại máy).
- Đã gỡ worktree tạm `.cache/main-wt` (dựng bản `main` để chụp ảnh "trước"), xoá môi trường Python thử máy nghe
  (`.cache/asrvenv`, `.cache/asrt`), thư mục tải tạm `.cache/dl` và ảnh/clip tạm `.cache/web-demo/share` (bản mẫu đã chép vào
  `docs/showcase/`). Còn lại `.cache/models` (9 MB, model kiểm sha256 cho bản build web) và báo cáo JSON của Playwright
  (`.cache/web-demo`, 6 MB); cả hai đã gitignore.
- Không tải video người nào về máy trong round này. Đã xoá file nháp trong thư mục scratchpad của phiên.

Branch: `ms-viral` · PR: [vansyson1308/gym-for-everyone#6](https://github.com/vansyson1308/gym-for-everyone/pull/6) (nháp, vào
`main`, không tự merge) · Commit cuối: commit chứa round log này.
