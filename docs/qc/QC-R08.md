# QC-R08 — điểm nghẽn thật nằm ở đường ống camera và độ nhạy khung/s của bộ đếm

- Người chấm: PM/QC · Ngày: 07/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `d1d3481` (code cuối `bd709a4`).
- Cổng thiết bị (luật 13): run Device 47667563263 trên `d1d3481` xanh. Gồm `device-smoke` (measure 300 s, screens) và `device-replay` (16 shard). CI cũng xanh. Round đóng được về mặt cổng.

## QC tự chạy lại

Lệnh: `yarn tsx tools/fixtures/eval.ts --detector <d> --split dev --json`. Số dưới đây chỉ tính clip quay đúng setup, nhóm lõi squat + push-up (48 lượt chấm rep), cộng thêm plank.

| Nguồn landmark | Lõi đúng | Clip lõi đếm sai | Giữ plank lệch tối đa | Toàn dev |
|---|---|---|---|---|
| `mediapipe` (fixture Python, chuẩn tham chiếu) | **44/48 ✓** | push-up s016-bad 17→15; squat s002-good-front 13→12, s002-good-side 14→13, s003-bad 22→21 | 0,3 s | 64/71 |
| `mp-full` (export app, HEAD) | 42/48 | 4 clip trên + squat s003-good 19→18, s016-bad 12→11 | 0,3 s | 63/71 |
| `mlkit` (export app đã commit) | 42/48 | push-up s004-bad 7→8, s013-bad 11→15, s016-good 16→15; squat s002-good-front, s003-bad 22→19, s003-good | **13,8 s ✗** (825280-b) | 58/71 |

Sai lệch so với round log R08:

1. **"Giữ lệch tối đa 0,8 s" là trung vị của 3 lần phát lại.** Bản export `mlkit` đã commit, chính bản dùng để tinh chỉnh `minAmplitude`, cho plank 825280-b lệch **13,8 s**, gấp 9 lần ngưỡng 1,5 s. Mỗi người tập chỉ có một lần chạy. Với bộ nhận dạng không tất định, ngưỡng an toàn (rep ảo, thời gian giữ) phải tính trên **lần xấu nhất**, không phải trung vị.
2. Round log ghi "3 clip lõi trượt cả trên fixture Python". Thực tế là **4 clip**, thêm push-up s016-bad 17→15.
3. `mp-full` 43/48 là số ở `2cb08ac`. Tại HEAD còn **42/48**, vì `minAmplitude` đã chuyển sang theo nhiễu ML Kit.
4. Round log ghi "lịch Test Lab hằng đêm chạy trên `main` tốn lượt". Điều này sai: `main` chỉ có `ci.yml`, nên lịch chưa từng chạy. Tuy vậy lịch **sẽ chạy ngay khi merge**, nên phải gỡ trước khi merge.
5. Số `device-replay` của R08 ghi "bd709a4 (merge ref 162b4d7)", nhưng run Device của `bd709a4` trên PR là 47662688713 và đã bị huỷ (cancelled). Từ nay mọi số đo phải kèm **run id**.

## Thí nghiệm của QC: bộ đếm ở đúng khung/s máy thật đưa ra

R08 chọn `mlkit` theo độ chính xác đo bằng phát lại khoảng 30 khung/s. Nhưng trên A38, camera chỉ đưa **10,9 khung/s** với mọi ứng viên nhanh. Câu hỏi đúng là: ở tốc độ máy thật đưa ra, bộ đếm đạt bao nhiêu?

Cách làm: lấy mẫu thưa landmark của từng nguồn xuống N khung/s, khoảng cách giữa các khung dao động ngẫu nhiên ±20%. Chạy 3 seed, chấm nhóm lõi trên dev đúng setup. Clip gốc có 15–30 khung/s. Script tạm, không commit.

| Khung/s | `mediapipe` | `mp-full` | `mp-lite` | `mlkit` |
|---|---|---|---|---|
| gốc (có dao động) | 44 | 42 | 42 | 42 · **1/3 seed có 3 rep ảo** |
| 15 | 43 | 41–42 | 40–42 | 40–42 |
| 12 | 41–42 | 41 | 40–42 | 39–40 |
| 10 | 42 | 42 | 41 | **38** · **3 rep ảo** |
| 8 | 41–42 | 40 | 38–41 | 37–39 · **3 rep ảo** |
| 6 | 40 | 39 | 38 | 37 |

Ở mọi mức từ 7 khung/s trở lên: MediaPipe 0 rep ảo, giữ plank lệch ≤ 0,6 s. ML Kit giữ lệch 13,8 s ở mọi mức.

