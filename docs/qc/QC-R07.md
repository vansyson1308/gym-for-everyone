# QC-R07 — chọn bộ nhận dạng (ADR-0006) + lần đầu chạy trên máy thật

- Người chấm: PM/QC · Ngày: 06/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `52f3f2c`; số đo của builder ở `5873641`.
- Máy thật: QC chạy Test Lab (run 47639604851) trên **OPPO A79 5G** (`OP573DL1`, MediaTek Dimensity, Mali-G57) và **OPPO A38** (`OP5759L1`, MediaTek Helio, Mali-G52), Android 14. Đây là hai máy gần nhất với Oppo A6 Pro của anh Sơn trong danh mục.

## Cách kiểm tra

- Thứ tự commit đúng như prompt R07 yêu cầu:
  - `e3bb716` (tiêu chí ADR-0006) có trước `1827c6b` (lần đo);
  - `c06f5d5` (tiêu chí mức độ) có trước `265d815` (gắn nhãn mức độ);
  - cả hai cặp trên đều có trước `01410a5` (eval).
- Workflow Test Lab có ba lỗi, QC sửa tạm trên nhánh nháp để lấy số. Builder phải sửa chính thức:
  1. **Không kéo được kết quả về.** Log gcloud chỉ ghi link console, không có `gs://`, nên `grep 'gs://'` rỗng và bước kéo bị bỏ qua mà không báo lỗi.
  2. **`gsutil cp -r` hỏng khi thư mục đích chưa có.** Phải tạo thư mục trước, rồi chép `…/*` vào.
  3. **Artifact chứa video.** `--directories-to-pull` kéo về cả thư mục `device-lab`, gồm clip MP4 của dataset và `video.mp4` quay màn hình máy (thấy mặt người trong clip). Đưa lên artifact là trái luật 3 và 4. QC đã xoá artifact đó. Từ nay artifact không được có `*.mp4`.
- Bảng phát lại trên máy thật lấy từ `device-report.md` theo từng máy. Hiệu năng camera do QC tính từ các dòng `GFE_PERF` trong logcat, 5 phút mỗi máy.

## Số đo trên máy thật (lần đầu tiên của dự án)

**Camera 5 phút, squat, `mp-full` (mặc định hiện tại):**

| Máy | Crash / ANR | Khung đứng > 700 ms | Khoảng trống lớn nhất | Phát hiện / s (p50) | Suy luận p50 / p95 | JS p95 |
|---|---|---|---|---|---|---|
| OPPO A79 5G | 0 / 0 | 0 | 450 ms | **8,0** | **116 / 187 ms** | 17 ms |
| OPPO A38 | 0 / 0 | 0 | 332 ms | **6,9** | **142 / 210 ms** | 17 ms |

**Phát lại** (4 clip Mendeley + 2 đoạn plank, mỗi bộ nhận dạng 1 lần):

| Máy · bộ nhận dạng | Đếm/giữ so nhãn | Suy luận p50 / p95 | Khung/s |
|---|---|---|---|
| A79 · `mlkit` | 3/4 clip (push-up s002-bad +1), plank lệch 0,3 s | 19–20 / 30–74 ms | 19–39 |
| A79 · `mp-lite` | 4/4, plank 0,3 s | 133–140 / 193–199 ms | 6,8–7,0 |
| A79 · `mp-full` | 4/4, plank 0,3 s | 150–153 / 217–224 ms | 6,3 |
| A38 · `mlkit` | 3/4 | 23–25 / 31–37 ms | 18–32 |
| A38 · `mp-lite` | 4/4 | 164–166 / 215–217 ms | 5,7–5,8 |
| A38 · `mp-full` | 4/4 | 197–199 / 257–263 ms | 4,9 |

