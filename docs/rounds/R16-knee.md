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

---

## Lần 2 — 20/12/2026 (số của builder)

Phản hồi PM trên lần 1: (1) FPPA squat một chân −70…−49° / 86…89° không phải góc vẹo gối (báo cả chân tự do; squat sâu với
camera hơi chéo chủ yếu là gập gối bị chiếu); (2) bước xuống bục: nhãn PM 3 rep, app đếm 2, nghi tín hiệu trung điểm cổ
chân chỉ còn nửa biên độ; (3) squat một chân: nhãn PM 4, app đếm 4; (4) chủ dự án muốn hai bài có trong app. Builder
lần 2 làm theo thứ tự PM yêu cầu: viết luật trước, rồi code + test, gắn nhãn PM, rồi mới đo, và báo nguyên số.

### L2.1 Commit

| Commit | Nội dung |
|---|---|
| `30103df` | **Bổ sung ADR-0025 "Bổ sung R16 lần 2 (viết trước khi đo)"**, commit và push riêng (04:44 UTC) trước mọi lần chạy phân tích của lần 2: chân trụ = chân có cổ chân di chuyển ít nhất (không dùng "cổ chân cao hơn"), tín hiệu đếm trên cổ chân trụ, kiểm tra camera thẳng (z hai hông, ≤ 8°, ≥ 5 khung đứng), giới hạn độ sâu FPPA (đùi trụ chiếu ≥ 0,80), danh mục `beta`, cam kết báo nguyên số |
| `7d2966a` | Core: `stance.ts` (`StanceTracker` từng khung, `repStance` mỗi rep), điểm `stance_ankle` trong `joints`/`measures`/`sources` (engine truyền thời điểm khung cho bộ đo), `knee.ts` chỉ báo chân trụ, `frontalCheck`, giới hạn độ sâu, lý do không báo từng rep; 25 test |
| `45cf6d3` | Nội dung: `hipHeight` của hai bài = `["stance_ankle", "mid_hip"]`, danh mục `beta` (schema, kiểu TS, validate:content đếm `beta`) |
| `e465c50` | App native: `BETA_EXERCISES`, `APP_EXERCISES` (22 bài v1 rồi 2 bài beta), nhãn "Thử nghiệm" và câu về độ tin cậy ở màn chọn bài; test |
| `a181e08` | Demo web: bảng gối theo chân trụ, lý do không báo (cả hiệp và từng rep), nhãn "Thử nghiệm" ở Tập thử và Chấm video, câu thử nghiệm; test |
| `c6252f2` | `kneeLib.ts`: bảng in chân trụ, kết quả kiểm tra camera, tỉ lệ đùi chiếu nhỏ nhất, lý do bằng tiếng Việt |
| `837cf16` | Nhãn PM vào hai fixture: squat một chân `reps: 4`, bước xuống bục `reps: 3`, method "PM đếm trên video DVIDS và quỹ đạo hông thô (R16)", labeledBy "PM (R16)" (builder chỉ ghi vào) |
| `0424e56` | `knee.ts --labels`; workflow `knee-demo` thêm bước phân tích hai fixture đã commit (so với nhãn) và chạy khi đổi `knee.ts`/`stance.ts`/hai file bài |
| `07e9179` | Định dạng (prettier) |
| (commit này) | `docs/KNEE_EXERCISES.md`, mục này |

Bài cũ: không bài nào khác dùng `stance_ankle` hay `beta`; `AngleMeter` cho đúng cùng giá trị có hay không có thời điểm
khung với mọi bài không dùng `stance_ankle` (test `existing exercises are unchanged`). `eval:fixtures --split dev` trên
nhánh này và trên `42c8682` (đầu lần 2) in ra **giống hệt từng dòng** (209 dòng, `diff` rỗng).

### L2.2 Kết quả trên hai clip demo

Lệnh (tại máy, bun 1.4.4):

```bash
bun tools/fixtures/knee.ts fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json single-leg-squat \
  --labels fixtures/single-leg-squat/single-leg-squat-dvids-548723.labels.json
bun tools/fixtures/knee.ts fixtures/step-down/step-down-dvids-551038.landmarks.json step-down \
  --labels fixtures/step-down/step-down-dvids-551038.labels.json
```