Kết luận:

1. **Ở tốc độ thật của A38 (~11 khung/s), ML Kit chỉ đạt khoảng 38–40/48 (79–83%).** Nó còn sinh rep ảo trên clip âm `neg-mmfit-w16-rest1`: 3 rep ở 10 khung/s. Như vậy là vi phạm luật cứng "0 rep ảo". Lựa chọn của R08 dựa trên tốc độ phát lại mà điện thoại không bao giờ đạt được.
2. **`mp-full` giảm nhẹ:** 41–42/48 ở 10–15 khung/s, 0 rep ảo, giữ lệch ≤ 0,5 s. Nó tất định (C2 = 0). Precision lỗi push-up là 94%, trong khi ML Kit chỉ 53%.
3. **Chính bộ đếm nhạy với khung/s.** Ngay cả chuẩn tham chiếu cũng mất 1–3 clip khi xuống 10–12 khung/s. Các clip đổi khi xuống 10 khung/s:
   - fixture Python: push-up s016-good 16→15, squat s003-good 19→18;
   - `mp-full`: push-up s016-good 16→15;
   - `mlkit`: thêm push-up s001-good 12→14, s002-bad 14→13, s016-bad 17→14, sit-up w19-s1 và w20-s3.

   Phải sửa trong TS core, độc lập với bộ nhận dạng, vì điện thoại tầm thấp sẽ luôn chạy ở 10–15 khung/s.
4. **Mức trần 10,9 khung/s không do model.** ML Kit suy luận p50 56 ms, `mp-full-gpu` 59 ms. Cùng điện thoại đó, phát lại ML Kit đạt 30,3 khung/s.

   Giả thuyết của QC (cần builder chứng minh): khung camera bị giữ tới khi phát hiện xong. Chuyển đổi (9–17 ms) cộng suy luận (~60 ms) mất khoảng 70–76 ms, lỡ mốc khung thứ 2 (66 ms) nên rơi vào khung thứ 3, tức khoảng 10 khung/s.

   Sửa theo hướng: nhả khung ngay sau khi chép, rồi chuyển đổi khung N+1 trong lúc suy luận khung N. Khi đó chu kỳ chỉ còn bị suy luận giới hạn (~60 ms), rơi vào mỗi khung thứ 2, tức khoảng **15 khung/s**.

## Quyết định PM

1. **ADR-0006 vòng 3: `mp-full` chạy GPU là bộ nhận dạng mặc định.**
   - Lý do: đúng hơn ở tốc độ máy thật, tất định, M1-7 push-up đạt, không rep ảo.
   - Chuỗi dự phòng: GPU không khởi tạo được thì chuyển `mp-full` CPU. Sau 3 s khởi động mà vẫn dưới 10 khung/s thì chuyển `mlkit`. Ghi `GFE_DIAG` cục bộ, không gửi đi đâu.
   - Luật R07/R08 "không ứng viên MediaPipe nào qua C3 thì chốt `mlkit`" bị thay. Ngưỡng C3 cũ (≥ 15 khung/s, p95 ≤ 80 ms) là số PM tự đặt, không có bằng chứng gắn với độ chính xác. Lỗi đó thuộc về PM.
2. **C3 mới, rút từ bằng chứng.** Ghi vào ADR-0006 và `MILESTONES.md` (MT-7) trước khi đo:
   - **f_op** = khung/s camera thật trên máy yếu nhất. Yêu cầu f_op ≥ 10, mục tiêu 15. Dưới 10 khung/s, mọi bộ nhận dạng mất ≥ 2 clip lõi.
   - Độ trễ từ timestamp cảm biến tới sự kiện: p95 ≤ 250 ms.
   - Giữ nguyên: 0 khung đứng > 700 ms, JS p95 ≤ 100 ms, bộ nhớ tăng ≤ 30 MB sau 5 phút.
   - Bỏ ngưỡng "suy luận p95 ≤ 80 ms". Suy luận chậm chỉ có hại qua f_op và độ trễ, mà hai thứ đó đã được đo trực tiếp.
3. **Máy thật chỉ đo một lần, ở lần Test Lab cuối trước M6-6** (quyết định của anh Sơn).
   - Đến lúc đó, ADR-0006 vòng 3 là **chốt có điều kiện**. Căn cứ:
     - số máy thật R08: A38 `mp-full-gpu` suy luận p50 59 ms, p95 88 ms;
     - tỉ lệ tăng tốc đường ống đo trên emulator;
     - chuỗi dự phòng ở mục 1.
   - Các AC máy thật (🤖) ghi "chờ lần chạy cuối", không tính FAIL.
   - Huỷ lượt Test Lab hẹn 08:30 UTC 07/12. Gỡ `schedule:` khỏi `test-lab.yml` trước khi merge.