Trên máy thật, `mp-full` và `mp-lite` đếm **đúng y như emulator và fixture**: tất định, cùng số. `mlkit` vẫn lệch.

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M0-8 🤖 | **PASS** | APK chạy camera 5 phút trên 2 máy MediaTek tầm thấp–trung: 0 crash, 0 ANR, 0 khung đứng > 700 ms. Lỗi đơ của Oppo đã sửa ở R05 (khung lớn, việc xếp hàng); nay có bằng chứng máy thật |
| MT-1 | **PASS** | Như trên |
| MT-5 | **PASS** (có điều kiện) | Pipeline chạy được trên máy thật, sau khi QC sửa tạm 2 lỗi kéo kết quả. Builder phải sửa chính thức (mục "Cách kiểm tra") |
| MT-7 | **FAIL** | Ngưỡng là fps phát hiện ≥ 15 và suy luận p95 ≤ 80 ms. Với `mp-full` chỉ đạt 8,0 / 6,9 khung/s và p95 187 / 210 ms |
| ADR-0006 | **Quyết định tạm bị lật** | Áp đúng luật đã commit với C3 máy thật: `mp-lite` và `mp-full` trượt C3, luật chọn `mlkit`. Nhưng xem "Phân tích" mục 2: phép đo C3 **chưa công bằng** với MediaPipe |
| M1-6 / M1-9 (dev, nhóm lõi) | **FAIL** | `mp-full` 43/48 = 89,6%, thiếu 1 clip. `mlkit` 40/48 |
| M1-7 (dev) | Đạt về số, **chưa đủ mẫu** | Precision 17/18 tốt. Recall 1/1 chỉ có **một** nhãn "rõ", nên chưa nói lên gì. Thêm nữa, 4 nhãn "nhẹ" là đúng 4 clip mà R06 đã biết engine bắt trượt: có nguy cơ thiên lệch khi gắn mức độ. Holdout v3 sẽ do PM gắn nhãn lỗi, không nhìn engine |
| M1-8 | PASS | 804 test xanh |

**Đánh giá: round tốt.**
- Tiêu chí được commit trước khi đo; luật chọn viết thành code, có test.
- Phát hiện và chặn lỗi phát lại chạy đôi.
- Thành thật về việc dev còn thiếu 1 clip.

Sai lầm lớn nhất của round là ở **thiết kế đo, không phải trung thực**. Emulator chạy x86 trên CPU máy chủ mạnh, cho `mp-full` p95 27–32 ms. Máy thật cho 187–263 ms, chậm hơn ~7 lần. C3 trên emulator vì vậy không có giá trị, và PM (QC) cũng đã cho phép "chọn tạm theo emulator". Từ nay **C3 chỉ tính trên máy thật**.

## Phân tích của QC

1. **Sự đánh đổi lõi đã lộ rõ.**
   - MediaPipe chính xác, tất định, cùng nguồn sự thật với fixture, nhưng hiện chỉ ~7 khung/s trên máy tầm trung.
   - ML Kit nhanh (19–39 khung/s), nhưng kém chính xác: dev 77%, báo lỗi form sai hông nhiều.
   - Không ứng viên nào đạt cả hai.
2. **MediaPipe hiện đang bị đo ở cấu hình bất lợi nhất.**
   - Builder dùng **CPU delegate**. MediaPipe Tasks hỗ trợ **GPU delegate** trên Android, chưa được thử.
   - Dấu hiệu lạ: model lite chỉ nhanh hơn full ~10–15% (133 vs 150 ms trên A79). Model lite nhỏ hơn nhiều, nên phần lớn thời gian có thể nằm **ngoài** model: chuyển YUV→bitmap, xoay ảnh, số luồng, khởi tạo `MPImage`, hoặc bộ phát hiện người chạy lại mỗi khung.

   Trước khi kết luận "MediaPipe quá chậm", phải tách thời gian từng bước và thử GPU. Thêm ứng viên cấu hình mới (`mp-lite-gpu`, `mp-full-gpu`) không phải sửa tiêu chí sau khi thấy số: tiêu chí C1–C4 và luật chọn giữ nguyên, chỉ bỏ C3 emulator.