CI: workflow `knee-demo` run **50583299610** (job 156080998725, commit `07e9179`, success) cho **đúng từng số** như tại
máy, cả ở bước phân tích hai fixture đã commit lẫn ở bước tải lại video (cùng sha256 `3dd6502a…5e916262` và
`8f89ffa5…2d7a44` như lần 1) và trích lại landmark trên runner.

| Clip | Nhãn PM | App đếm (lần 1) | App đếm (lần 2) |
|---|---|---|---|
| single-leg-squat-dvids-548723 (front) | 4 | 4 | **4** |
| step-down-dvids-551038 (side) | 3 | 2 | **0** |

**single-leg-squat-dvids-548723.** Kiểm tra camera: góc xoay ước lượng **69,5°** (ngưỡng 8°), 906 khung đứng tham chiếu
→ **không đạt**, nên FPPA của cả hiệp không báo: "Camera chưa thẳng trước mặt nên không đo góc lệch gối".

| Rep | Bắt đầu – kết thúc (s) | Đáy (s) | Chân trụ | FPPA chân trụ | Đùi trụ chiếu nhỏ nhất / tham chiếu | Nghiêng thân ở đáy |
|---|---|---|---|---|---|---|
| 1 | 23,12 – 25,83 | 24,99 | phải | — (Camera chưa thẳng trước mặt nên không đo góc lệch gối) | 0,72 | 26,9° |
| 2 | 27,19 – 29,30 | 28,46 | — (không xác định) | — (Camera chưa thẳng trước mặt nên không đo góc lệch gối) | — | 25,8° |
| 3 | 30,66 – 32,63 | 31,86 | phải | — (Camera chưa thẳng trước mặt nên không đo góc lệch gối) | 0,72 | 23,7° |
| 4 | 34,30 – 36,17 | 35,40 | phải | — (Camera chưa thẳng trước mặt nên không đo góc lệch gối) | 0,73 | 24,7° |

Đáy các rep (24,99; 28,46; 31,86; 35,40 s) khớp các đáy PM nêu (25,0; 28,4; 31,9; 35,4 s). Gập gối: không đo ở góc trước.

Chi tiết (in bằng script chẩn đoán tạm trong `.cache/`, đã xoá; không đổi hằng số nào):
- Biên độ dọc cổ chân trong rep (trái / phải), ngưỡng 0,05·L = 0,0152 (L = 0,304): rep 1 0,046 / 0,031; rep 2 0,043 /
  0,034 (chênh 0,009 < ngưỡng → không xác định chân trụ); rep 3 0,048 / 0,018; rep 4 0,045 / 0,019. Cổ chân trụ (phải)
  vẫn đi 0,018–0,034 trên ảnh, không gần 0 như giả định.
- Kiểm tra camera: trên 906 khung đứng, |x trái − x phải| của hai hông có trung vị 0,0341 (p10–p90 0,0298–0,0363), z trái
  − z phải trung vị 0,0910 (p10–p90 0,0752–0,1126), theo đơn vị bề rộng ảnh → 69,5°. Builder không kiểm chứng được 69,5° có
  phải góc xoay thật hay không (PM mô tả camera "hơi chéo"); z hông của MediaPipe trên clip này có thể không phản ánh góc
  xoay thật. Ghi lại, không chỉnh.
- Nếu camera đạt, giới hạn độ sâu cũng sẽ chặn FPPA ở rep 1, 3, 4 (đùi trụ chiếu 0,72–0,73 < 0,80); rep 2 không có chân trụ.
  Kết quả: lần 2 **không báo số FPPA nào** trên clip này, thay vì các số −70…89° của lần 1.

**step-down-dvids-551038.** App đếm **0** rep (nhãn PM 3). Không có rep nào nên không có số đo gối.

- Sự kiện bộ đếm: REP_PENDING 23,46 s và 24,32 s → REP_CANCELLED 26,43 s; REP_PENDING 27,63 s → REP_CANCELLED 28,90 s;
  REP_PENDING 28,90 s → REP_CANCELLED 30,53 s; REP_PENDING 33,23 s, không xong trước cuối clip.
