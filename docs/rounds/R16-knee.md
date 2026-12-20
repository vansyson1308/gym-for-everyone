# Round R16-knee — bài gối một chân (squat một chân, bước xuống bục) — 20/12/2026

Người làm: builder phần bài gối của R16. Nhánh `m1-r16-knee` từ `main` @ `b69cf68`, PR #12 (draft). Mọi số ở đây là
**số của builder**; PM/QC đo lại và gắn nhãn rep. Builder không tự tuyên bố nghiệm thu.

## 1. Mục tiêu round

Theo prompt R16 (phần bài gối):

1. ADR-0025 viết và commit trước khi đo.
2. Hai bài `single-leg-squat`, `step-down` (schema hợp lệ, đếm bằng bộ đếm v2 có sẵn, không thêm cơ chế đếm).
3. Hàm TS thuần: FPPA từng khung, đỉnh mỗi rep theo chân, chênh trái – phải, gập gối lớn nhất, nghiêng thân ở đáy; test
   bằng khung tổng hợp có hình học biết trước.
4. Demo web: hai bài có trong danh sách; tổng kết hiệp có số đo mỗi rep, an toàn trước, câu miễn trừ, ghi chú "dưới 9° là
   trong sai số".
5. Hai clip DVIDS public domain → workflow `knee-demo` trên runner → fixture toạ độ khớp (split `demo`, nhãn để PM).
6. Tài liệu `docs/KNEE_EXERCISES.md` và round log này.

## 2. Đã làm

| Commit | Nội dung |
|---|---|
| `6fe1de1` | **ADR-0025** (commit trước mọi lần đo): phạm vi, đếm rep bằng bộ đếm v2, định nghĩa FPPA / gập gối / nghiêng thân, báo gì và không báo gì, bảng bằng chứng có DOI, quy tắc không chỉnh hằng số theo clip demo |
| `4db7b15` | `packages/core/src/knee.ts` (`fppaDeg`, `kneeFlexionDeg`, `trunkLeanDeg`, `smoothSeries`, `kneeSeries`, `analyzeKneeSet`, `KneeRecorder`); `ExerciseDef.kneeReport` và dụng cụ `step` (kiểu TS + schema); 15 test |
| `379a599` | `content/exercises/single-leg-squat.json`, `step-down.json` (catalog `hidden`, `formRules` rỗng, `kneeReport.fppa: true`); test validate:content |
| `cd78488` | Split `demo` (`tools/fixtures/evalLib.ts`): `loadClips` bỏ qua trừ khi gọi `includeDemo`; `SPLITS` (split được chấm) không đổi; test fixture chấp nhận `demo` |
| `68a22b1` | `tools/fixtures/kneeLib.ts`, `knee.ts` (bảng + vết hông 5 Hz), `knee_demo.py`, `extract.py` tách hàm `extract_frames` / `fixture_doc` (hành vi không đổi), workflow `.github/workflows/knee-demo.yml`; 4 test |
| `ad9cf64` | Demo web: hai bài trong `EXERCISE_IDS` (Tập thử, Chấm video), avatar tư thế bắt đầu tự vẽ cho hai bài, `Runner.knee()`, `GuidedRun.snapshot().lastKnee`, `VideoResult.knee`, component `KneeReport` (màn nghỉ, tổng kết buổi, Chấm video), chuỗi vi/en; 5 test |
| `8f0ebfb` | `knee_demo.py`: trang DVIDS từ chối thì in lý do (mã HTTP, có trang kiểm tra bot hay không) và dừng, không đổi user agent hay đi đường khác; nhận URL mp4 đã đăng ký trong manifest |
| `95a723c` | Sửa typecheck (`SPLIT_TITLE` thiếu `demo`) và lint (prettier 3.9.5 của CI xếp kiểu union khác bản 3.8.1 của builder) |
| `bdd8c0b` | Hai fixture landmark (giải mã từ log run 50572330035), nhãn `reps: null` "PM gắn nhãn", hai mục manifest (`split: demo`) |
| `53163ef` | `NOTICE`, `docs/ASSET_LICENSES.md` (dòng code athletics-tracking + hai dòng video), `docs/KNEE_EXERCISES.md`, trang Nguồn của demo web |

