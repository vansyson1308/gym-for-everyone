# ADR-0025: Bài gối một chân (squat một chân, bước xuống bục) và số đo FPPA / gập gối mỗi rep

- Trạng thái: **Đề xuất** (R16, phần bài gối). Toàn bộ ADR này viết và commit **trước khi đo** trên bất kỳ clip nào; số đo
  của builder nằm ở `docs/rounds/R16-knee.md`, nhãn rep của clip demo do PM gắn.
- Liên quan: ADR-0004 (bộ đếm v2, tín hiệu theo góc máy), ADR-0010 (bằng chứng mở hiệp), ADR-0011 (đơn vị cơ thể),
  `docs/FAULT_TAXONOMY.md`, CLAUDE.md luật 3 (license), 4 (không mặt người), 6 (an toàn trước), 7 (logic trong TS core).
- Nguồn thiết kế: repo `vansyson1308/athletics-tracking` (MIT, PR #9, quyết định D-053): `docs/KNEE_EXERCISE.md`,
  `backend/athletics/exercise.py`, `backend/athletics/knee_exercise_rules.py`. Chỉ lấy ý tưởng và số liệu tài liệu; code
  TypeScript viết lại, không dán code Python. Ghi công trong `NOTICE`.
- Code: `packages/core/src/knee.ts`, `content/exercises/single-leg-squat.json`, `content/exercises/step-down.json`,
  `apps/web-demo/src/components/KneeReport.tsx`, `tools/fixtures/knee.ts`, `tools/fixtures/knee_demo.py`,
  `.github/workflows/knee-demo.yml`.

## Bối cảnh

App đã có squat và lunge nhưng chỉ đếm rep và chấm vài lỗi form. Chủ dự án muốn có bài gối một chân như trong phục hồi
gối và tập sức mạnh: **squat một chân** và **bước xuống bục** (step-down), với một số đo gối mỗi rep:

- nhìn trước: **FPPA** (frontal plane projection angle), góc lệch của gối so với đường hông – cổ chân trên ảnh;
- nhìn ngang: **gập gối** lớn nhất mỗi rep.

Repo athletics-tracking đã làm việc này cho video chạy offline (RTMPose) và đã tra tài liệu (Undermind, 19/12/2026). Câu
hỏi của ADR: đưa vào app thế nào mà không thêm cơ chế đếm mới, không đổi hành vi bài cũ, và không nói quá những gì một
camera 2D đo được.

## Phạm vi

Có trong R16 (phần bài gối):

1. Hai định nghĩa bài mới trong `content/exercises/` (catalog `hidden`: chưa vào thư viện 22 bài v1 của app native, vì
   danh sách v1 theo `docs/EXERCISE_CATALOG.md`; đưa vào v1 hay không là quyết định của PM).
2. Hàm thuần trong `packages/core/src/knee.ts`: FPPA từng khung, gập gối từng khung, nghiêng thân, đỉnh mỗi rep, chênh
   trái – phải, tóm tắt hiệp.
3. Bản demo web: hai bài có trong danh sách chọn bài (Tập thử và Chấm video); tổng kết hiệp có bảng số đo gối mỗi rep,
   lời nhắc an toàn trước, rồi câu miễn trừ và ghi chú sai số.
4. Hai clip demo công khai (DVIDS, public domain) → fixture toạ độ khớp, split `demo`, nhãn rep để PM gắn.

Không có trong R16: luật form mới cho hai bài, giọng HLV mới, avatar chuyển động riêng (app chưa có motion clip theo bài,
`content/motion/` còn trống), đưa vào APK native.

## Đếm rep: dùng lại bộ đếm v2, không thêm cơ chế

Không có cơ chế đếm mới. Hai bài dùng đúng bộ đếm v2 (ADR-0004), cổng tư thế `standingUpright` và phép đo `height` đã có
(squat nhìn trước đã dùng `hipHeight`):

- Tín hiệu đếm **cả hai góc máy**: `hipHeight` = khoảng cách dọc từ trung điểm hai cổ chân lên trung điểm hai hông,
  `scale: rest` (tỉ lệ so với lúc đứng nghỉ, không phụ thuộc khoảng cách tới máy), chiều `decrease`.
- Lý do chọn trung điểm hai cổ chân chứ không chọn một chân: trong bài một chân, app không biết chân nào là chân trụ. Đo
  góc gối với `side: min` (gối gập hơn) hỏng khi chân tự do co gối ra sau (gối đó gập sẵn ~90°); `side: max` hỏng khi
  chân tự do buông thẳng. Với trung điểm cổ chân, khi hông hạ một đoạn d:
  - chân tự do buông thẳng theo hông (bước xuống bục, squat một chân trên bục): tín hiệu giảm d/2;
  - chân tự do co ra sau, cổ chân đi theo hông: tín hiệu giảm d/2;
  - chân tự do đưa ra trước và nâng lên: tín hiệu giảm hơn d.
  Nên tín hiệu luôn giảm ít nhất một nửa độ hạ hông, ở mọi cách giữ chân tự do.
- `minAmplitude` = **0,06** (tỉ lệ so với lúc nghỉ). Cách tính, không dùng dữ liệu: athletics coi một lần hông hạ ít nhất
  10 % chiều dài chân là một rep (`MIN_DEPTH`); với độ nhạy tệ nhất một nửa, tín hiệu giảm 5 % chiều dài chân; lúc nghỉ
  tín hiệu bằng 0,75–1 chiều dài chân, nên 0,05 / 0,85 ≈ 0,06.
- `rom` của tín hiệu: `start` 1, `target` **0,8** (hông thấp hơn lúc đứng khoảng 20 % chiều dài chân, mức điển hình của hai
  bài này), `minPct` **0**. `target` chỉ để bộ đếm co giãn bằng chứng độ sâu (ADR-0010) và giới hạn nhiễu
  (`NOISE_ROM_LIMIT`). `minPct` 0 để **không rep nào bị đánh dấu thiếu biên độ**: không có "độ sâu đúng" được kiểm chứng
  cho hai bài này (Iiz26).
- `tempo.minRepMs` 600 (athletics `MIN_REP_S` = 0,6 s). `maxHipDrift` 0,5 và `peakLimits` thân nghiêng ≤ 75° như squat
  (bước đi và cúi nhặt đồ không phải rep).
- Không đặt `start` (tư thế bắt đầu theo đơn vị cơ thể, ADR-0011): ngưỡng của squat chọn từ dữ liệu squat hai chân; chưa
  có dữ liệu bài một chân để chọn.
- Góc máy: squat một chân `front` (đo FPPA) và `altViews: side`; bước xuống bục `side` (đo gập gối) và `altViews: front`.
- `formRules` rỗng: không có lỗi form nào của hai bài có ngưỡng được kiểm chứng trên camera 2D (bảng Bằng chứng), nên
  không chấm, không trừ điểm, không nói lời sửa. Không thêm cue vào `_cues.json`.

Không đổi gì ở bộ đếm, cổng, ngưỡng hay định nghĩa của bài cũ. `ExerciseDef` có thêm một trường tuỳ chọn `kneeReport`
(xem dưới); bài cũ không có trường này nên chạy y như trước (có test).

## Định nghĩa số đo

Toạ độ ảnh có tỉ lệ đúng (x nhân với rộng / cao, như `resolvePoint`), y hướng xuống. Khớp có visibility < 0,3 (bằng
`postureGate.minVisibility` của hai bài, cũng là `KP_THR` của athletics) bị coi là thiếu. Toạ độ được làm mượt trước khi
tính góc: trung bình trượt **±80 ms** quanh mỗi khung (cửa sổ 160 ms, điểm không đầu tiên của đáp ứng tần số ở 6,25 Hz,
tương đương bộ lọc 6 Hz mà athletics dùng cho động tác chậm, theo Winter), không trễ pha vì cửa sổ đối xứng.

- **Gập gối** (một chân): 180° − góc hông – gối – cổ chân. 0° = chân thẳng. Chỉ báo từ góc **nhìn ngang**.
- **FPPA** (một chân): độ lớn 180° − góc hông – gối – cổ chân trên ảnh nhìn trước; dấu **+** khi gối nằm phía trong đường
  hông → cổ chân (cùng phía với hông bên kia: gối đổ vào trong), **−** khi ở phía ngoài. Dấu không đổi khi ảnh bị lật
  gương vì nó so với hông bên kia, không so với trục x.
- **Cổng đùi chiếu ngắn**: ở mỗi khung, nếu chiều dài đùi trên ảnh (hông → gối) < **0,5** lần chiều dài đùi tham chiếu
  (phân vị 90 % của chiều dài đùi trên ảnh trong cả hiệp, ≈ lúc đứng), FPPA của chân đó ở khung đó bị bỏ: đùi đang chĩa vào
  camera và góc chiếu không còn nghĩa là vẹo gối.
- **FPPA chỉ cho bài một chân** (trường `kneeReport.fppa: true`). Squat hai chân không có FPPA (lần chạy demo đầu của
  athletics cho −94…−104° ở đáy squat sâu nhìn trước).
- **Nghiêng thân**: góc của đoạn trung điểm hông → trung điểm vai so với phương đứng (không dấu).
- **Rep**: khoảng `startT`–`endT` của `REP_DONE` do engine đếm (không phân đoạn lại). **Đáy rep** = khung có trung điểm
  hông thấp nhất trong khoảng đó.

Mỗi rep:

| Số đo | Góc máy | Cách lấy |
|---|---|---|
| FPPA lớn nhất, chân trái / chân phải | trước, bài một chân | giá trị có độ lớn lớn nhất trong rep (giữ dấu) |
| Chênh FPPA trái – phải | trước, bài một chân | \|FPPA trái − FPPA phải\| của rep |
| Gập gối lớn nhất, chân trái / chân phải; chân gần camera | ngang | lớn nhất trong rep; chân gần = chân có visibility gối trung bình cao hơn trong hiệp |
| Nghiêng thân ở đáy | cả hai | giá trị ở khung đáy |

Tóm tắt hiệp: trung bình, nhỏ nhất, lớn nhất và số rep có số đo, cho từng số đo. Góc máy của hiệp = góc máy engine đã chốt
khi đếm (đa số các rep). Số đo không đo được ở góc máy đó là `null` kèm lý do, không phải 0.

## App báo gì và không báo gì

Báo (tổng kết hiệp, demo web), theo thứ tự:

1. **An toàn trước** (luật 6): đứng cạnh tường hoặc ghế để vịn; đau tăng, sưng hay kẹt gối thì dừng bài.
2. Bảng số đo mỗi rep (cột theo góc máy), và dòng tóm tắt.
3. "Thay đổi dưới khoảng **9°** giữa các lần đo nằm trong sai số đo" (MDC 9,2°, Man22; SDD 7,5–8,9°, Mun12).
4. Câu miễn trừ (phỏng theo `DISCLAIMER` của athletics): số đo tham khảo từ video 2D, không phải chẩn đoán; chỉ so một
   người với chính họ, cùng cách đặt máy; đau, sưng, kẹt khớp cần bác sĩ hoặc chuyên viên vật lý trị liệu đánh giá.
5. Số đã công bố **chỉ làm bối cảnh**, kèm trích dẫn, ở bài squat một chân nhìn trước (Nak20, Her14); không so số đo của
   người tập với ngưỡng đó.

Không báo: nhãn "nguy cơ", chẩn đoán, lời khuyên y tế, "độ sâu đúng", ngưỡng bất đối xứng, đánh giá tốt/xấu theo FPPA,
FPPA từ góc ngang, gập gối từ góc trước, FPPA của squat hai chân.

## Bằng chứng

Nguồn: `docs/KNEE_EXERCISE.md` và `knee_exercise_rules.py` của athletics-tracking (D-053).

| Mã | Nguồn | Kết quả | Hệ quả trong app |
|---|---|---|---|
| Hab22 | Haberkamp 2022, J Biomech 111333, [doi:10.2139/ssrn.4118107](https://doi.org/10.2139/ssrn.4118107) | Squat một chân đo bằng ước lượng tư thế: góc mặt phẳng dọc r = 0,68–0,94 so với 3D, góc gối mặt phẳng trán r = 0,20 | Góc máy quyết định số đo; FPPA chỉ để theo dõi trong cùng người |
| Asa24 | Asaeda 2024, [doi:10.1016/j.heliyon.2024.e36338](https://doi.org/10.1016/j.heliyon.2024.e36338) | MediaPipe: góc vẹo lệch tuyệt đối ~19°, thay đổi trong cùng lần thì khớp | Như trên |
| Ino24 | Ino 2024, [doi:10.52082/jssm.2024.515](https://doi.org/10.52082/jssm.2024.515) | OpenPose, nhảy chuẩn hoá nhìn thẳng: sai số trung bình góc gối mặt phẳng trán 2,4° | Như trên |
| Rod25 | Rode 2025, [doi:10.1038/s41598-025-22626-7](https://doi.org/10.1038/s41598-025-22626-7) | Gập gối 2D khi tập: sai số trung bình 9,3–21,9° tuỳ model (RTMPose tốt nhất 9,3°) | Sai số ghi trên mọi báo cáo |
| Mun12 | Munro 2012, [doi:10.1123/JSR.21.1.7](https://doi.org/10.1123/JSR.21.1.7) | FPPA 2D: SDD 7,5–8,9° | Thay đổi < ~9° không gọi là thật |
| Man22 | Mansfield 2022, [doi:10.1016/j.knee.2022.04.010](https://doi.org/10.1016/j.knee.2022.04.010) | Bước xuống ngang: MDC 9,2°; FPPA không tương quan với đau hay chức năng | Như trên; không suy ra đau từ FPPA |
| Nak20 | Nakagawa 2020, [doi:10.1016/j.ptsp.2020.05.011](https://doi.org/10.1016/j.ptsp.2020.05.011) | Squat một chân, nam tân binh: FPPA ≥ 4,81° đi kèm đau gối trước về sau (OR 4,65) | Chỉ hiện làm bối cảnh ở squat một chân |
| Her14 | Herrington 2014, [doi:10.1016/j.knee.2013.11.011](https://doi.org/10.1016/j.knee.2013.11.011) | Squat một chân, nữ: không đau 8,4 ± 5,1°, đau gối trước 16,8 ± 5,4° | Như trên |
| Wil08 | Willson 2008, [doi:10.2519/jospt.2008.2706](https://doi.org/10.2519/jospt.2008.2706) | FPPA liên quan khép hông / xoay gối nhưng không đo được xoay 3D | Ghi là góc chiếu |
| Her10 | Herrington 2010, [doi:10.1016/j.ptsp.2009.11.004](https://doi.org/10.1016/j.ptsp.2009.11.004) | Người khoẻ: góc vẹo khi tiếp đất đối xứng hai bên | Báo chênh trái – phải, không có ngưỡng |
| Iiz26 | Iizuka 2026, [doi:10.3389/fspor.2026.1831625](https://doi.org/10.3389/fspor.2026.1831625) | Góc gối squat nhìn ngang: RMSE 10,9° → 3,9° sau hiệu chỉnh theo cách đặt máy; mục tiêu 120° chưa kiểm chứng | Không có "độ sâu đúng" |
| Nak12 | Nakagawa 2012, [doi:10.2519/jospt.2012.3987](https://doi.org/10.2519/jospt.2012.3987) | Nhóm đau gối trước: thân nghiêng, chậu đổ, gối vẹo nhiều hơn; cơ dạng hông yếu hơn ~18 % | Chỉ nêu trong tài liệu, app không tự kê bài |

Không nghiên cứu nào trong lần tra kiểm chứng một luật đau, lịch tăng tải, giới hạn gối vượt mũi chân hay ngưỡng nhịp từ
góc camera, nên app không đưa ra.

## Clip demo

Hai video DVIDS, **public domain** (tác phẩm của nhân viên chính phủ Mỹ trong công vụ; trang ghi "PUBLIC DOMAIN"), của
Capt. Matthew Holfinger, U.S. Marine Corps Training and Education Command:

- `single-leg-squat-dvids-548723`: https://www.dvidshub.net/video/548723/dumbbell-single-leg-squat (39 s, nhìn trước);
- `step-down-dvids-551038`: https://www.dvidshub.net/video/551038/dumbbell-single-leg-step-down (35 s, nhìn ngang).

Sandbox của builder không vào được dvidshub.net; runner GitHub vào được. Workflow `knee-demo.yml` (chạy trên PR khi đổi
chính các file của nó, và chạy tay) trên runner: lấy URL mp4 từ HTML trang, tải cách nhau ≥ 30 s, in sha256, trích
landmark MediaPipe theo đúng quy ước `extract.py` (điểm mặt chi tiết = 0), chạy hàm TS của ADR này, in bảng (rep app đếm,
số đo mỗi rep) vào log và `$GITHUB_STEP_SUMMARY`, in vết dọc của trung điểm hông ở 5 Hz (số trần, để PM đếm rep độc lập
với app), và in landmark dạng gzip + base64 giữa hai dấu BEGIN / END để builder giải mã từ log và commit làm fixture.
Video xoá khỏi runner; không commit video hay ảnh.

Split `demo`: không dùng để chỉnh ngưỡng (không phải dev), không phải holdout. `loadClips` bỏ qua clip `demo`, nên
`eval:fixtures`, dev-gates và device-replay không đổi. Nhãn rep (`reps: null`) do PM gắn.

Quy tắc trước khi đo (builder): các hằng số ở trên (0,06; 0,8; 0,5; ±80 ms; 0,3) không chỉnh theo hai clip demo. Nếu số
rep app đếm khác nhãn PM, ghi vào round log; sửa (nếu có) là việc của round sau, có ADR riêng.

## Hệ quả

- `ExerciseDef` thêm trường tuỳ chọn `kneeReport: { fppa: boolean }` (schema và kiểu TS), và dụng cụ `step` (bục, bậc
  cầu thang) cho bài bước xuống bục. Bài cũ không đổi.
- Kiểu `Split` của `tools/fixtures/evalLib.ts` thêm `demo`; test fixture chấp nhận split `demo`; `loadClips` bỏ qua `demo` trừ khi gọi rõ.
- Số đo gối là mô tả. Nếu sau này muốn chấm hay đặt mục tiêu theo FPPA, cần bằng chứng mới và ADR mới.
- Rủi ro: tín hiệu trung điểm cổ chân chỉ nhạy một nửa khi chân tự do đi theo hông; rep nông (hông hạ < 10 % chân) có thể
  không được đếm. Nhãn landmark trái / phải của MediaPipe có thể đổi chỗ trên ảnh lật gương, nên "chân trái / phải" trên
  bảng là theo nhãn của bộ nhận dạng.

## Bổ sung R16 lần 2 (viết trước khi đo)

Viết và commit **trước** khi chạy lại phân tích trên bất kỳ clip nào. Các luật dưới đây chọn từ nguyên tắc (bài một chân
là chuỗi động học đóng ở chân trụ) và từ cách đo của các quy trình FPPA đã công bố (Mun12, Wil08, Her14), **không** từ số
của hai clip demo. PM đã báo ba vấn đề trên lần đo đầu: FPPA được báo cả cho chân tự do; FPPA ở squat một chân sâu với
camera hơi chéo chủ yếu là gập gối bị chiếu lên mặt phẳng trán; tín hiệu đếm của bước xuống bục chỉ còn khoảng một nửa
biên độ vì cổ chân tự do hạ xuống sàn kéo trung điểm cổ chân xuống theo.

### 1. Chân trụ

**Nguyên tắc.** Chân trụ là chân chịu lực: bàn chân đặt cố định trên mặt đỡ (sàn hoặc bục), nên cổ chân của nó gần như
đứng yên trên ảnh suốt rep. Chân tự do thì luôn di chuyển: buông theo hông, hạ xuống sàn (bước xuống bục), co ra sau hoặc
đưa ra trước theo hông (squat một chân).

Không dùng luật "cổ chân cao hơn trên ảnh là chân trụ": luật đó đúng khi chân tự do buông thấp hơn mặt đỡ (bước xuống
bục, squat trên bục), nhưng sai khi chân tự do nhấc khỏi sàn, như tư thế bắt đầu squat một chân mà chính app vẽ
(`apps/web-demo/src/lib/poses.ts`: gối tự do co ra sau, bàn chân nhấc khỏi sàn) và như các quy trình squat một chân giữ
chân tự do co hoặc đưa ra trước. Luật theo thứ tự cao thấp phụ thuộc vào biến thể bài; luật theo chuyển động thì không.

Chiều dài chân `L` = khoảng cách hông – cổ chân cùng bên trên ảnh (toạ độ có tỉ lệ đúng), lớn nhất của hai bên (≈ lúc đứng
thẳng).

**a) Tín hiệu đếm (từng khung, chỉ dùng quá khứ, tính được khi đang tập).** Với mỗi cổ chân: biên độ dọc = y lớn nhất − y
nhỏ nhất của cổ chân trong cửa sổ lùi **1 000 ms** (toạ độ engine đã làm mượt; khung có visibility < 0,3 bỏ qua). Chân trụ
= chân có biên độ nhỏ hơn, khi chênh lệch hai biên độ > **0,05·L** (`L` = giá trị lớn nhất từ đầu hiệp). Khi đã chọn thì
giữ, chỉ đổi khi chân kia đứng yên hơn rõ rệt (chênh > 0,05·L theo chiều ngược lại). Khi chưa chọn được (đầu hiệp, hai
chân đều đứng yên): dùng cổ chân **thấp hơn** trên ảnh (y lớn hơn), vì khi đứng thẳng ở tư thế bắt đầu, chân tự do hoặc
nhấc cao hơn chân trụ, hoặc đặt ngang chân trụ trên cùng mặt bục (bước xuống bục, chân buông ở mép bục): cổ chân thấp
hơn hoặc là chân trụ, hoặc ngang chân trụ, nên tín hiệu gần như không đổi khi luật chuyển động chọn xong.
- 1 000 ms: dài hơn `tempo.minRepMs` 600 ms và bằng cỡ một pha hạ có kiểm soát, nên trong một pha hạ chân tự do kịp đi hết
  độ hạ hông.
- 0,05·L: một nửa độ hạ hông tối thiểu của một rep (athletics `MIN_DEPTH` = 10 % chiều dài chân). Chân tự do đi ít nhất bằng
  độ hạ hông (≥ 0,1·L), chân trụ gần 0 cộng nhiễu, nên ngưỡng đặt ở giữa.

**b) Báo cáo mỗi rep (tính khi rep kết thúc, vẫn là khi đang tập).** Chân trụ của rep = chân có biên độ dọc cổ chân (toạ
độ làm mượt ±80 ms) nhỏ hơn trong khoảng `startT`–`endT` của rep, khi chênh > 0,05·L (`L` = phân vị 90 % của chiều dài
hông – cổ chân trong hiệp, lấy bên lớn hơn), và cả hai cổ chân thấy được (visibility ≥ 0,3) ở ít nhất một nửa số khung
của rep. Không đạt → rep đó không có số đo gối, lý do "Không xác định được chân trụ ở rep này nên không đo gối".

**FPPA và gập gối chỉ báo cho chân trụ.** Chân tự do không được báo. Bỏ cột "chênh FPPA trái – phải" (chỉ còn một chân mỗi
rep). Bảng ghi chân trụ của từng rep (theo nhãn trái / phải của bộ nhận dạng).

### 2. Tín hiệu đếm của hai bài một chân

`hipHeight` = khoảng cách dọc từ **cổ chân trụ** (theo luật 1a) lên trung điểm hai hông, thay cho trung điểm hai cổ chân.
Viết trong nội dung bằng điểm `stance_ankle` (`points: ["stance_ankle", "mid_hip"]`). Khi chân trụ đứng yên, tín hiệu
giảm đúng bằng độ hạ hông d ở mọi cách giữ chân tự do (trước đây chỉ d/2 khi chân tự do đi theo hông hoặc hạ xuống sàn).

Đây chỉ là đổi **tín hiệu** của hai bài mới, không phải cơ chế đếm mới: vẫn bộ đếm v2, vẫn phép đo `height`, cùng
`scale: rest`, `direction: decrease`, `rom`, `tempo`, `maxHipDrift`, `peakLimits`. Không bài cũ nào dùng `stance_ankle`,
nên không bài cũ nào đổi (có test). Ngoài engine (chỗ không có trạng thái), `stance_ankle` hiểu là cổ chân thấp hơn.

`minAmplitude` giữ **0,06**: mỗi lần chỉ đổi một thứ (tín hiệu). Ghi rõ hệ quả: với độ nhạy đủ, 0,06 tương ứng hông hạ
≥ khoảng 6 % chiều dài chân (dễ hơn mức 10 % của athletics); nếu cần chặt hơn thì là việc của round sau, không chỉnh theo
clip demo.

### 3. Kiểm tra camera thẳng trước mặt (cho FPPA)

Các quy trình FPPA đặt camera vuông góc với mặt phẳng trán của người tập (Mun12, Wil08, Her14). Camera xoay một góc θ
quanh trục đứng thì phần gập gối ở mặt phẳng dọc bị chiếu thành độ lệch giả trên ảnh nhìn trước. Với đùi nghiêng α và cẳng
chân nghiêng β so với phương đứng (gối không vẹo thật):

  độ lệch giả ≈ atan(tan α · sin θ) + atan(tan β · sin θ).

Ở độ sâu giới hạn của mục 4 (α ≈ 37°) và cẳng chân nghiêng β ≈ 20°, θ = 8° cho ≈ 6,0° + 2,9° = **8,9°**, dưới MDC 9,2°
(Man22); θ = 10° đã cho ≈ 10,7°. Vì vậy ngưỡng:

- Ước lượng góc xoay từ **chênh độ sâu z của hai hông** (MediaPipe: z cùng tỉ lệ với x, gốc ở giữa hông):
  θ̂ = atan(|trung vị(z trái − z phải)| / |trung vị(x trái − x phải)|), x và z theo đơn vị bề rộng ảnh.
- Khung tham chiếu: các khung **đứng** của hiệp, tức các khung nằm ngoài mọi khoảng rep đã đếm (trước rep đầu và giữa các
  rep), có hai hông thấy được (visibility ≥ 0,3) và có z. Cần ít nhất **5** khung.
- Đạt khi θ̂ ≤ **8°**. Không đạt → FPPA của cả hiệp không báo, thay bằng câu "Camera chưa thẳng trước mặt nên không đo góc
  lệch gối". Không đủ khung tham chiếu hoặc nguồn tư thế không có z → không báo FPPA, câu "Chưa kiểm tra được camera có
  thẳng trước mặt hay không nên không đo góc lệch gối".
- Không dùng tỉ lệ bề rộng hông / vai so với chiều dài thân: với θ = 8°, bề rộng chiếu chỉ giảm 1 % (cos 8° = 0,990), nhỏ
  hơn nhiều so với khác biệt vóc dáng giữa người với người, nên không phát hiện được góc xoay cỡ ngưỡng này.

### 4. Giới hạn độ sâu cho FPPA (mỗi rep)

- Giữ luật cũ ở từng khung: đùi trụ chiếu < 0,5 lần đùi tham chiếu thì bỏ khung đó.
- Thêm luật mỗi rep: nếu ở bất kỳ khung nào của rep, đùi trụ chiếu < **0,80** lần đùi tham chiếu (phân vị 90 % trong hiệp
  ≈ lúc đứng), FPPA của rep đó không báo, câu "Rep này xuống sâu hơn mức đo được góc lệch gối (đùi chĩa vào camera)".
- Hình học: camera ngang hông, đùi nghiêng α so với phương đứng chiếu còn cos α lần chiều dài; 0,80 ứng với α ≈ 37°, tức gập
  gối khoảng 50–60° khi cẳng chân nghiêng 15–20°, đúng mức độ sâu vừa phải mà các quy trình FPPA đo (gập gối khoảng 45–60°),
  và là độ sâu dùng để tính ngưỡng θ ở mục 3.
- Rep bị giới hạn này vẫn được đếm; chỉ FPPA của rep không báo. Gập gối nhìn ngang không bị giới hạn này.

### 5. Danh mục

Hai bài chuyển từ `hidden` sang giá trị mới **`beta`** ("Thử nghiệm"): có trong thư viện bài của app native và trong demo
web, có nhãn "Thử nghiệm" và câu về độ tin cậy của số đo. Danh sách 22 bài `v1` (`docs/EXERCISE_CATALOG.md`) không đổi.

### 6. Đo sau khi viết mục này

Sau commit này builder chạy phân tích trên hai fixture đã commit (bun tại máy) và trong CI (workflow `knee-demo`), và báo
**nguyên số, dù ra thế nào**: số rep app đếm so với nhãn PM (squat một chân 4, bước xuống bục 3), chân trụ của từng rep,
FPPA / gập gối của chân trụ hoặc câu lý do không báo, góc xoay θ̂ và số khung tham chiếu, tỉ lệ đùi chiếu nhỏ nhất mỗi rep.
Các hằng số mới (1 000 ms; 0,05·L; một nửa số khung; 8°; 5 khung; 0,80) và hằng số cũ không chỉnh theo hai clip demo; nếu kết
quả cho thấy cần đổi thì ghi vào round log và để round sau, có ADR riêng.

## Bổ sung R16 lần 3 (viết trước khi đo)

Viết và commit **trước** khi chạy lại phân tích trên bất kỳ clip nào. Lần 2 đếm bước xuống bục **0/3** rep theo nhãn PM
(lần 1: 2/3). Nguyên nhân builder lần 2 tìm ra: nhìn ngang, bộ nhận dạng đổi nhãn trái / phải của hai cổ chân khoảng 25
lần trong 140 khung, nên luật 1 của lần 2 ("cổ chân di chuyển ít nhất", tính theo nhãn) thấy cả hai "cổ chân" cùng đi
nhiều, chân trụ đổi qua lại, tín hiệu `hipHeight` nhảy giữa hai cổ chân và bộ đếm huỷ rep. Squat một chân đếm 4/4 và
**giữ nguyên** như lần 2.

### 1. Chân trụ của bước xuống bục: cổ chân cao hơn trên ảnh

**Nguyên tắc (từ định nghĩa bài, không từ clip).** Bước xuống bục: bàn chân trụ đặt trên bục, chân tự do hạ từ mép bục
xuống về phía sàn rồi trở lên. Ở tư thế bắt đầu hai bàn chân ngang nhau trên bục (hoặc chân tự do buông dưới mép bục);
trong rep, cổ chân tự do đi xuống dưới mặt bục. Không lúc nào cổ chân tự do cao hơn cổ chân trụ. Vậy ở **mỗi khung**, cổ
chân trụ = cổ chân **cao hơn** trên ảnh (y nhỏ hơn trong hai cổ chân).

- Luật chỉ dùng **vị trí**, không dùng nhãn trái / phải: hai cổ chân đổi nhãn cho nhau thì điểm được chọn không đổi.
- Khi hai cổ chân ngang nhau (đứng trên bục ở đầu và cuối rep), luật có thể chọn chân này hay chân kia từ khung này sang
  khung khác, nhưng hai cổ chân khi đó cùng độ cao nên tín hiệu đếm như nhau.
- Luật này **chỉ cho bước xuống bục**. Squat một chân giữ luật chân trụ của lần 2 (`stance_ankle`): tư thế bắt đầu của
  chính bài này (chân tự do co ra sau, bàn chân nhấc khỏi sàn) có cổ chân tự do cao hơn cổ chân trụ, nên "cổ chân cao hơn"
  sai ở bài đó (lần 2, mục 1 đã nêu).

### 2. Tín hiệu đếm của bước xuống bục

`hipHeight` = khoảng cách dọc từ **cổ chân cao hơn** lên trung điểm hai hông, viết trong nội dung bằng điểm mới
`high_ankle` (`points: ["high_ankle", "mid_hip"]`). Trong engine:

- Lấy từ **toạ độ thô** của khung, trước bộ làm mượt One Euro của engine. Bộ làm mượt đó làm mượt từng landmark theo nhãn,
  nên khi nhãn hai cổ chân đổi chỗ liên tục, mỗi "cổ chân" đã làm mượt là trộn của hai cổ chân thật, và cổ chân cao hơn
  sau làm mượt không còn là cổ chân trụ.
- Chọn cổ chân có y nhỏ hơn. Cần **cả hai** cổ chân thấy được (visibility ≥ `postureGate.minVisibility` của bài, 0,3):
  một cổ chân bị khuất thì không biết cổ chân còn lại có phải cổ chân cao hơn không; khung đó tín hiệu thiếu, như mọi điểm
  không thấy.
- Làm mượt điểm đã chọn bằng bộ lọc One Euro **cùng tham số** với bộ làm mượt của engine (tắt khi engine tắt làm mượt),
  đặt lại khi điểm thiếu hoặc khi hai khung cách nhau > 500 ms (như bộ làm mượt của engine).
- Ngoài engine (chỗ không có trạng thái): `high_ankle` = cổ chân có y nhỏ hơn, visibility = visibility nhỏ hơn của hai cổ
  chân.

Vẫn bộ đếm v2, vẫn phép đo `height`, cùng `scale: rest`, `direction: decrease`, `minAmplitude` 0,06, `rom`, `tempo`,
`maxHipDrift`, `peakLimits` như lần 2. Engine chỉ truyền thêm khung thô cho bộ đo góc; bộ đo chỉ dùng khung thô cho
`high_ankle`. Không bài cũ nào dùng `high_ankle`, nên không bài cũ nào đổi (có test); squat một chân không đổi (có test).

### 3. Số đo gối mỗi rep của bước xuống bục

Nội dung ghi `kneeReport.stance: "higherAnkle"` (không ghi = luật lần 2, dùng cho squat một chân). Ở **mỗi khung**, từ
toạ độ thô (tỉ lệ ảnh đúng, khớp có visibility < 0,3 coi là thiếu), chuỗi hông – gối – cổ chân của chân trụ chọn **theo
vị trí, không theo nhãn**:

- cổ chân trụ = cổ chân cao hơn (mục 1);
- gối trụ: ghép hai gối với hai cổ chân theo cách ghép có **tổng khoảng cách nhỏ nhất** (mỗi gối nối với cẳng chân của
  chính nó); gối trụ = gối ghép với cổ chân trụ. Ghép theo tổng thay vì "gối gần cổ chân trụ nhất" vì nhìn ngang hai gối có
  thể gần nhau, và gối tự do có thể gần cổ chân trụ cỡ một cẳng chân; **(đã sửa ở mục 3a: gối trụ = gối cao hơn)**
- hông trụ: ghép hai hông với hai gối cũng theo tổng khoảng cách nhỏ nhất; hông trụ = hông ghép với gối trụ; hông còn lại
  dùng cho dấu của FPPA (như định nghĩa FPPA ở trên);
- thiếu một trong sáu điểm (hai cổ chân, hai gối, hai hông) → khung đó không có số đo chân trụ.

Sau khi chọn mới làm mượt: toạ độ của chuỗi chân trụ (hông, gối, cổ chân, hông còn lại) được làm mượt ±80 ms như trước,
rồi tính gập gối (nhìn ngang) và FPPA (nhìn trước). Làm mượt theo nhãn trước khi chọn sẽ trộn hai chân khi nhãn đổi chỗ.
Cổng đùi theo khung (0,5) và giới hạn độ sâu theo rep (0,80) giữ nguyên, với đùi tham chiếu = phân vị 90 % chiều dài đùi
chiếu của chuỗi chân trụ trong hiệp. Kiểm tra camera thẳng (lần 2, mục 3) giữ nguyên. Đáy rep, nghiêng thân không đổi
(dùng trung điểm, không phụ thuộc nhãn).

Mỗi rep: số đo của chân trụ là giá trị lớn nhất (gập gối) / có độ lớn lớn nhất (FPPA) trong rep như trước. Bảng không còn
ghi chân trụ theo nhãn trái / phải cho bài này mà ghi "cổ chân cao hơn". Rep không có khung nào có số đo → lý do "không
thấy rõ gối trụ" (`notVisible`); lý do "không xác định được chân trụ" không dùng cho bài này.

Hạn chế biết trước: khi hai cổ chân ngang nhau (đầu và cuối rep), chuỗi chọn có thể đổi giữa hai chân, và làm mượt ±80 ms
trộn hai chân ở các khung đó; lúc đó hai chân cùng gần thẳng nên giá trị nhỏ, còn giá trị lớn nhất của rep nằm ở đáy, lúc
cổ chân tự do thấp hẳn hơn.

### 3a. Sửa cách ghép gối ở mục 3 (viết trước khi đo)

Sửa trong lúc viết test bằng khung tổng hợp, **trước** khi chạy luật lần 3 trên bất kỳ clip nào. Ghép gối theo tổng khoảng
cách nhỏ nhất **sai** ở chính tư thế bước xuống bục nhìn ngang của test: hông nằm gần như ngay trên bàn chân trụ (giữ thăng
bằng), chân tự do buông thẳng từ hông nên gối tự do cũng nằm ngay trên cổ chân trụ, chỉ cách cổ chân trụ khoảng 0,6 lần
cẳng chân. Ở đáy (cẳng chân trụ nghiêng 35°, đùi 40°), ghép chéo có tổng 0,38 còn ghép đúng 0,39 (đơn vị chiều cao ảnh),
nên luật chọn nhầm gối tự do và gập gối ra 64° thay vì 75°.

Luật thay thế, cũng từ định nghĩa bài: **gối trụ = gối cao hơn trên ảnh** (y nhỏ hơn trong hai gối). Chân tự do duỗi thẳng
và hạ xuống từ hông, nên gối tự do ở thấp nhất có thể (hông cộng chiều dài đùi chiếu); đùi trụ gập (nhìn ngang: nghiêng
khỏi phương đứng; nhìn trước: chĩa về phía camera nên chiếu ngắn lại), nên gối trụ cao hơn. Ở tư thế đứng hai gối ngang
nhau và hai chân cùng thẳng, nên chọn gối nào cũng cho giá trị gần như nhau. Luật vẫn chỉ dùng vị trí, không dùng nhãn,
không thêm hằng số. Ghép hông giữ như mục 3 (tổng khoảng cách nhỏ nhất của hai hông với hai gối): nhìn ngang hai hông gần
trùng nhau nên chọn hông nào cũng gần như nhau, nhìn trước mỗi gối nằm dưới hông của nó.

Cũng từ test tổng hợp (không từ clip): khi cổ chân tự do ở tư thế đứng **cao hơn** cổ chân trụ (chân tự do nhấc lên, trái
với định nghĩa bài ở mục 1), tín hiệu đếm đo trên cổ chân tự do lúc nghỉ nên mất phần biên độ bằng độ nhấc đó (test: 1 cm
trên 41 cm). Đây là hệ quả của luật, ghi lại để PM biết; không đổi hằng số nào.

### 4. Đo sau khi viết mục này

Bổ sung này **không thêm hằng số mới** (luật chọn là hình học: cổ chân cao hơn, gối cao hơn, tổng khoảng cách nhỏ nhất cho
hông), và không hằng số cũ
nào chỉnh theo hai clip demo. Sau commit này builder chạy phân tích trên hai fixture đã commit (bun tại máy) và trong CI
(workflow `knee-demo`), và báo **nguyên số, dù ra thế nào**:

- số rep app đếm so với nhãn PM: squat một chân 4, bước xuống bục 3;
- mỗi rep: khoảng thời gian, đáy, gập gối chân trụ (bước xuống bục nhìn ngang) hoặc lý do không báo, nghiêng thân ở đáy;
- squat một chân: xác nhận số rep và số đo giống lần 2.

Nếu kết quả cho thấy cần đổi gì thì ghi vào round log và để round sau, có ADR riêng.
