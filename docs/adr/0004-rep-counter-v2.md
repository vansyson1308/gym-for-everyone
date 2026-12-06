# ADR-0004: Bộ đếm rep thế hệ 2 — tín hiệu theo góc máy, biên độ tương đối, tách đếm và chấm

- Trạng thái: Đề xuất bởi builder ở R04, theo "Quyết định PM cho R04" trong `docs/qc/QC-R03.md`. Chờ QC duyệt.
- Liên quan: SPEC §5 (`ExerciseDef`), §6 (chỉ số rep); MILESTONES M1-5 → M1-7; ADR-0003 (TS core trên JS thread).
- Viết trước khi code (R04 bước a). Các con số cụ thể của từng bài nằm trong `content/exercises/*.json` và được giải
  thích trong round log R04; ADR này chốt cơ chế và nguyên tắc chọn số.

## Bối cảnh

Bộ đếm R03 phân pha bằng **ngưỡng góc tuyệt đối** (vd. squat: đứng khi gối ≥ 155°, xuống khi gối ≤ 120°) rồi đếm theo
chuỗi pha. Holdout R03 cho thấy ba lỗi gốc (QC-R03, "Phân tích của QC"):

1. Người tập nhanh không duỗi hết (đỉnh gối 146–157°) nên không bao giờ về pha "đứng" → nhiều rep bị gộp.
2. Nhìn chính diện, góc gối chiếu 2D gần như không đổi khi squat (đáy 107–127°) → không bao giờ vào pha "xuống".
3. Đếm và chấm bị gộp: rep nông bị bỏ hẳn, vừa đếm thiếu vừa không nói được "chưa đủ sâu".

Ngoài ra có rep ảo trong đoạn nghỉ: người cúi nhặt đồ hay ngồi xổm một lần trông giống hệt một chu kỳ squat.

## Quyết định

### 1. Tín hiệu tiến trình theo góc máy

`ExerciseDef.counter.signals` khai báo, cho từng góc máy (`side`, `front`), một danh sách tín hiệu 1 chiều theo thứ tự
ưu tiên. Mỗi tín hiệu là một giá trị đo trong `angles` (góc khớp, độ nghiêng, hoặc hai loại đo mới dưới đây), kèm:

- `direction`: chiều từ tư thế nghỉ tới đỉnh động tác (`decrease`/`increase`), vd. gối squat giảm, góc nâng tay tăng.
- `scale`: `absolute` (đơn vị của chính giá trị, vd. độ) hoặc `rest` (tỉ lệ so với giá trị lúc nghỉ của chính người
  đó, dùng cho độ cao).
- `minAmplitude`: biên độ tối thiểu tuyệt đối (mục 2).
- `rom`: mục tiêu biên độ tuyệt đối dùng để **chấm** (mục 3), không dùng để đếm.

Hai loại đo mới trong `angles`:

- `height`: khoảng cách dọc giữa hai điểm, vd. độ cao hông so với mắt cá `mid_ankle.y − mid_hip.y`. Với
  `scale: rest`, tín hiệu = độ cao hiện tại / độ cao lúc nghỉ (đứng). Đây là "độ cao hông / chiều cao chân lúc đứng"
  của QC, không cần biết khoảng cách tới máy.
- `clearance`: độ cao của một điểm so với **đường sàn** nối điểm chống thấp nhất (khuỷu hoặc cổ tay) với mũi chân, chia
  cho độ dài đoạn chống. Dùng cho plank (mục 6).

**Chọn tín hiệu theo góc máy.** `ViewMonitor` (R03) nay giữ "góc máy đã ổn định" (đa số ≥ 80% trong 2 s). Engine dùng
danh sách tín hiệu của góc máy đó; nếu bài không khai báo góc máy đó thì dùng danh sách của `camera.view`. Trước khi
góc máy ổn định, dùng `camera.view`.

- `camera.altViews` (mới) liệt kê các góc máy khác cũng được chấp nhận: không phát `VIEW_MISMATCH` cho chúng. Squat
  khai báo `altViews: ["front"]` với tín hiệu độ cao hông (QC-R03, MILESTONES M1-6).