Không đổi hành vi, cổng hay ngưỡng của bài cũ. Thay đổi ở code chung chỉ là thêm: trường tuỳ chọn `kneeReport`, giá trị
`step` của dụng cụ, `KneeRecorder` chỉ chạy khi bài có `kneeReport`. Test `keeps knee reports off the existing exercises`
và `has no knee report for the other exercises` giữ điều đó; `eval:fixtures --split dev` vẫn in đúng bảng như cũ (split
`demo` không vào).

## 3. Trạng thái các việc của prompt

| Việc | Trạng thái | Bằng chứng |
|---|---|---|
| 1. ADR trước khi đo | XONG | `6fe1de1` trước lần chạy knee-demo đầu tiên (run 50571805986, commit `68a22b1`) |
| 2. Hai bài trong content | XONG | `bun tools/content/validate.ts`: "exercises: 43 (v1 22, hidden 21), form rules: 70 … ✓ content is valid"; CI `test` (gồm `yarn validate:content`) xanh trên `95a723c` |
| 3. Hàm core + test hình học | XONG | `packages/core/src/__tests__/knee.test.ts`: 15 pass |
| 4. Demo web | XONG (chưa xem bằng mắt) | `apps/web-demo/src/__tests__/knee.test.ts`: 5 pass; Playwright và ảnh chụp màn hình do CI `web-demo` chạy; builder không mở được trình duyệt với bản build |
| 5. Clip demo + workflow + fixture | XONG, nhãn rep chờ PM | run 50572330035 / job 156046902731 (bảng, vết hông 5 Hz, sha256); fixture `bdd8c0b` |
| 6. Tài liệu | XONG | `docs/KNEE_EXERCISES.md`, file này |
| Avatar chuyển động riêng | KHÔNG LÀM | app chưa có motion clip theo bài (`content/motion/` trống); chỉ thêm tư thế bắt đầu tự vẽ (`apps/web-demo/src/lib/poses.ts`) |

## 4. Số liệu đo được (số của builder)

### 4.1 Test

| Lệnh | Kết quả |
|---|---|
| `bun test --timeout 60000 --preload bunpre/preload.ts packages/core packages/session content fixtures tools/device` | 1214 pass, 3 fail. Ba test fail là thông báo lỗi schema của validate:content, do sandbox chỉ có ajv 6 (đường dẫn lỗi dạng `.kneeReport`, ajv 8 của CI là `/kneeReport`); hai trong ba fail giống hệt trên `main`. CI `test` xanh trên `95a723c` (ajv 8) |
| `bun test … packages/core/src/__tests__/knee.test.ts tools/fixtures/__tests__/knee.test.ts apps/web-demo/src/__tests__/knee.test.ts` | 24 pass, 0 fail |
| `bun test … tools/device/__tests__/replay` | 22 pass (cần `--timeout 60000`; mặc định 5 s của bun làm một test dài hết giờ) |
| `tsc -p` cấu hình tạm chỉ gồm `packages/core/src` (không có `@types` khác trong sandbox) | 0 lỗi; typecheck đầy đủ do CI |

Sandbox không có `yarn install` (mạng npm bị chặn): test chạy bằng bun, React ở demo web là bản giả tối thiểu trong
`node_modules/` tạm (đã xoá) chỉ để chạy test logic; CI là trọng tài.

### 4.2 Hai clip demo (workflow `knee-demo`, run 50572330035, job 156046902731, commit `95a723c`)

Lần chạy đầu (run 50571805986, commit `68a22b1`): trang DVIDS trả **HTTP 403** cho user agent của pipeline; builder không
đổi user agent. Lần chạy thứ hai, cùng user agent, trang trả HTML bình thường; không biết lý do 403 lần đầu.

| Clip | URL mp4 (đọc từ HTML trang) | sha256 | Khung | fps | Khung có người |
|---|---|---|---|---|---|
| single-leg-squat-dvids-548723 | `…/video/1708/DOD_104811545/DOD_104811545-1024x576-1769k.mp4` | `3dd6502a…5e916262` | 1189 | 29,97 | 1169 |
| step-down-dvids-551038 | `…/video/1709/DOD_104836141/DOD_104836141-1024x576-1769k.mp4` | `8f89ffa5…2d7a44` | 1052 | 29,97 | 1037 |

