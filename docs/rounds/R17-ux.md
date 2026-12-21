# Round R17-ux — lời nhắc an toàn bài gối thử nghiệm, máy đo holdout cho mọi phiên bản — 21/12/2026

Người làm: builder phần R17-ux. Nhánh `m1-r17-ux` từ `main` @ `9564da0`, PR #14 (draft). Builder không merge, không tự
tuyên bố nghiệm thu; PM review.

## 1. Mục tiêu round

Theo prompt R17 (từ bản review độc lập của PM sau khi gộp PR #12), trước bản phát hành đầu cho người dùng:

- **Việc A — bài gối thử nghiệm (squat một chân, bước xuống bục):**
  1. Lời nhắc an toàn trước khi tập: hiện trên màn bắt đầu bài ở app, hiện trước hiệp ở web demo, huấn luyện viên nói ở
     chỗ app có nói câu bắt đầu; dùng cơ chế an toàn/câu nhắc có sẵn, không thêm cơ chế engine; tiếng Việt ngắn, có
     tiếng Anh; không bao giờ bị random bỏ.
  2. Bỏ dòng `knee.context.nak20` khỏi báo cáo gối của app/web (giữ trích dẫn trong `docs/KNEE_EXERCISES.md`); không bao
     giờ hiện số công bố khi FPPA bị giữ lại. Giữ dòng MDC (~9°) và câu miễn trừ.
  3. Xoá chú thích thừa `/** See ExerciseDef.kneeReport. */` trong `packages/core/src/exercise.ts`. Không đổi logic đo,
     ngưỡng, bộ theo dõi chân trụ.
  4. Test.
- **Việc B — máy đo holdout:** bỏ chỗ gắn cứng v3 và `PM-QC-R14`; input `holdout_version` (`^v[0-9]+$`), đường dẫn theo
  phiên bản, tiêu đề báo cáo ghi phiên bản, token xác nhận vẫn bắt buộc và chặt như cũ; ngưỡng M1 giữ nguyên; v3 vẫn chạy;
  test; cập nhật `docs/TESTING.md`. Không chạy workflow holdout.

## 2. Đã làm

| Commit | Nội dung |
|---|---|
| `807a228` | `content/coach/session/start-safety.json`: một câu an toàn trước khi tập cho mỗi bài (vi + en). `validate:content` (`checkStartSafety` trong `tools/content/validateContent.ts`, gọi từ `validate.ts`): mọi bài `beta` phải có câu; báo lỗi id lạ, thiếu ngôn ngữ, câu tiếng Việt dài hơn 20 từ. 2 test |
| `4302437` | App: `START_SAFETY`, `startSafety(def)` trong `example/src/content/exercises.ts`; màn chọn bài (`CameraDemoScreen.tsx`) hiện khung "An toàn trước khi tập" với câu của bài, trước ghi chú thử nghiệm và nút bắt đầu; chuỗi `exercise.safetyTitle` vi/en; 1 test |
| `acfd07c` | Web: `START_SAFETY`, `startSafetyLine` (`lib/content.ts`); component `StartSafety` hiện ở màn chọn bài, màn đặt máy và màn kiểm tra tư thế (nên cả đường "một chạm từ trang chủ", bỏ màn đặt máy, vẫn thấy); huấn luyện viên nói câu này khi buổi tập bắt đầu, ưu tiên `safety` (`startSafetyUtterance`, `VoiceController.startSafety`), mỗi câu một clip `safety.start.<id>.<n>`, phần nào cũng `role: 'number'` nên không bị bỏ như cụm phụ của số đếm; `clipTexts` thêm các clip này cho gói giọng (`tools/voice/clips.ts`); 1 test mới + mở rộng test danh sách clip |
| `69142e9` | `KneeReport.tsx`: bỏ dòng Nakagawa 2020 (khoá `knee.context.nak20` xoá khỏi cả vi và en); `showKneeContext` chỉ cho hiện số công bố (Herrington 2014) khi bộ tập có cột FPPA (không bị giữ lại cả bộ, có ít nhất một rep có FPPA). `docs/KNEE_EXERCISES.md` ghi lý do và phần lời nhắc an toàn. Test |
| `81647f9` | Xoá chú thích thừa trước kiểu `KneeStanceRule` trong `packages/core/src/exercise.ts` (không đổi mã) |
| `b7fa970` | Máy đo holdout: `holdout.yml` thêm input `holdout_version`, `qc_round`; job `check` kiểm `qc_round` theo `^R[0-9]+$`, `confirm` phải đúng `PM-QC-<qc_round>`, `holdout_version` theo `^v[0-9]+$`. `holdout-fetch.sh <ref> <thư mục> <phiên bản>` kiểm phiên bản trước khi tải và lấy `tools/fixtures/manifest.holdout-<v>.yaml`, `holdout/<v>/labels`. `holdout.ts`: `checkHoldoutVersion`, `holdoutPaths`, `merge <thư mục> <phiên bản>`. `holdoutReport.ts`: đối số phiên bản, `reportHeader` ("# Máy đo holdout <v>", dòng "Bộ holdout"), phần mô phỏng ghi phiên bản. Ngưỡng không đổi. Test |
| `c29a06d` | Câu của bước xuống bục chia thành ba câu ngắn: lần tạo giọng đầu (voice-packs run 50702824761), cổng nghe nhận sai câu dài ở cả 6 lần (`vịn` → `viện`, `bục` → `bụng`/`mục`) |
| `5f1780e` | Gói giọng: thêm 5 clip `safety.start.<id>.<n>` (VieNeu-TTS qua cổng nghe, voice-packs run 50705801582, chạy tay trên nhánh này với `redo=safety.start.step-down.1`); cả 5 clip khớp câu (nghe lại bằng faster-whisper). Chỉ lấy 5 clip mới và mục manifest của chúng; các clip cũ giữ nguyên |
| `3ad9326` | `docs/TESTING.md` (tiếng Việt): input mới, cách chạy v3/v4, diễn tập chạy với `holdout_version=v3` |

Câu an toàn (một nguồn cho app và web):

| Bài | Tiếng Việt | Tiếng Anh |
|---|---|---|
| Squat một chân | Đứng cạnh tường hoặc ghế chắc để vịn. Gối đau thì dừng lại. | Stand next to a wall or sturdy chair to hold on to. Stop if your knee hurts. |
| Bước xuống bục | Dùng bục thấp. Đứng cạnh tường hoặc ghế chắc để vịn. Gối đau thì dừng lại. | Use a low step. Stand next to a wall or sturdy chair to hold on to. Stop if your knee hurts. |

Không đổi: logic đếm/lỗi form của engine, cổng, ngưỡng, logic đo gối, bộ theo dõi chân trụ, ngưỡng M1 của báo cáo holdout.
Không thêm dữ liệu, không đọc nhánh `data/holdout-*`, không chạy workflow holdout, không chạy Test Lab.

## 3. Trạng thái các việc của prompt

| Việc | Trạng thái | Bằng chứng |
|---|---|---|
| A1. Lời nhắc an toàn, app | XONG (chưa xem bằng mắt) | `example/src/content/__tests__/exercises.test.ts` "shows a pre-start safety line for both beta exercises…"; app native chưa có giọng nói (không có TTS trong `example/`), nên chỉ hiện chữ |
| A1. Lời nhắc an toàn, web (hiện + nói) | XONG, xem mục 5 về gói giọng | `apps/web-demo/src/__tests__/knee.test.ts`, `ui.test.ts`; clip giọng do workflow `voice-packs` của PR này tạo |
| A2. Bỏ Nakagawa, không hiện số công bố khi FPPA bị giữ | XONG | `knee.test.ts`: `showKneeContext` sai khi FPPA bị giữ cả bộ, khi không rep nào có FPPA, khi nhìn ngang, khi là bước xuống bục; không còn chuỗi `nak20` hay "4,81" |
| A3. Chú thích thừa | XONG | `81647f9` |
| A4. Test | XONG | mục 4 |
| B. Máy đo holdout mọi phiên bản | XONG, chưa chạy (đúng prompt) | `tools/device/__tests__/holdout.test.ts`: 16 pass |
| B. Tài liệu | XONG | `docs/TESTING.md` |

## 4. Số liệu đo được (số của builder)

| Lệnh | Kết quả |
|---|---|
| `bun test --preload <preload> tools/content/__tests__/validateContent.test.ts -t "pre-start"` | 2 pass (ajv giả trong preload, chỉ để chạy phần mới) |
| `bun test --preload <preload> example/src/content example/src/i18n` | 13 pass |
| `bun test --preload <preload> apps/web-demo/src/__tests__/knee.test.ts apps/web-demo/src/__tests__/ui.test.ts` | 23 pass |
| `bun test --preload <preload> tools/device/__tests__/holdout.test.ts` | 16 pass |
| `bun test --timeout 60000 --preload <preload> apps/web-demo/src example/src tools/device tools/voice packages/session` | 420 pass, 1 fail trước khi có gói giọng mới: `voice pack > has every clip` (thiếu các clip `safety.start.*`, đúng như dự kiến) |

Sandbox không có `yarn install` (mạng npm bị chặn): test chạy bằng bun; React và ajv ở đây là bản giả trong preload tạm
ngoài repo, chỉ để chạy test logic. Typecheck, lint, Playwright và test đầy đủ do CI.

## 5. CI

- voice-packs: run 50702824761 (PR, câu cũ; bước xuống bục câu 1 không khớp), run 50705801582 (chạy tay, 5/5 clip khớp).
  Lần chạy tay tự commit gói lên nhánh dưới tên bot; builder thay commit đó bằng `5f1780e` (tác giả chủ repo) chỉ chứa 5
  clip mới, rồi push đè lên commit bot.
- CI và Device trên commit cuối: xem các check của PR #14 (round log này commit trước khi CI chạy xong).

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không. Theo luật vàng, anh Sơn chỉ cài APK ở M6-6.

## 7. Quyết định & ADR mới

- Không ADR mới. Lời nhắc an toàn trước khi tập là nội dung (một tệp JSON mới cạnh `flow.json`, `lines.json`), không phải
  cơ chế engine. Ở web, câu được nói qua hàng đợi giọng có sẵn với ưu tiên `safety` (như lời an toàn khi sai form nguy
  hiểm), không qua engine.
- Câu được chia mỗi câu một clip vì test gói giọng giới hạn mỗi clip dưới 4 s.
- Token xác nhận: PM nhập `qc_round` (vd. `R17`) và `confirm` đúng `PM-QC-R17`; sai một ký tự là dừng ở job `check`,
  như với `PM-QC-R14` trước đây.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

- Web: câu an toàn được nói khi gói giọng đã tải xong (sau chạm "Bắt đầu"); nếu tắt tiếng hoặc giao diện tiếng Anh thì chỉ
  hiện chữ (gói giọng chỉ có tiếng Việt). Câu nói ưu tiên `safety` nên nếu đến lúc đếm ngược đã bắt đầu, nó dừng tiếng
  đếm ngược đang phát.
- App native chưa có giọng nói, nên câu chỉ hiện trên màn chọn bài. Khi app có huấn luyện viên nói (M3), cần nối câu này
  vào câu bắt đầu.
- Diễn tập holdout (`data/rehearsal`) dùng đường dẫn v3: chạy với `holdout_version=v3`. Builder không mở nhánh đó; điều
  này suy ra từ việc máy đo trước R17 chỉ lấy đường dẫn v3.

## 9. License mới đăng ký

Không có. Clip giọng mới do VieNeu-TTS của workflow `voice-packs` tạo, cùng nguồn với gói hiện có.

## 10. Đề xuất round tiếp theo

- Lần chạy giọng 50705801582 cũng tạo lại `flow.restStart` (bản đang dùng bị máy nghe thành "Nghỉ chút thời điểm nhé",
  bản mới khớp), `num.2`, `num.7` (vẫn chưa khớp). Builder không đưa vào vì ngoài phạm vi; PM có thể chạy lại
  `voice-packs` với `redo=flow.restStart` nếu muốn thay.

- PM xem câu an toàn tiếng Việt và nghe 5 clip mới trên trang nghe giọng (`voice.html`, nhóm "Lời an toàn").

## 11. Dọn dẹp

- Không chạy Metro, Gradle hay server. Thư mục tạm của builder ngoài repo (`/home/claude/r17-deps`) xoá khi xong.

Branch: `m1-r17-ux` · PR: #14 · Commit cuối: commit chứa round log này