- Nguyên nhân builder thấy: trong 22–35 s, ở 140 khung hai cổ chân cách nhau > 0,05 (chiều cao ảnh), dấu của (y cổ chân
  trái − y cổ chân phải) **đổi 25 lần**: nhìn ngang, MediaPipe đổi nhãn trái / phải của hai cổ chân qua lại trong lúc
  tập. Luật chân trụ dựa trên nhãn nên thấy cả hai "cổ chân" cùng đi nhiều, chân trụ đổi qua lại (ví dụ 23,0 s trái, 25,5 s
  phải, 28,0 s trái, 28,5 s phải), tín hiệu `hipHeight` nhảy giữa hai cổ chân và bộ đếm huỷ các rep đang chờ. Lần 2 đếm
  **tệ hơn** lần 1 (0 so với 2) trên clip này.

### L2.3 Điều builder thấy sau khi đo (không sửa, theo mục 6 của bổ sung ADR)

1. **Luật chân trụ theo nhãn cổ chân hỏng khi nhãn trái / phải bị đổi** (nhìn ngang, bước xuống bục): đây là lý do bước
   xuống bục từ 2 rep xuống 0. Hướng cho round sau (cần ADR mới, không chỉnh theo clip): xác định cổ chân trụ theo **vị trí**
   thay vì theo nhãn, ví dụ điểm cổ chân (trong hai điểm) gần nhất với vị trí neo của bàn chân trụ (bàn chân đứng yên), nên
   đổi nhãn không làm đổi chân trụ; hoặc với nhìn ngang dùng cổ chân **cao hơn** vì trong bước xuống bục chân tự do luôn ở
   dưới mặt bục.
2. **Cổ chân trụ không đứng yên trên ảnh** ở squat một chân (đi 0,018–0,034, khoảng 6–11 % chiều dài chân) nên một rep
   không phân biệt được chân trụ với ngưỡng 0,05·L.
3. **Ước lượng góc xoay từ z hai hông cho 69,5°** trên clip mà PM tả là hơi chéo. Có thể z hông của MediaPipe không dùng
   được cho mục đích này; cần một nguồn kiểm chứng (clip có góc máy biết trước) trước khi tin hay bỏ cách đo này.
4. Squat một chân: đếm 4/4 như lần 1; khoảng rep 1 nay bắt đầu ở 23,12 s (lần 1: 19,29 s), đáy các rep không đổi.

### L2.4 Test

| Lệnh | Kết quả |
|---|---|
| `bun test --timeout 60000 --preload bunpre/preload.ts packages/core packages/session content tools/content tools/fixtures tools/device fixtures example/src/content apps/web-demo/src/__tests__/knee.test.ts` | **1231 pass, 3 fail**. Ba test fail là thông báo đường dẫn lỗi schema của validate:content do sandbox chỉ có ajv 6 (cùng ba test như lần 1; CI dùng ajv 8) |
| `bun test … packages/core/src/__tests__/knee.test.ts` | 25 pass: chọn chân trụ (chân tự do nhấc lên, buông dưới bục, lật gương), không xác định chân trụ, `StanceTracker` từng khung, kiểm tra camera đạt (5°) / không đạt (12°) / không có z / không có khung đứng, giới hạn độ sâu theo rep, luật nửa đùi theo khung, đổi tín hiệu (bước xuống bục nhìn trước: 4 rep trên cổ chân trụ, 0 rep nếu dùng trung điểm cổ chân), bài cũ không đổi |
| `bun tools/fixtures/eval.ts --split dev` trên nhánh và trên `42c8682` | giống hệt (209 dòng) |
| `bun tools/content/validate.ts` | "exercises: 43 (v1 22, beta 2, hidden 19), form rules: 70 … ✓ content is valid" |
| `tsc -p tsconfig.json` (TypeScript 5 của sandbox) | không lỗi ở file đã đổi trong `packages/`, `tools/`, `apps/`; các lỗi còn lại là thiếu `@types` của React Native ở `example/` (sandbox không có `yarn install`). CI là trọng tài |

Demo web: test `ui.test.ts` cần React thật, không chạy được trong sandbox (React giả tối thiểu chỉ để chạy `knee.test.ts`
logic). Builder chưa xem giao diện bằng mắt.

### L2.5 CI

- Commit code cuối `07e9179`: knee-demo 50583299610 success (L2.2); CI 50583299628: lint, typecheck, test, build-library,
  dev-gates (mediapipe, mp-full, mp-full-apple-vision, g6) xanh khi builder đẩy commit tài liệu (các job còn lại đang chạy
  và bị thay bằng lần chạy trên commit cuối).