Builder chạy lại phân tích tại máy trên fixture đã giải mã (`bun tools/fixtures/knee.ts <fixture> <bài>`): ra **đúng từng
số** như log runner. Lần chạy thứ ba (run 50572844942, job 156048521890, commit `53163ef`, lần này lấy URL mp4 từ manifest,
không đọc trang): cùng sha256, và landmark giải mã từ log **trùng từng byte** với fixture đã commit (`cmp`), cùng số rep.

**single-leg-squat-dvids-548723** (góc máy engine chốt: front). App đếm **4** rep.

| Rep | Bắt đầu – kết thúc (s) | Đáy (s) | FPPA trái | FPPA phải | Chênh | Nghiêng thân ở đáy |
|---|---|---|---|---|---|---|
| 1 | 19,29 – 25,79 | 24,99 | −70,3° | 85,9° | 156,2° | 26,9° |
| 2 | 27,19 – 29,26 | 28,46 | −70,2° | 86,0° | 156,2° | 25,8° |
| 3 | 30,73 – 32,63 | 31,86 | −49,5° | 87,4° | 136,9° | 23,7° |
| 4 | 34,33 – 36,17 | 35,40 | −60,2° | 88,6° | 148,8° | 24,7° |

**step-down-dvids-551038** (góc máy engine chốt: side, chân gần camera: phải). App đếm **2** rep.

| Rep | Bắt đầu – kết thúc (s) | Đáy (s) | Gập gối trái | Gập gối phải (chân gần) | Nghiêng thân ở đáy |
|---|---|---|---|---|---|
| 1 | 27,09 – 29,33 | 28,30 | 84,2° | 97,3° | 16,0° |
| 2 | 31,03 – 33,67 | 32,80 | 96,8° | 120,9° | 15,7° |

Vết dọc thô của trung điểm hông ở 5 Hz (số trần) nằm trong log job 156046902731 và trong Summary của run, giữa
`BEGIN HIP TRACE` / `END HIP TRACE`, để PM đếm rep độc lập. Nhãn (`reps`) để `null`.

### 4.3 Điều builder thấy sau khi đo (không sửa, theo quy tắc của ADR-0025)

ADR-0025 viết trước rằng các hằng số không chỉnh theo hai clip demo, và sửa (nếu có) là việc của round sau với ADR riêng.
Builder không sửa gì sau khi thấy các số trên. Ghi lại để PM quyết:

1. **FPPA trên clip squat một chân không dùng được như một số đo vẹo gối.** Độ lớn 50–89°, xa mọi số công bố (8–17°).
   Xem từng khung ở đáy rep 1 (24,99 s, toạ độ đã nhân tỉ lệ ảnh): cổ chân **phải** gần như đứng yên ở độ cao của bục
   (y 0,675 → 0,693) nên chân phải là chân trụ; gối phải nằm lệch 0,105 về phía hông trái, đùi phải chiếu còn 0,77 lần
   lúc đứng (qua cổng 0,5). Chân trái là chân tự do (visibility gối 0,34, cẳng chân chiếu còn 0,055). Như vậy:
   - FPPA của **chân tự do** được báo như một số đo (−70°), dù chân đó không chịu lực: thiết kế "mỗi chân" của ADR chưa
     phân biệt chân trụ.
   - FPPA của **chân trụ** +86°: squat sâu một chân trên bục, cầm tạ, gối đưa ra trước nhiều; cổng đùi 0,5 không bắt được.
   Đề xuất cho round sau (cần ADR mới): chỉ báo FPPA của chân trụ (chân có cổ chân ít di chuyển nhất trong rep), và một
   cổng hợp lý cho góc chiếu khi gối gập sâu, hoặc chỉ báo FPPA cho squat một chân nông như trong các nghiên cứu.
   Hiện bản demo web sẽ hiện các số này nếu ai đó chấm clip này: PM quyết có tạm ẩn FPPA hay không.
2. **Đếm rep.** Squat một chân: app đếm 4. Bước xuống bục: app đếm 2; vết hông có một lần hạ sâu tương tự ở khoảng
   22–25 s, trước rep đầu tiên app đếm (ngay sau lúc người tập bước lên bục), nên có thể app bỏ sót một rep ở đầu hiệp.
   Đây là ghi chú để PM xem, không phải nhãn.