**Thiếu khớp.** Mỗi frame lấy tín hiệu đầu tiên trong danh sách đo được (không phải NaN). Nếu không tín hiệu nào đo
được thì frame đó bị bỏ qua (không cập nhật bộ đếm, giống frame ngoài cổng tư thế).

**Đổi tín hiệu giữa chừng** (đổi góc máy, hoặc tín hiệu chính mất và phải dùng dự phòng): chu kỳ đang dở bị bỏ, bộ đếm
bắt đầu lại từ trạng thái nghỉ với tín hiệu mới. Hai tín hiệu khác đơn vị (độ / tỉ lệ) không so sánh được với nhau, nên
không nối tiếp được một chu kỳ. Các rep đã đếm và trạng thái "đang tập" (mục 4) giữ nguyên. Hệ quả: tối đa một rep bị
mất ở thời điểm đổi.

### 2. Đếm theo biên độ tương đối có trễ, cộng biên độ tối thiểu tuyệt đối

Bộ đếm là một máy hai trạng thái trên tín hiệu `s(t)` (đã làm mượt One Euro như trước). Gọi "độ lệch" `e` là khoảng
cách từ giá trị nghỉ `r` theo chiều `direction` (với `scale: rest` thì chia cho `r`).

- **Nghỉ.** `r` theo dõi điểm cực "phía nghỉ" kể từ đỉnh gần nhất (vd. gối lớn nhất từ khi đứng lên). Vào trạng thái
  **Đỉnh** khi `e ≥ minAmplitude`.
- **Đỉnh.** Theo dõi điểm cực `q` của rep (vd. gối nhỏ nhất). Biên độ rep `A = |r − q|`. Rep **kết thúc** khi tín hiệu
  quay về được ít nhất **65% biên độ của chính rep đó** (tức còn cách `r` không quá 35% `A`). Sau đó `r` bắt đầu theo
  dõi lại từ giá trị hiện tại.

Vì sao:

- Ngưỡng ra là tương đối so với **rep của chính người đó**, nên người không duỗi hết (đỉnh 150° thay vì 175°) vẫn kết
  thúc được rep. Đó là lỗi 1.
- Trễ 35%/65% chống đếm đôi khi nảy ở đáy: một cú nảy nhỏ không thể quay về 65% biên độ.
- Ngưỡng vào là **tuyệt đối tối thiểu**, không tương đối, để rep nông (ít hơn rep trước) vẫn được đếm (và chấm là
  `partial`). Cử động vụn (nhún, rung, nhiễu) nhỏ hơn `minAmplitude` không bao giờ vào trạng thái Đỉnh.
- Rep dở ở đầu clip (bắt đầu ở đáy) không được đếm: lúc đầu `r` chính là đáy, tín hiệu đi lên chỉ cập nhật `r`. Rep dở
  ở cuối (chưa quay về) cũng không được đếm. Khớp với cách gắn nhãn (R03).

`minAmplitude` chọn theo giải phẫu của bài: biên độ nhỏ nhất mà một người quan sát vẫn gọi là "một lần làm động tác"
(vd. squat nhìn nghiêng: gối gập thêm ≥ 45°, nửa đường tới squat song song). Không chọn theo "số vừa khớp" fixture.
**Sửa ở R06 (mục 8.4):** `minAmplitude` là ngưỡng nhiễu, bằng 3 lần nhiễu đo được trên dev; chất lượng chỉ do ROM.

`tempo.minRepMs` giữ ý nghĩa cũ: chu kỳ ngắn hơn mức này về mặt vật lý không thể là một rep, coi là nhiễu.

`countAt: peak` (vd. lateral raise, sit-up): rep được đếm khi độ lệch đạt 65% biên độ tham chiếu (trung vị 3 rep gần
nhất, hoặc `minAmplitude` khi chưa có rep nào). Rep không đạt mức đó nhưng vẫn ≥ `minAmplitude` được đếm khi kết thúc
chu kỳ. Mỗi chu kỳ chỉ đếm một lần.

### 3. Tách đếm và chấm

- `REP_DONE` gồm mọi chu kỳ đủ `minAmplitude` (và qua cổng "đang tập", mục 4).
- Chất lượng là thuộc tính của rep:
  - `romPct` so với `rom` tuyệt đối của tín hiệu đang dùng (`start`/`target` tuyệt đối với `scale: absolute`; với
    `scale: rest`, `start` = 1 và `target` là tỉ lệ mục tiêu).
  - `outcome`: `partial` khi `romPct < rom.minPct`, `rejected` khi có lỗi mức `danger`, còn lại `valid`.
  - Tempo, lỗi form như trước.