- Commit cuối (commit này, chỉ đổi tài liệu): số run CI / Device / knee-demo và kết quả ghi ở PR #12 và trong báo cáo gửi
  PM.

### L2.6 Chưa xong / câu hỏi cho PM

- Bước xuống bục đếm 0/3 và FPPA không báo trên squat một chân: kết quả của luật viết trước, báo nguyên. Sửa là việc của
  round sau, có ADR riêng (mục L2.3).
- Hai bài nay ở danh mục `beta`, có trong thư viện app native và demo web với nhãn "Thử nghiệm". PM quyết có giữ hiển thị
  khi bước xuống bục chưa đếm đúng trên clip demo hay không.

---

## Lần 3 — 20/12/2026 (số của builder)

Vấn đề từ lần 2: bước xuống bục (nhìn ngang) đếm **0/3** rep theo nhãn PM (lần 1: 2/3), vì bộ nhận dạng đổi nhãn trái /
phải của hai cổ chân khoảng 25 lần trong 140 khung, làm luật "cổ chân di chuyển ít nhất" (theo nhãn) đổi chân trụ qua lại.
Squat một chân đếm 4/4 và giữ nguyên. Thứ tự làm như lần 2: gộp `main`, viết luật trước, code + test, rồi mới đo, báo
nguyên số.

### L3.1 Commit