4. **Sửa đường ống camera** theo mục 4 phần kết luận. Builder phải chứng minh nguyên nhân bằng số đo trước, rồi mới sửa.
5. **Bộ đếm chịu được khung/s thấp.** Đưa phép lấy mẫu thưa có seed vào `eval:fixtures` (`--fps`, `--jitter`, `--seed`). Sửa gốc trong core, không vá theo từng clip.
6. **Cổng dev để PM giao holdout v3.** Viết trước, chấm trên export `mp-full`:
   - **G1** — phát lại tốc độ gốc: lõi ≥ 44/48. Từng bài 0 rep ảo, sai số ≤ 5%. Plank giữ ≤ 1,5 s.
   - **G2** — ở 12 và 10 khung/s (3 seed, tính **seed xấu nhất**): lõi ≥ 43/48, 0 rep ảo, sai số ≤ 5%, giữ ≤ 1,5 s.
   - **G3** — precision lỗi push-up ≥ 80% ở tốc độ gốc và ở 12 khung/s.
   - **G4** — 3 lần phát lại cho kết quả giống hệt nhau.

   Holdout v3 sẽ được chấm ở cả tốc độ gốc và 10 khung/s.
7. **M1-6 sửa câu chữ.** Chấm thêm ở f_op. Rep ảo và thời gian giữ tính trên lần xấu nhất, không dùng trung vị.

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M0-1 … M0-8 | PASS (giữ) |
| M1-1 … M1-5, M1-8 | PASS (giữ) |
| M1-6 | FAIL trên dev: `mlkit` 42/48, plank 13,8 s ở export đã commit. Holdout chưa đo |
| M1-7 | FAIL trên `mlkit` (precision push-up 53%). `mp-full` đạt 94% trên dev |
| M1-9 | MỞ LẠI: ADR-0006 vòng 3 |
| MT-1, MT-6 | PASS (giữ) |
| MT-2, MT-3, MT-4, MT-8 | PASS (giữ). Cổng luật 13 xanh trên `d1d3481` |
| MT-5 | PASS: workflow đúng, chạy tay. Lịch hằng đêm phải gỡ |
| MT-7 🤖 | Chờ lần chạy cuối, theo C3 mới |

## Việc của anh Sơn

- Xoá hai nhánh nháp `qc/test-lab-fix` và `qc/testlab-run` tại https://github.com/vansyson1308/gym-for-everyone/branches (proxy của QC không xoá được).

## Bổ sung sau phản biện (07/12/2026, thay mục 1, 2, 6 của "Quyết định PM")

Anh Sơn yêu cầu tính cho mọi máy Android và iOS, không chỉ hai máy OPPO. PM lập 4 nhóm nghiên cứu/phản biện độc lập (iOS, Android, hạ tầng thử, red-team). Red-team chạy lại bảng khung/s ở trên, ra cùng kết quả (±1 clip). Các phát hiện đã được PM kiểm lại trong repo.

### Những gì QC-R08 bản đầu đã sai hoặc thiếu

1. **iOS chưa từng được đo.** App iOS chạy Apple Vision: 19 khớp, không có gót (`heel`) và mũi chân (`foot_index`).
   - Đo không được: plank `kneeClearance` cần `foot_index`. Red-team mô phỏng Apple Vision trên fixture: plank lệch **82,2 s** (ngưỡng 1,5 s), app không bao giờ tính giữ. `squat.heelsLifting` tắt, `calf-raise` không chạy được.
   - Không có gì chặn bài khi nguồn thiếu khớp: `requiresLandmarks` chỉ được kiểm cú pháp (`checkExercise.ts`).
   - iOS dùng `Date.now()` thay timestamp của khung, tạo `VNDetectHumanBodyPoseRequest` mới mỗi khung. CI iOS chỉ build simulator, không có phát lại, không có số đo.