3. **Gập gối bước xuống bục** 97–121° ở chân gần camera (phải). Builder không biết chân phải là chân trụ hay chân tự do ở
   clip này (cùng vấn đề chân trụ như mục 1).

## 5. CI

| Run | Commit | Kết quả |
|---|---|---|
| knee-demo 50571805986 | `68a22b1` | failure: trang DVIDS trả 403 (mục 4.2) |
| CI 50571805866 | `68a22b1` | lint đỏ (prettier 3.9.5), typecheck đỏ (`SPLIT_TITLE`); bị huỷ khi push tiếp |
| knee-demo 50572330035 | `95a723c` | **success**, job 156046902731 |
| CI 50572330032 | `95a723c` | lint, typecheck, test, build-library, dev-gates g6 xanh; các job còn lại bị huỷ khi push `53163ef` (concurrency) |
| knee-demo 50572844942 | `53163ef` | success, job 156048521890 (URL từ manifest, landmark trùng byte) |
| CI / Device trên commit cuối | xem PR #12 | builder theo dõi sau khi push round log |

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có (luật: chỉ cài APK một lần ở M6-6). Hai bài chưa vào APK native.

## 7. Quyết định & ADR mới

- ADR-0025 (đề xuất): bài gối một chân, số đo FPPA / gập gối mỗi rep, split `demo`.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

- Mục 4.3: FPPA chân tự do và FPPA ở squat một chân sâu. Câu hỏi: tạm ẩn FPPA trong demo web tới khi có ADR về chân trụ?
- Hai bài ở catalog `hidden`: có đưa vào danh sách v1 của app native (cần sửa `docs/EXERCISE_CATALOG.md`) không?
- Tín hiệu đếm (trung điểm cổ chân) chỉ nhạy một nửa khi chân tự do đi theo hông; rep nông (hông hạ < 10 % chiều dài chân)
  có thể không được đếm.
- Trên ảnh lật gương, nhãn trái / phải của MediaPipe có thể đổi chỗ; bảng ghi "trái / phải" theo nhãn của bộ nhận dạng.
- Builder chưa xem giao diện demo web bằng mắt (không có trình duyệt với bản build trong sandbox).
- Trang DVIDS từng trả 403 một lần; workflow giờ dùng URL mp4 đã đăng ký trong manifest (không cần đọc trang nữa).
- Bộ lọc `paths` của `pull_request` xét cả diff của PR, nên `knee-demo` chạy lại ở mỗi lần push vào PR này (tải lại hai
  video, cách nhau ≥ 30 s). Nếu PM muốn tránh, có thể chỉ để `workflow_dispatch` sau khi gộp.

## 9. License mới đăng ký

- Code: athletics-tracking (MIT), chỉ ý tưởng và số liệu tài liệu, viết lại bằng TypeScript (`NOTICE`,
  `docs/ASSET_LICENSES.md`).
- Video: DVIDS 548723 và 551038, public domain, Capt. Matthew Holfinger, U.S. Marine Corps Training and Education Command
  (`docs/ASSET_LICENSES.md`, `tools/fixtures/manifest.yaml`). Không commit video.

## 10. Đề xuất round tiếp theo

1. ADR chân trụ cho FPPA và gập gối (mục 4.3), đo lại trên hai clip demo sau khi PM gắn nhãn.
2. Nếu PM thấy app bỏ sót rep đầu hiệp ở bước xuống bục, chẩn đoán theo cửa mở hiệp (ADR-0010) trước khi sửa.

## 11. Dọn dẹp

- Không có tiến trình nền nào được builder khởi động còn chạy.
- Đã xoá `node_modules/` tạm (liên kết ajv và React giả), `.cache/` tạm (log job, cấu hình tsc tạm, file tổng hợp).
- Video chỉ nằm trên runner và bị xoá trong workflow (bước Clean up); sandbox không tải video nào.

Branch: `m1-r16-knee` · PR: https://github.com/vansyson1308/gym-for-everyone/pull/12 · Commit cuối: xem PR