- `EngineSnapshot.reps` có thêm `partial`. M1-6 chấm theo **tổng rep** (valid + partial + rejected), vì nhãn dataset
  đếm mọi rep; số `valid` vẫn được in để tham khảo.
- UI (camera demo) hiện riêng "rep" và "rep thiếu biên độ". Coach Brain (M3) dùng `partial` để nhắc "Xuống sâu hơn".

### 4. Cổng "đang tập" chống rep ảo

Trong đoạn nghỉ, một lần cúi nhặt đồ hay ngồi xổm có hình dạng y hệt một chu kỳ squat, nên chỉ hình dạng một chu kỳ
không đủ. Đặc điểm phân biệt một hiệp tập là **tính nhịp**: các rep liên tiếp có biên độ và thời lượng tương đồng.

- Engine ở trạng thái **chưa tập** lúc đầu. Chu kỳ đầu tiên hoàn tất được **giữ chờ**, chưa phát `REP_DONE`.
- Khi chu kỳ thứ hai hoàn tất, nếu nó tương đồng với chu kỳ chờ (tỉ lệ biên độ và tỉ lệ thời lượng trong khoảng
  [1/2, 2], và khoảng nghỉ giữa hai chu kỳ không quá `max(2 s, thời lượng chu kỳ đầu)`), engine chuyển sang **đang
  tập** và phát `REP_DONE` cho cả hai rep. Nếu không tương đồng, chu kỳ cũ bị bỏ và chu kỳ mới thành chu kỳ chờ.
- **Đang tập**: mỗi chu kỳ hoàn tất được đếm ngay.
- Hết **đang tập** khi không có chu kỳ nào hoàn tất trong `max(4 s, 2,5 × thời lượng chu kỳ gần nhất)` (nghỉ giữa
  hiệp), hoặc khi mất cổng tư thế lâu (như R03). Lần sau lại cần hai chu kỳ tương đồng.
- **Độ trễ rep đầu** = đúng một chu kỳ (rep 1 được báo khi rep 2 xong), thoả ràng buộc của PM. Hệ quả: một hiệp chỉ có
  một rep thì không được đếm. Trong app, hiệp tập luôn có mục tiêu nhiều rep sau đếm ngược 3-2-1, nên chấp nhận được.
- **Tư thế bắt đầu** (đứng/chống ổn định ≥ 0,5 s trong cổng tư thế, tín hiệu dao động < 10% `minAmplitude`): không
  thay thế điều kiện hai chu kỳ (vì người đứng yên rồi cúi nhặt đồ cũng có "tư thế bắt đầu"), mà dùng để **hiệu chỉnh
  mốc cá nhân** (mục 5) và làm giá trị nghỉ `r` ban đầu.

### 5. Luật form v2 theo mốc hiệu chỉnh cá nhân

- **`squat.torsoLean`** đo **độ lệch song song giữa thân và cẳng chân**: hiệu độ nghiêng thân (hông → vai) và độ
  nghiêng cẳng chân (mắt cá → gối) so với phương thẳng đứng. Nguyên tắc kỹ thuật squat: thân và cẳng chân gần song
  song; thân đổ trước nhiều hơn cẳng chân là lỗi "gập người". Đo kiểu này tự chuẩn hoá theo tỉ lệ cơ thể, không phụ
  thuộc người tập cao hay thấp, xuống sâu hay nông. Luật chỉ chạy ở vùng đáy (`phases: ["down"]`, `inZone`).
- **`squat.heelsLifting`** chỉ bật khi (a) góc máy cho phép (nhìn nghiêng) và (b) đã có **mốc gót lúc đứng** của
  chính người đó (vị trí gót so với mũi chân, lấy trong tư thế bắt đầu). Lỗi = gót nhấc cao hơn mốc đó. Chưa có mốc thì
  luật tắt. Tuỳ chọn luật mới `baseline: "rest"` áp dụng cho mọi luật `relativeOffset`.