| Commit | Nội dung |
|---|---|
| `07f19da` | Gộp `main` @ `d938caa` (PR #13) vào nhánh, không xung đột |
| **`a716fe4`** | **Bổ sung ADR-0025 "Bổ sung R16 lần 3 (viết trước khi đo)"**, commit và push riêng (07:05 UTC) trước mọi lần chạy phân tích của lần 3: chân trụ bước xuống bục = cổ chân cao hơn trên ảnh từng khung (theo vị trí, không theo nhãn); tín hiệu đếm = hông trên cổ chân cao hơn (`high_ankle`, lấy trên khung thô rồi làm mượt One Euro cùng tham số engine); số đo mỗi rep dùng chuỗi hông – gối – cổ chân của cổ chân cao hơn, chọn trên toạ độ thô rồi mới làm mượt; squat một chân giữ luật lần 2; không thêm hằng số; cam kết báo nguyên số |
| **`cdc3358`** | **Sửa mục 3 của bổ sung (viết trước khi đo)**, push riêng trước khi đo: ghép gối theo tổng khoảng cách nhỏ nhất sai ở chính tư thế test tổng hợp (chân tự do buông thẳng từ hông nằm ngay trên cổ chân trụ: ghép chéo 0,38 < ghép đúng 0,39, gập gối ra 64° thay vì 75°); thay bằng **gối trụ = gối cao hơn** (từ định nghĩa bài: chân tự do duỗi thẳng, đùi trụ gập). Ghi thêm hệ quả thấy trên test tổng hợp: chân tự do lúc nghỉ cao hơn chân trụ thì tín hiệu mất phần biên độ bằng độ nhấc đó |
| `acb65d8` | Core: điểm `high_ankle` (`joints.ts`, `sources.ts`), `HighAnkleFilter` (`stance.ts`), `AngleMeter` nhận khung thô và tham số làm mượt của engine (chỉ dùng cho `high_ankle`), `engine.ts` truyền khung thô; `knee.ts`: luật `kneeReport.stance: "higherAnkle"` (`higherAnkleChain`, chuỗi chân trụ chọn từng khung rồi làm mượt), `stanceRule` trong báo cáo; `step-down.json` (`["high_ankle", "mid_hip"]`, `stance: "higherAnkle"`); schema; 10 test mới |
| `976d4fe` | Demo web và `kneeLib.ts`: cột chân trụ ghi "chân trên bục" / "cổ chân cao hơn" cho bước xuống bục; test |
| (commit này) | `docs/KNEE_EXERCISES.md`, mục này |

Bài cũ và squat một chân: không bài nào khác dùng `high_ankle` hay `stance: "higherAnkle"` (test). `AngleMeter` cho đúng
cùng giá trị khi truyền hay không truyền khung thô (khung thô lệch 0,05) và tham số làm mượt, với mọi bài không dùng
`high_ankle` (test `measures the same angles with and without the raw frame`). `eval:fixtures --split dev` trên nhánh
(`976d4fe`) và trên `main` (`d938caa`) in ra **giống hệt** (209 dòng, `diff` rỗng). Squat một chân trên fixture demo cho
**cùng kết quả JSON** như lần 2 (`8392c32`), chỉ thêm trường `stanceRule`.

### L3.2 Kết quả trên hai clip demo

Lệnh (tại máy, bun 1.4.4, commit `976d4fe`):

```bash
bun tools/fixtures/knee.ts fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json single-leg-squat \
  --labels fixtures/single-leg-squat/single-leg-squat-dvids-548723.labels.json
bun tools/fixtures/knee.ts fixtures/step-down/step-down-dvids-551038.landmarks.json step-down \
  --labels fixtures/step-down/step-down-dvids-551038.labels.json
```

| Clip | Nhãn PM | Lần 1 | Lần 2 | Lần 3 |
|---|---|---|---|---|
| single-leg-squat-dvids-548723 (front) | 4 | 4 | 4 | **4** |
| step-down-dvids-551038 (side) | 3 | 2 | 0 | **2** |

**step-down-dvids-551038** (góc máy engine chốt: side). App đếm **2** rep (nhãn PM 3).

| Rep | Bắt đầu – kết thúc (s) | Đáy (s) | Chân trụ | Gập gối chân trụ | Đùi trụ chiếu nhỏ nhất / tham chiếu | Nghiêng thân ở đáy |
|---|---|---|---|---|---|---|
| 1 | 27,09 – 29,30 | 28,30 | cổ chân cao hơn | 100,9° | 0,66 | 16,0° |
| 2 | 31,00 – 33,67 | 32,80 | cổ chân cao hơn | 120,9° | 0,78 | 15,7° |

FPPA: không báo (góc nhìn ngang). Tóm tắt: gập gối chân trụ TB 110,9° (100,9–120,9°, n = 2); nghiêng thân ở đáy TB 15,9°.

Chi tiết (script chẩn đoán tạm trong `.cache/`, đã xoá; không đổi hằng số nào):
- Trong 20–36 s, 441/452 khung thấy được cả hai cổ chân (visibility ≥ 0,3), nên `high_ankle` có giá trị ở gần như mọi khung.
- Tín hiệu `hipHeight` (đơn vị ảnh) có **ba lần hạ** rõ: xuống 0,133 ở khoảng 23,5 s, 0,137 ở 28,5 s, 0,132 ở 32,5 s (lúc
  đứng 0,28–0,29). Hai lần sau là hai rep app đếm; lần đầu là lần hạ ở 22–25 s mà lần 1 (mục 4.3) đã ghi là có thể là rep bị sót.
- Sự kiện bộ đếm: REP_PENDING 23,86 s (chu kỳ 22,29–23,72 s) → **REP_CANCELLED 25,73 s**; REP_PENDING 29,30 s (27,09–29,30
  s); REP_DONE ×2 ở 33,67 s (27,09–29,30 và 31,00–33,67 s).
- Lý do rep đầu bị bỏ (đọc từ code bộ đếm, không chỉnh): rep đầu được giữ chờ làm rep mở hiệp (ADR-0010, R11); chu kỳ kế
  tiếp bắt đầu 27,09 s, cách cuối chu kỳ đầu 3,37 s, quá giới hạn ghép cặp `max(PAIR_GAP_MS = 2000 ms, thời lượng chu kỳ
  đầu 1,43 s)`, nên chuỗi chờ hết hạn (`expireChain`) và rep đầu bị huỷ. Hiệp mở bằng rep 2 và 3 (cách nhau 1,70 s). Đây
  là luật mở hiệp chung của bộ đếm, không phải luật chân trụ.
- Gập gối 100,9° và 120,9°: lần 1 báo chân phải (chân gần) 97,3° và 120,9°. Builder không kiểm chứng được số nào đúng (không
  có số đo tham chiếu); rep 2 trùng lần 1, rep 1 khác 3,6°.

**single-leg-squat-dvids-548723**: giống hệt lần 2 (L2.2): 4 rep, đáy 24,99 / 28,46 / 31,86 / 35,40 s, camera xoay ước lượng
69,5° (906 khung đứng) → không báo FPPA; chân trụ phải / — / phải / phải; đùi trụ chiếu nhỏ nhất 0,72 / — / 0,72 / 0,73;
nghiêng thân 26,9 / 25,8 / 23,7 / 24,7°.

CI: workflow `knee-demo` run **50595650661** (job 156118977981, commit `976d4fe`, success) cho **đúng từng số** như tại
máy, cả ở bước phân tích hai fixture đã commit lẫn ở bước tải lại video (cùng sha256 `3dd6502a…5e916262` và
`8f89ffa5…2d7a44` như lần 1 và 2) và trích lại landmark trên runner.

### L3.3 Điều builder thấy sau khi đo (không sửa, theo mục 4 của bổ sung lần 3)

1. Luật theo vị trí gỡ được vấn đề đổi nhãn: bước xuống bục từ 0 lên 2 rep, tín hiệu có ba lần hạ rõ cùng độ sâu (nhãn PM là 3 rep).
2. Rep còn thiếu (rep đầu, 22,3–23,7 s) bị **luật mở hiệp** của bộ đếm bỏ (khoảng nghỉ 3,37 s giữa rep 1 và rep 2 > giới
   hạn ghép cặp 2 s), không phải do tín hiệu. Lần 1 cũng thiếu đúng rep này. Sửa (nếu PM muốn) là việc của round sau, có ADR
   riêng: luật mở hiệp là chung cho mọi bài, đổi nó ảnh hưởng mọi bài cũ.
3. Hệ quả biết trước (từ test tổng hợp, không từ clip): nếu lúc nghỉ chân tự do cao hơn chân trụ (nhấc lên, trái với định
   nghĩa bài), tín hiệu mất phần biên độ bằng độ nhấc đó.

### L3.4 Test và CI

| Lệnh | Kết quả |
|---|---|
| `bun test --timeout 60000 --preload bunpre/preload.ts packages/core packages/session content tools/content tools/fixtures tools/device fixtures example/src/content apps/web-demo/src/__tests__/knee.test.ts` | **1248 pass, 3 fail**. Ba test fail là thông báo đường dẫn lỗi schema của validate:content do sandbox chỉ có ajv 6 (cùng ba test như lần 1 và 2; CI dùng ajv 8) |
| `bun test … packages/core/src/__tests__/knee.test.ts` | 35 pass, trong đó 10 test mới của lần 3: định nghĩa hai bài (bước xuống bục `high_ankle` + `higherAnkle`, squat một chân không đổi); `higherAnkle` không phụ thuộc nhãn, chỉ "thấy" khi cả hai cổ chân thấy; chuỗi cổ chân cao hơn – gối cao hơn – hông ghép (nhìn ngang và nhìn trước, nhãn đổi từng cặp); **tín hiệu đếm giống hệt từng khung khi nhãn bị đổi** (nhìn ngang và nhìn trước, hơn ¼ số khung đổi nhãn cổ chân); **engine đếm 4/4 có và không đổi nhãn**; `high_ankle` lấy trên khung thô; gập gối / FPPA của chuỗi chân trụ giống hệt khi nhãn bị đổi, còn luật lần 2 thì sai trên cùng khung đổi nhãn; rep không có khung đủ khớp → `notVisible`; bài cũ không đổi khi có khung thô |
| `bun tools/fixtures/eval.ts --split dev` trên nhánh và trên `d938caa` | giống hệt (209 dòng) |
| `bun tools/content/validate.ts` | ✓ content is valid |
| `tsc -p tsconfig.json --noEmit` | không lỗi ở `packages/`, `tools/`, `apps/`; các lỗi còn lại là thiếu `@types` React Native ở `example/` và `src/` (sandbox không có `yarn install`). CI là trọng tài |

CI trên commit code `976d4fe` và trên commit cuối (commit này, chỉ đổi tài liệu): số run CI / Device / knee-demo và kết quả
ghi ở PR #12 và trong báo cáo gửi PM.

### L3.5 Chưa xong / câu hỏi cho PM

- Bước xuống bục 2/3: rep đầu bị luật mở hiệp bỏ (L3.3 mục 2). PM quyết có mở round sửa luật mở hiệp (ảnh hưởng mọi bài)
  hay chấp nhận.
- Builder chưa xem giao diện demo web bằng mắt (không có trình duyệt với bản build trong sandbox).