3. **15 khung/s có thật sự cần không? Có.**
   - Squat nhanh ~1 rep/s, push-up nhanh ~1,5 rep/s.
   - Ở 7 khung/s, mỗi rep push-up chỉ có ~4–5 khung, đáy rep dễ rơi vào khoảng trống. Bộ đếm và luật form (nhất là cảnh báo nguy hiểm cần phản hồi < 300 ms) mất độ tin cậy.

   Ngưỡng MT-7 giữ nguyên.
4. **Rep đầu và mép clip** (câu hỏi của builder):
   - Rep đầu: app luôn bắt đầu bằng đếm ngược 3-2-1 ở tư thế nghỉ, và rep đầu thường nông hơn. QC **duyệt (a)**:
     - khi hiệp được xác nhận, chu kỳ đầu đang giữ được tính, kể cả khi không "giống" chu kỳ sau;
     - điều kiện: nó bắt đầu từ mốc nghỉ và biên độ ≥ `minAmplitude`;
     - dưới ROM mục tiêu thì tính là `partial`.

     Sự giống nhau chỉ dùng để **xác nhận hiệp**, không dùng để loại rep đầu. Điều kiện chặn: 0 rep ảo trên mọi clip âm giữ nguyên.
   - Mép clip s016-bad: nếu cửa sổ hiện tại bắt đầu giữa lúc đang xuống, cửa sổ đó **vi phạm quy tắc đã viết** ("bắt đầu và kết thúc ở tư thế nghỉ"). Sửa theo quy tắc là thực thi luật, không phải chỉnh nhãn cho vừa số. Ghi lý do, QC sẽ kiểm. Không sửa cửa sổ clip nào khác trong round này.
5. **Hạn mức Test Lab:**
   - Mỗi lần chạy hiện tốn 4 lượt máy thật (2 máy × 2 kịch bản), trong khi gói miễn phí chỉ có 5 lượt/ngày.
   - Gộp hai kịch bản vào **một** lượt (`--scenario-numbers=1,2`) thì chỉ tốn 2 lượt.
   - Lịch hằng đêm chạy trên `main`, mà `main` chưa có code này, nên hiện vô tác dụng cho tới khi merge.
6. **Dung lượng app:** 94 MB vì mang cả ba bộ nhận dạng. Sau khi chốt ADR-0006, bỏ bộ không dùng.

## Quyết định PM

1. **ADR-0006 mở lại, sang vòng 2.**
   - Thêm ứng viên cấu hình `mp-lite-gpu`, `mp-full-gpu`, và bản CPU đã tối ưu đường ống nếu tách thời gian cho thấy chi phí nằm ngoài model.
   - C1, C2, C4 và luật chọn giữ nguyên. **C3 chỉ tính trên máy thật**: OPPO A79 5G + OPPO A38, cùng ngưỡng MT-7.
   - Không ứng viên MediaPipe nào qua C3 thì chốt `mlkit`, và R09 tinh chỉnh engine trên landmark ML Kit (đã có fixture `*.mlkit.*`).
2. **Duyệt cách xử lý rep đầu (a)** và sửa cửa sổ s016-bad theo quy tắc mép clip, như mục 4 của "Phân tích".
3. **Sửa chính thức workflow Test Lab:**
   - kéo kết quả được (lấy bucket từ link console, `mkdir` trước khi chép);
   - không đưa `*.mp4` lên artifact;
   - gộp hai kịch bản vào một lượt;
   - mặc định dùng `GFE_TESTLAB_DEVICES="model=OP573DL1,version=34 model=OP5759L1,version=34"`.

   Bộ clip Test Lab dùng nguồn Mendeley + DVIDS (file nhỏ, ổn định), không dùng MM-Fit 1–2 GB.
4. **Holdout v3 vẫn chưa giao**, cho tới khi dev nhóm lõi ≥ 90% trên bộ nhận dạng **đã qua C3 máy thật**.
5. Hai nhánh nháp `qc/test-lab-fix` và `qc/testlab-run` của QC đã hết tác dụng. Builder xoá giúp nếu proxy cho phép, không thì để anh Sơn xoá trên GitHub.