- `inZone` giữ nguyên. Với bài có `counter`, pha của luật lấy từ bộ đếm: `repSequence[0]` khi ở trạng thái Nghỉ,
  `repSequence[1]` khi ở trạng thái Đỉnh. "Trong vùng" (`inZone`) nghĩa là độ lệch ≥ 65% biên độ tham chiếu (vùng
  đỉnh) hoặc ≤ 35% (vùng nghỉ).

### 6. Plank: nằm sấp không phải là giữ

Tư thế giữ plank đòi thêm **thân dưới nhấc khỏi sàn**: `clearance` của **gối** so với đường sàn (khuỷu/cổ tay → mũi
chân), chia cho độ dài đoạn đó, phải ≥ 0,055. Khi nằm sấp chống khuỷu, gối chạm sàn nên đường vai–hông–mắt cá vẫn có
thể "đủ thẳng" theo luật cũ, nhưng gối nằm trên sàn (điểm khớp gối chỉ cao hơn sàn khoảng bề dày gối).

*Sửa khi cài đặt (R04):* bản nháp dùng độ hở của **hông**. Cách đó làm mất cảnh báo nguy hiểm `plank.hipSagSevere`,
vì võng hông sâu cũng làm hông hạ sát sàn, và khi đó luật bị tắt đúng lúc cần báo. Gối gần như không hạ khi võng hông,
nên giữ được cảnh báo. Trên fixture dev `plank-dvids-840093-a`: độ hở của gối khi nằm sấp là −0,001…0,048, khi plank
là 0,079…0,133. Ngưỡng 0,055 nằm giữa hai khoảng, cao hơn nhiễu của tư thế nằm. Các luật form của plank chạy ở pha
`hold` và không dùng `inZone`: chưa vào plank thì không cảnh báo; đã vào plank rồi võng hông thì vẫn cảnh báo, vì bộ
lọc pha giữ `hold` qua các khung võng ngắn.

### 6b. Push-up: tín hiệu là độ cao vai, không phải góc khuỷu (sửa khi cài đặt, R04)

Trên dev, góc khuỷu 2D bị co ngắn khi máy không vuông góc hoàn toàn với tay: clip push-up s016-good xuống sát sàn
nhưng góc khuỷu đo được chỉ ~130°, và mọi rep bị chấm "thiếu biên độ". Lúc đứng dậy cuối hiệp, khuỷu gập ~20–30° nên
sinh rep ảo (MM-Fit w16 s3, s4). Tín hiệu mới `shoulderLift` (kiểu `height`: vai cao hơn cổ tay bao nhiêu), tính theo
thang `rest`, nghĩa là chia cho độ cao lúc tay duỗi của chính người đó:
- `minAmplitude` 0,2: vai hạ ≥ 20% độ cao tay duỗi (khoảng 10–12 cm với cánh tay ~55 cm), lớn hơn nhiều so với nhiễu
  landmark (1–2%).
- ROM mục tiêu 0,5: ở đáy push-up đủ sâu (cánh tay trên nằm ngang, cẳng tay thẳng đứng), độ cao vai ≈ chiều dài cẳng
  tay ≈ 45–50% chiều dài cả tay. Đạt ≥ 75% quãng đường đó (vai hạ còn ≤ 0,625) là `valid`.
Không giữ góc khuỷu làm tín hiệu dự phòng, vì góc khuỷu cần cả cổ tay nên không đo được khi `shoulderLift` không đo
được.

### 6c. Ngưỡng luật squat (R04, chỉnh trên dev)

- `squat.torsoLean`: thân đổ trước hơn cẳng chân **> 35°** ở vùng đáy. Lý do: người đùi dài phải đổ thân thêm
  khoảng 15–20° để giữ trọng tâm trên bàn chân (khác biệt nhân trắc, không phải lỗi). Thêm vào đó, góc 2D lệch
  khoảng 10–15° khi máy hơi chéo. 25° báo lỗi trên cả clip tốt.
- `squat.heelsLifting`: gót cao hơn mốc lúc đứng **> 0,10 chiều dài thân** (≈ 5 cm). Trên clip squat tốt của dev,
  nhiễu điểm gót/mũi chân của MediaPipe đã xuống tới −0,065…−0,085 (phân vị 5%), nên ngưỡng −0,05 của bản nháp nằm
  trong nhiễu.