2. **Mọi số hiệu năng chỉ từ một họ chip:** MediaTek + GPU Mali (A38, A79, cả máy A6 Pro). Chưa có Adreno (Snapdragon), Xclipse (Exynos), PowerVR (Unisoc, Helio đời thấp), máy RAM ≤ 3 GB, iPhone.
3. **GPU Android có thể chưa chạy đúng đường nhanh.** App target SDK 36 nhưng không khai `<uses-native-library android:name="libOpenCL.so" android:required="false"/>`. Từ Android 12, thiếu dòng này thì app không nạp được OpenCL của hãng, MediaPipe rơi về OpenGL. Số "GPU 59 ms" của A38 có thể là đường chậm.
4. **Chuỗi dự phòng của PM kết thúc ở ML Kit, bộ đã trượt luật cứng** (rep ảo ở 10 khung/s, plank lệch 13,8 s). Nhiễu ML Kit cao hơn `mp-full` khoảng 1,5 lần. Nếu `minAmplitude` chỉnh theo `mp-full` thì ML Kit còn tệ hơn: 37/48 ở 10 khung/s, có rep ảo. Hạ xuống "bộ tệ hơn" khi máy yếu là sai hướng.
5. **Ngưỡng 10 khung/s không có điểm gãy đo được.**
   - `mp-full` ở 12 khung/s còn tệ hơn ở 10. Điểm gãy thật gần 8 khung/s.
   - Đường ống "khung mới nhất" chỉ cho các mức 30/n: 30, 15, 10, 7,5. Phòng tối làm camera tụt 15 khung/s thì máy tụt xuống 7,5.
   - Tạo GPU trên A38 mất 8 s, nên luật "sau 3 s khởi động" không dùng được.
6. **Luật "0 rep ảo" mong manh và cổng 48 clip có độ nhiễu thống kê lớn.**
   - Thêm nhiễu σ = 0,004 vào `mp-full` là có rep ảo ở 10 khung/s. Mọi rep ảo đến từ một clip: `neg-mmfit-w16-rest1`.
   - 48 clip lõi đến từ 12 người. Khoảng tin cậy 95% của 44/48 là 80–97%.
   - Lấy mẫu thưa landmark là mô phỏng lạc quan: không có mờ chuyển động, nhiễu thiếu sáng.
7. **Phạm vi R09 bản đầu quá tải** (6 luồng việc lớn).

### Nguyên tắc mới: "vùng hỗ trợ đo được"

Không thể đo hết mọi máy. Cách làm:
1. Định nghĩa một **vùng hỗ trợ** bằng các thông số đo được: khung/s thật f_op, nhiễu landmark, bộ khớp nguồn có.
2. Chứng minh độ chính xác trong cả vùng bằng mô phỏng có kiểm soát (G1–G5).
3. App tự đo các thông số đó trên máy người dùng và chọn chế độ. Ra ngoài vùng thì chuyển **chế độ an toàn**, không đếm sai.
4. Lần chạy máy thật cuối kiểm vùng đó bằng ma trận máy đa dạng: mỗi họ GPU, mỗi hệ điều hành.

### Quyết định PM (thay mục 1, 2, 6)

1. **Một họ model cho cả hai nền tảng: MediaPipe Pose Landmarker full** (cùng file `.task` với fixture).
   - Android: GPU (có OpenCL), rồi CPU full, rồi CPU lite.
   - iOS: MediaPipe iOS thay Apple Vision. Apple Vision chỉ còn là dự phòng cuối, chạy với bảng khớp riêng (ADR-0008).
2. **Mọi mắt xích dự phòng phải tự đạt G2 và G5 với hồ sơ nhiễu riêng, và chỉ được dùng khi f_op của nó ≥ f_min.**
   - Mắt xích trượt G3 thì tắt luật lỗi form có giọng, chỉ đếm rep. Ví dụ `mp-lite`: precision push-up 69%.
   - Điểm cuối là **chế độ hẹn giờ**: HLV đếm theo nhịp và thời gian, không chấm rep, nói rõ cho người tập.
   - **ML Kit ra khỏi chuỗi.** Dữ liệu đã đủ: rep ảo ở 10 khung/s, nhiễu cao gấp 1,5 lần, plank lệch 13,8 s. Gỡ khỏi bản phát hành ở R10.
3. **Ngưỡng chuyển chế độ rút từ số đo, không đặt tay.**
   - f_min = mức khung/s thấp nhất (trong 30/n) mà cổng G2 còn đạt sau khi sửa bộ đếm.
   - Runtime: f_op < f_min kéo dài thì hạ cấu hình; vẫn không đủ thì chuyển chế độ hẹn giờ.
   - Chỉ đổi bộ nhận dạng giữa hai hiệp, có độ trễ chống dao động.
4. **Bộ đếm thích nghi nhiễu.**
   - Đo sàn nhiễu trong **tư thế bắt đầu của bài**, sau khi cổng tư thế đạt ≥ 1 s (push-up, plank đã vào tư thế). Không đo lúc đếm ngược đứng thẳng.
   - Thiếu mẫu thì dùng giá trị trong content.
   - `minAmplitude` hiệu lực = max(sàn trong bài, k × nhiễu đo được), và không vượt 50% biên độ ROM mục tiêu. Vượt thì chuyển chế độ hẹn giờ.
   - k chọn trên dữ liệu có chuyển động. k được commit kèm số leave-one-subject-out **trước** khi chạy G2/G5.
