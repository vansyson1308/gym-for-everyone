# QC-R04 — Milestone M1 phần 3 (bộ đếm thế hệ 2)

- Người chấm: PM/QC · Ngày: 05/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `83df34a`, CI run 47527231320 (6/6 xanh).

## Cách kiểm tra

- QC tự chạy lại `install --immutable`, lint, typecheck, test, `validate:content`, `eval:fixtures` trên `83df34a`. Bảng M1-6/M1-7 dev và holdout **khớp từng con số** với round log.
- Kỷ luật holdout: sau merge `63ac7ac` chỉ có một commit `83df34a`, và commit đó chỉ thêm `docs/rounds/R04.md`. File holdout trên `83df34a` giống hệt nhánh niêm phong `a4e8b00`. **Đạt.**
- Truy vết hai nguyên nhân lỗi chính trên holdout. Builder phân tích **đúng cả hai**:
  1. **Rep ảo push-up khi đứng.** `posture.ts`, nhánh "push-up chính diện" của `horizontalProne` chỉ đòi `wristY > shoulderY − 0.08` và vai đủ rộng. Người đứng buông tay thoả cả hai điều kiện.
  2. **Sit-up w20 đếm 0.** QC đo lại từ landmark:
     - người w20: góc hông chỉ dao động 108–134°, vai nâng ≤ 0,26 chiều dài đùi;
     - mọi người khác trong dev: 36–48° → 122–139°, vai nâng ~1,1 đùi.

     Người w20 gập thân rất ít, gần như gập bụng (crunch), nhưng dataset vẫn gọi là sit-up.
- Nhầm số nhỏ: log ghi "550 test" trên `63ac7ac`, nhưng trên commit cuối là **705 test**. Fixture holdout làm tăng số test sinh theo từng clip. Nhiều khả năng con số 550 được đo trước merge. Lần sau phải lấy số từ commit cuối.

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M1-1 → M1-4 | PASS | Bộ đếm v2 có test riêng (18 + 9), hành vi cũ giữ cho bài chưa khai báo `counter` |
| M1-5 | **PASS** | Đủ ≥ 2 clip từ ≥ 2 người cho 5 bài, ≥ 4 clip âm, holdout khác người. Plank: 2 người (Army 840093 ở dev, Air Force 825280 ở holdout). Các lỗ hổng của holdout v2 là lỗi PM, xem dưới |
| M1-6 | **FAIL** | Holdout đúng setup: 15/18 clip, sai số 16,8%, 9 rep ảo. **Dev cũng chưa đạt** (84% clip đúng) |
| M1-7 | **FAIL** | Dev: precision 34%, recall 31%. Holdout v2 không đo được |
| M1-8 | PASS | Coverage lines 95,38%; p99 0,04 ms/frame |
| M0-8 / M1-9 📱 | **Làm ngay ở vòng này** | Anh Sơn thử APK của `83df34a` trước khi ra prompt R05 |

**Đánh giá cách làm: tốt.** ADR viết trước code. Bộ đếm v2 có cấu trúc đúng. Đo holdout một lần, báo FAIL thật, phân tích từng clip, tự nêu thiên lệch khi xem lại nhãn. Lỗi tư duy duy nhất nằm ở cách chọn ngưỡng sit-up, xem mục 2 dưới.

**Tiến bộ thật so với R03** (cùng cách đo):

- squat chính diện trên holdout đếm 10/10 ở cả 6 hiệp;
- tổng sai số dev giảm còn 2,5%;
- giữ plank sai 0,3 s;
- push-up dương tính trên holdout đếm đúng 6/6 hiệp.

## Lỗi của PM (QC tự nhận)

Holdout v2 do QC niêm phong có ba lỗ hổng, nên không đo đủ được:

1. **Không có clip lỗi form**, vì toàn bộ clip lỗi thật (Mendeley) đã nằm ở dev. Hệ quả: M1-7 không đo được trên holdout.
2. **Squat chỉ có góc chính diện.** Góc chính của squat là nhìn ngang, nhưng holdout không có clip nào.
3. **Lunge chỉ có góc chính diện**, tức lệch setup. Lunge không có bằng chứng holdout nào được tính.

Holdout v3 phải khắc phục cả ba (mục "Dữ liệu").

## Phân tích của QC

1. **Rep ảo là lỗi nặng nhất về niềm tin.** App đếm push-up khi người dùng đang đứng thì người dùng không bao giờ tin con số nữa. Nguyên tắc chốt: **không thấy rõ thì không đếm.**
   - Thiếu một rep, coach có thể bù bằng câu "Rep vừa rồi chưa rõ, làm thêm một cái nhé".
   - Rep ảo thì không bù được.
2. **`minAmplitude` sit-up 35° trái với chính ADR-0004.** ADR định nghĩa nó là "biên độ nhỏ nhất mà người quan sát vẫn gọi là một lần làm động tác", tức là **ngưỡng nhiễu**, không phải ngưỡng chất lượng. Người chấm dataset gọi các lần gập của w20 là sit-up. Vậy app phải:
   - đếm các lần đó là `partial`;
   - nhắc "lên cao hơn chút";
   - không được im lặng trả về 0.

   Đây đúng là điểm khác biệt sản phẩm mà QC-R03 đã chốt.