### 7. Tương thích

- Bài **không** khai báo `counter` giữ nguyên bộ đếm R03 (pha tuyệt đối + `repSequence`). R04 chuyển squat, push-up,
  lunge, sit-up, lateral raise (rep) và cập nhật plank (hold).
- Schema và `checkExercise` kiểm: tín hiệu trỏ tới `angles` có thật; mỗi danh sách tín hiệu khác rỗng; `altViews`
  không chứa `camera.view`; `baseline` chỉ có ở `relativeOffset`.

### 8. Bổ sung R06: cổng tư thế v2, chặn góc máy sai, tập tại chỗ, ngưỡng nhiễu (QC-R04)

Nguyên tắc chung của QC-R04: **không thấy rõ thì không đếm**, và `minAmplitude` là ngưỡng nhiễu, không phải ngưỡng chất
lượng. Mọi số dưới đây có lý do vật lý/giải phẫu hoặc là số đo nhiễu, đo trên dev (holdout không được mở).

#### 8.1. Cổng tư thế v2 (`posture.ts`, `POSTURE_V2`)

- Mọi ngưỡng là góc hoặc bội số **chiều dài thân của chính người đó** (vai giữa – hông giữa), đo trên toạ độ đã sửa
  tỉ lệ khung hình. Đứng xa hay gần, khung 720×1280 hay 1080×2400 đều cho cùng kết quả (test "standing still while the
  camera is far away or close", "accepts a push-up plank at any distance").
- Mọi họ tư thế cần thấy rõ thân (vai và hông). Thiếu thân thì cổng không mở.
- `horizontalProne` (push-up, plank): **bỏ nhánh chính diện**. Chỉ còn nhìn nghiêng: vai–cổ chân gần nằm ngang
  (≤ 35°), cách nhau ≥ 1,5 thân, cổ tay không giơ cao hơn vai quá 0,25 thân. Hông võng/nhô vẫn qua cổng (đó là lỗi
  form, không phải tư thế khác).
- `supine` (sit-up, mới ở R06; trước đó sit-up không có cổng): hông–cổ chân gần nằm ngang (≤ 35°), cổ chân cách hông
  theo phương ngang ≥ 0,4 thân. Kéo gót sát mông vẫn còn khoảng nửa đùi (≈ 0,4 thân); gập bụng w20 đo được 0,64–0,82.
  Ngồi ghế và đứng bị loại vì độ nghiêng hông–cổ chân. Sit-up cần thêm `ankle` trong `required`.
- `standingUpright`: thân lệch dọc ≤ 60°, cổ chân thấp hơn hông ≥ 0,5 thân, hông thấp hơn gối không quá 0,3 thân
  (squat sâu).

#### 8.2. Góc máy không có tín hiệu thì không đếm

Khi `VIEW_MISMATCH` đang bật (bài không có `counter.signals` cho góc máy đang thấy), engine không đếm, không chấm, bỏ
chu kỳ đang dở; coach nhắc xoay máy. `selectSignal` chỉ dùng tín hiệu của góc máy hiện tại, không lấy tín hiệu của góc
khác làm dự phòng. Ví dụ: push-up quay chính diện, lunge quay chính diện (w05/w20) cho 0 rep.

#### 8.3. Tập tại chỗ: đi lại, bước chân, cúi nhặt đồ

- **`TravelMonitor`** (chỉ họ `standingUpright`): khoảng chạy ngang của hông giữa trong 4 s, tính bằng chiều dài thân.
  Vượt **2,0** thân thì coi là đang đi lại; dưới **1,7** thì hết (trễ để một hiệp lunge có thể tiếp ngay sau khi đi).
  Lý do: squat trên dev chạy ngang ≤ 0,5 thân, lunge bước tới ≤ 1,56 thân (w05/w16/w19/w20, cửa sổ 4 s); đi chậm
  0,5 m/s đi được 2 m ≈ 4 thân trong 4 s. Ngưỡng vào cao hơn lunge lớn nhất khoảng 30%. Khi đang đi lại, cổng coi như
  không đạt và bộ đếm bỏ ngay cả chu kỳ đang dở lẫn rep chờ ghép cặp (không đợi 1 s mất tư thế).
- **`counter.maxHipDrift`** (squat 0,5 thân): chu kỳ mà hông lúc kết thúc lệch khỏi chỗ bắt đầu hơn 0,5 thân là một
  bước chân, không phải rep. Đo trên dev: squat lệch p99 0,29, lớn nhất 0,41; một bước đi 0,8 m/s lệch khoảng 0,75.
  Lunge không dùng (bước tới rồi về là động tác).
- **Lunge `tempo.minRepMs` 700**: pha đu chân khi đi chỉ khoảng 0,45 s; lunge trên dev dài 0,87–2,7 s.
- **`counter.peakLimits`** (squat: `torsoTilt ≤ 75°`): chu kỳ nằm ngoài giới hạn quá `postureGate.okAfterMs`
  (300 ms, cùng thời gian cổng cần để nhận một tư thế) là động tác khác và bị bỏ. Ở đáy 230 rep squat nhìn nghiêng của
  dev, thân đổ trước lớn nhất **66°** (s007, người đùi dài); cúi gập nhặt đồ dưới sàn đưa thân tới 80–90°. Thử cách
  chung hơn ("tư thế hỏng 300 ms giữa rep thì bỏ rep") làm sai thêm 6 clip dev (4 squat, 1 lunge, 1 push-up: ở đáy
  rep thật, thân đổ quá ngưỡng đứng 60° hoặc hông xuống thấp hơn gối), nên chỉ giữ giới hạn khai báo theo bài.

#### 8.4. `minAmplitude` = 3 × ngưỡng nhiễu (`yarn noise:fixtures`, `tools/fixtures/noise.ts`)

- Với mỗi clip dev đúng setup (clip rep và clip nghỉ), engine chạy như trong app; đọc tín hiệu đã làm mượt ở các frame
  cổng tư thế đạt và góc máy có tín hiệu đó, **lúc nghỉ**: cả clip nghỉ, và đoạn trước rep đầu / sau rep cuối của clip
  rep (cửa sổ R06 làm mọi clip dev bắt đầu và kết thúc ở tư thế nghỉ). Rep được tìm bằng một bộ đếm thăm dò có
  `minAmplitude` = 50% khoảng ROM, để đoạn nghỉ không phụ thuộc vào chính giá trị đang đo.
- Tách tín hiệu thành phần chậm (trung vị chạy 0,5 s, là cử động của người) và phần còn lại (rung của bộ nhận dạng).
  Chỉ lấy các cửa sổ 1 s mà phần chậm thay đổi < 10% khoảng ROM (người đứng yên). Nhiễu = phân vị 99 của biên độ
  đỉnh–đỉnh của phần rung trong các cửa sổ đó: dao động lớn nhất mà rung đơn thuần tạo ra trong khoảng nửa rep.
- `minAmplitude` = 3 × nhiễu, làm tròn lên (độ: số nguyên; thang `rest`: 0,01). Một chu kỳ do rung tạo ra nhỏ hơn chu
  kỳ nhỏ nhất được đếm ba lần. Test `tools/fixtures/__tests__/noise.test.ts` kiểm nội dung khớp số đo.
- **Sửa ở R07 (ADR-0006):** nhiễu đo trên landmark của **bộ nhận dạng chạy trong app** (`mp-full`, bản xuất phát lại
  `fixtures/**/<id>.mp-full.landmarks.json.gz`; `yarn noise:fixtures --detector mp-full`), không còn trên fixture
  MediaPipe Python. Hằng `APP_DETECTOR` trong `tools/fixtures/evalLib.ts` chọn bộ này cho test. Giá trị đổi: squat
  nhìn ngang `knee` 20 → 22 (nhiễu 7,0°), lunge `knee` 30 → 45 (nhiễu 14,8°: chân sau bị chân trước che khi nhìn ngang,
  gối sau rung mạnh), sit-up `torsoRise` 15 → 12 (4,0°), `hip` 14 → 17 (5,6°). Các tín hiệu khác giữ nguyên vì 3 × nhiễu
  mp-full làm tròn lên ra đúng giá trị cũ.
- Chất lượng (`valid`/`partial`) chỉ do ROM mục tiêu. Rep nông (squat 1/4, gập bụng) được đếm là `partial`.
- Test chống đếm đôi (`doubleCount.test.ts`) chạy ở nhiễu landmark 0,7% chiều cao người, mức cho cùng ngưỡng nhiễu gối
  (6,5°) với clip thật, và gấp đôi mức đó. Bản R04 dùng 2–3%, gấp 3–4,5 lần nhiễu thật.

#### 8.5. Sit-up: tín hiệu đầu–hông–gối

- Tín hiệu theo thứ tự: `headHip` (góc mũi–hông–gối, giảm khi gập người), `torsoRise` (độ nghiêng hông→vai so với
  phương ngang), `hip` (góc vai–hông–gối, dự phòng). Engine dùng tín hiệu đầu tiên thấy được.
- QC-R04 gợi ý "độ cao vai so với hông, thang `rest`". Khi nằm, độ cao đó ≈ 0, chia cho giá trị nghỉ ≈ 0 thì vô nghĩa;
  độ cao vai so với hông theo chiều dài thân chính là sin của `torsoRise`, nên dùng dạng góc. Nhưng trên các hiệp gập
  bụng w20, vai chỉ nhấc 6–16° trong khi nhiễu `torsoRise` là 4,9° (3 × = 15): không tách được. Góc mũi–hông–gối giảm
  25–30° ở cùng các lần gập, nhiễu 5,8° (3 × = 18): tách rõ, vì khi gập bụng phần trên cuộn lại, đầu đi xa nhất.
- Chỉ gập cổ (không nhấc vai): mũi di chuyển khoảng 0,12 m ở cách hông khoảng 0,75 m, tức ≈ 9°, dưới ngưỡng 18°.
- ROM `headHip` 115° → 30°: nằm co gối (đùi nghiêng khoảng 45°) góc mũi–hông–gối khoảng 115°; sit-up đủ đưa ngực về
  sát đùi, khoảng 30°. `minPct` 70.
- Dùng điểm mũi: điểm mặt duy nhất fixture và app giữ lại (luật 4 bỏ các điểm mặt chi tiết 1–10).

#### 8.6. Giới hạn đã biết

- Người bắt đầu đi ngay từ frame đầu (engine chưa có lịch sử) có thể tạo một chu kỳ dở trước khi khoảng chạy vượt
  2 thân; test đi lại bắt đầu bằng 2 s đứng yên, như lúc app đã chạy giữa hai hiệp.
- `peakLimits` mới có cho squat. Bài mới đứng tại chỗ cần cân nhắc giới hạn tương tự.

## Các lựa chọn đã cân nhắc

- **Giữ ngưỡng tuyệt đối, chỉnh số cho từng góc máy.** Không giải quyết được người tập không duỗi hết, và mỗi người,
  mỗi vị trí đặt máy cần một bộ số khác. Loại.
- **Chuẩn hoá theo đường bao chạy (min/max trượt) cho cả hai ngưỡng.** Như nguyên mẫu của QC. Đếm tốt, nhưng ngưỡng vào
  tương đối làm rep nông sau một rep sâu bị bỏ (không còn `partial`), và rep đầu cần biết biên độ trước. Chọn lai:
  ngưỡng vào tuyệt đối tối thiểu, ngưỡng ra tương đối.
- **Chỉ dùng tư thế bắt đầu làm cổng chống rep ảo.** Không phân biệt được "đứng yên rồi cúi nhặt đồ". Loại, giữ làm
  mốc hiệu chỉnh.
- **Học máy (phân loại chu kỳ).** Cần dữ liệu lớn, khó giải thích và khó kiểm chứng trên Node. Để sau M2 nếu cần.

## Hệ quả

- Đếm được người tập nhanh, không duỗi hết, nhìn chính diện (squat). Rep nông được đếm và gắn `partial`.
- Rep 1 của mỗi hiệp báo chậm một chu kỳ; hiệp một rep không được đếm.
- Một rep có thể mất khi đổi góc máy hoặc mất khớp chính giữa chừng.
- Mỗi bài mới phải khai báo tín hiệu, `minAmplitude`, `rom` kèm lý do giải phẫu; bài chưa khai báo vẫn chạy bộ đếm cũ
  và (theo M2-9) hiện nhãn "Thử nghiệm" cho tới khi được kiểm chứng.