5. **Khớp theo nguồn.**
   - Core biết nguồn nào có khớp nào. Đo lường có điểm dự phòng (vd. `foot_index` thiếu thì dùng `ankle`) khi bài cho phép.
   - Bài hoặc luật không đo được thì bị chặn hoặc tắt, có lý do. Không bao giờ chạy im lặng mà sai.
6. **Cổng dev mới** (thay G1–G4 ở trên), chấm trên `mp-full`:
   - **G1** (tốc độ gốc): lõi ≥ 44/48; từng bài 0 rep ảo, sai số ≤ 5%; plank ≤ 1,5 s. Kèm bảng leave-one-subject-out.
   - **G2** — đường ống mô phỏng: camera {30; 15} khung/s, bộ nhận dạng bận L ms (L chốt trước trong ADR), khung mới nhất thắng, dao động timestamp ±20%, **10 seed cố định 1–10**.
     - Đạt ở 15 và 10 khung/s phát hiện, mỗi mức tính riêng:
       - lõi đúng tính theo **p10 qua 10 seed** ≥ 43/48;
       - rep ảo và thời gian giữ tính theo **seed xấu nhất**: 0 rep ảo, giữ ≤ 1,5 s;
       - sai số ≤ 5%.
     - f_min = mức thấp nhất trong {15; 10; 7,5; 5} mà các tiêu chí G2 còn đạt.
   - **G3**: precision lỗi push-up ≥ 80% ở tốc độ gốc và ở 10 khung/s.
   - **G4**: 3 lần phát lại giống hệt nhau.
   - **G5** — bền vững: nhiễu Gauss σ ∈ {0,002; 0,004} × {15; 10} khung/s × 10 seed.
     - 0 rep ảo ở mọi ô; lõi p10 ≥ 42/48 ở mọi ô.
     - Thêm các ô chỉ báo cáo, không được dùng để chỉnh tham số: nhiễu AR(1) và σ = 0,006.
     - Hồ sơ Apple Vision (bỏ khớp Apple Vision không có) chạy cùng bảng. Plank phải đo được hoặc bị chặn có lý do.
7. **Lần chạy máy thật cuối** (trước M6-6, ghi ở MT-11):
   - Android: mỗi họ GPU ít nhất một máy (Mali, Adreno, PowerVR/IMG, Xclipse), có máy RAM ≤ 3 GB và máy Android 8–10.
   - iOS: máy yếu nhất mà mức iOS tối thiểu cho cài (Podfile iOS 16 cho cài cả A11: iPhone 8/X), hoặc nâng mức tối thiểu bằng ADR; thêm A13 và một đời mới.
   - Mọi máy từ tầng A38 trở lên phải chạy được **chế độ đếm**, không được "đạt" nhờ rơi về chế độ hẹn giờ.
   - Gói Spark 5 lượt/ngày, nên chia 2 ngày.
   - iOS thật cần IPA ký: có thể phải có Apple Developer Program (99 USD/năm). Anh Sơn quyết khi tới bước đó.

### Chia round

- **R09 — lõi và công cụ đo** (không phụ thuộc thiết bị):
  - công cụ đo G1–G5;
  - khớp theo nguồn, sửa plank trên hồ sơ Apple Vision;
  - bộ đếm thích nghi nhiễu, chịu khung/s thấp;
  - timestamp cảm biến trên cả hai nền tảng;
  - ADR-0006 vòng 3 và bản khung ADR-0008;
  - gỡ lịch Test Lab.

  Vòng phản biện thứ hai đã chuyển dòng OpenCL và việc ghi delegate GPU sang R10, và bỏ việc đo ML Kit.
- **R10 — đường ống thiết bị:**
  - Android nhả khung sớm, worker bất đồng bộ;
  - dòng OpenCL trong manifest, ghi delegate GPU thực tế, `Build.SOC_MODEL` (API ≥ 31, máy cũ hơn ghi `Build.HARDWARE`), gỡ ML Kit khỏi bản phát hành;
  - MediaPipe iOS (spike SPM, runner arm64), phát lại iOS trong CI;
  - bộ điều khiển runtime: thăm dò lần đầu, kiểm GPU bằng ảnh avatar, nhiệt;
  - đóng gói lại APK, kiểm trang bộ nhớ 16 KB.