3. **Luật form chỉ đáng phát ra loa khi đo được bằng 2D đáng tin.**
   - `heelsLifting`: nhiễu điểm gót ±0,08 thân, trong khi tín hiệu thật chỉ ≤ 0,064. Với camera điện thoại 2D, lỗi này **không đo được**. Ép đo sẽ ra cảnh báo ảo.
   - `torsoLean` báo ảo ở clip tốt (s007-good). Lỗi thật trong clip "bad" của Mendeley lại là cúi đầu xuống gối, lưng tròn.

   Nhãn lỗi phải theo một **bảng phân loại lỗi** có định nghĩa rõ, viết trước khi gắn nhãn. Lỗi nào không đo tin cậy được thì không đưa vào giọng nói.
4. **Holdout là tài nguyên hiếm.** Mỗi lần đo là đốt một bộ. Từ R05: **chỉ được đo holdout khi dev đã đạt M1-6 và M1-7 có biên độ an toàn.** Chưa đạt thì round chỉ báo cáo dev.
5. **Mép clip** gây 5/10 lỗi trên dev, nhưng trong app mỗi hiệp luôn bắt đầu ở tư thế nghỉ sau đếm ngược 3-2-1. Vì vậy clip đánh giá phải **bắt đầu và kết thúc ở tư thế nghỉ**:
   - builder chọn trim bằng mắt;
   - ghi lý do trong nhãn;
   - không nhìn kết quả engine khi chọn.

   Không nới tiêu chí chấm để bù lỗi mép.

## Quyết định PM

- **Holdout v2 đã đo → chuyển sang dev** (31 clip, PM làm trong lượt QC này). Builder được dùng tự do ở R05, kể cả sit-up w20 và các đoạn nghỉ có rep ảo.
- Nhánh `data/holdout-v2` giữ nguyên để truy vết. Không merge lại.
- **Holdout v3 do PM niêm phong trước R05** (nhánh `data/holdout-v3`), gồm:
  - Mendeley: những người chưa dùng (dataset có 26 người, dev mới dùng 8), squat và push-up nhìn ngang, cả clip tốt lẫn clip có lỗi;
  - MM-Fit: các buổi trong tập kiểm tra tác giả để riêng mà chưa dùng;
  - clip âm khó: đứng vung tay, đi lại, cúi nhặt đồ;
  - lunge và plank đúng setup nếu tìm được nguồn hợp lệ.
- **Hướng bộ đếm/luật form (dời sang R06**, xem "Cập nhật sau thử APK"):
  1. Cổng tư thế v2: bất biến theo tỉ lệ, bỏ nhánh push-up chính diện. `VIEW_MISMATCH` chặn đếm với bài không có tín hiệu cho góc đang thấy. Thêm test âm "đứng vung tay".
  2. `minAmplitude` mọi bài lấy theo ngưỡng nhiễu đo trên clip nghỉ/âm. Chất lượng do ROM mục tiêu quyết định. Sit-up thêm tín hiệu độ cao vai so với hông.
  3. `docs/FAULT_TAXONOMY.md` (bảng phân loại lỗi): định nghĩa từng lỗi, cách nhận bằng mắt, mức an toàn, mức đo được bằng 2D. Gắn lại nhãn lỗi Mendeley trước khi chỉnh luật, trong commit riêng. Tắt `heelsLifting` khỏi giọng nói. Luật cúi đầu so với mốc cá nhân chỉ bật nếu tách được trên dev.
  4. Trim mép clip dev theo quy tắc ở mục 5.
  5. Chỉ đo holdout v3 khi dev đạt.

## Cập nhật sau thử APK (05/12/2026)

- **Kết quả máy thật:** Oppo A6 Pro (MediaTek, Mali-G57). Vừa mở camera demo đã khựng rồi đơ hẳn. **M0-8 FAIL.** Bộ câu hỏi thử không làm được.
- **Lỗi quy trình của PM:** kiểm thử trên thiết bị bị xếp ở M2-8 và M6-1, quá muộn. App đã qua 4 round mà chưa ai chạy nó như người dùng trước khi tới tay anh Sơn.
- **Phát hiện thêm:** mọi số M1-6/M1-7 đo trên landmark của MediaPipe Pose Landmarker, trong khi app Android dùng ML Kit, app iOS dùng Apple Vision. Độ chính xác trong app **chưa từng được đo**.
- **Quyết định:**
  - thêm milestone **MT — Phòng thử thiết bị** (`docs/MILESTONES.md`), làm ở R05;
  - bộ đếm/luật form ở mục "Quyết định PM" dời sang R06;
  - luật mới: không giao APK khi `device-smoke` và `device-replay` chưa xanh.

### 8 câu hỏi thử trên máy thật (dùng cho MT-7)

Đặt máy ngang hông, cách 2–3 m, thấy trọn người.

0. Máy gì, Android bản mấy?
1. Để camera demo chạy 5 phút, đi lại trong khung hình: app có văng, đơ, nóng máy không? Khung xương có bám người không?
2. Squat nhìn ngang, 2 lần × 10 rep đủ sâu: mỗi lần app đếm bao nhiêu, "Rep thiếu biên độ" bao nhiêu? Số 1 hiện sau rep 1 hay rep 2? Độ trễ đó có khó chịu không?
3. 5 squat nửa chừng: số rep và số "thiếu biên độ" tăng thế nào?
4. Squat quay mặt vào máy, 10 rep: app đếm bao nhiêu?
5. Push-up nhìn ngang, 2 lần × 10 rep (hoặc số rep làm thật): app đếm bao nhiêu?
6. Chọn push-up, đứng trước máy vung tay, đi lại 20 giây: app có đếm rep nào không?
7. Plank: nằm sấp 5 giây, rồi lên plank 20 giây (bấm đồng hồ riêng). Đồng hồ trong app có chạy lúc nằm sấp không? App báo bao nhiêu giây?
8. Có chữ nhắc nào sai, khó hiểu hoặc vô lý không?
