# QC-R11 — lõi đủ điều kiện đo holdout; round tới làm bản trưng bày

- Người chấm: PM/QC · Ngày: 17/12/2026
- Đối tượng: PR #4 `r11-body-units` → `m1-core-engine` @ `9db4b74` (code cuối `0e7cb7a`).
- Cổng thiết bị (luật 13): Device 49357587171 trên `9db4b74` xanh. CI 49357591768 xanh ở lần chạy lại: `build-ios` bị huỷ giữa chừng hai lần đầu (hạ tầng runner macOS), QC cho chạy lại và job xanh sau 44 phút.

## QC tự kiểm

1. **Chạy lại cổng tại `9db4b74`** (`yarn tsx tools/fixtures/eval.ts --gates --detector mp-full`): trùng round log. G1 47/48; G2 đạt tới 7,5 khung/s; G3 100%; G5 σ 0,002 sạch; G5 σ 0,004 chỉ còn 3 rep squat ảo ở 1/10 seed trên `chair-bends`.
2. **Rep ảo push-up đã hết ở mọi ô**, kể cả σ 0,006 (R10: tới 11–12). Ngưỡng tư thế bắt đầu (vai cao hơn cổ tay ≥ 0,60 chiều dài tay) chọn bằng luật viết trước, LOSO mất 0 lượt, commit `470f7d9` trước khi chạy G5.
3. **Thứ tự commit đúng:** nhãn → luật và tham số → số đo. Phần B dừng đúng luật dừng, không chồng luật.

## Đánh giá

**Đạt:**
- Mọi điều kiện giao holdout v3 của QC-R10 đều đạt trên dev.
- Số tạm hiện ngay ở rep 1; số chính thức ở rep 3 (trung vị). Trên clip âm có số tạm thoáng qua nhưng 0 rep chính thức.
- Hồ sơ `apple-vision` cho kết quả giống hệt `mp-full` ở G1, G2, G5.
- Nghiên cứu nhận tư thế toàn thân (4e) cho câu trả lời rõ: không hơn tư thế bắt đầu ở push-up, vô dụng ở squat chính diện, có ích một phần ở squat nghiêng. Không đưa vào engine.

**Phát hiện quan trọng nhất của round: phòng tối làm mất rep, không sinh rep ảo.**

| Video suy giảm (bộ nhận dạng thật) | Lõi đếm đúng | Rep ảo | Mất người | Đổi trái/phải |
|---|---|---|---|---|
| Sạch | 47/48 | 0 | – | – |
| Phòng tối | 38/48 | 0 | 6,7% khung | 3,4% khung |
| Mờ chuyển động | 37/48 | 0 | 0,4% | 3,4% |
| Độ phân giải thấp | 47/48 | 0 | 0,2% | 0,4% |

- Nhiễu landmark thật khi phòng tối: p50 0,0067, p90 0,0376. Mức G5 đang dùng (0,002; 0,004) thấp hơn thực tế.
- Người tập buổi tối trong phòng thiếu đèn là người dùng chính của app. Đây là rủi ro sản phẩm lớn hơn ca `chair-bends`.

**Còn hở:**
1. **Phát lại tốc độ gốc ra hai phiên bản landmark giữa các lần chạy CI** (lõi 45/48 ở một run, 47/48 ở run khác; trong một run thì 3 lần giống nhau). Chưa rõ nguyên nhân. Holdout đo qua phát lại, nên phải giải thích được chuyện này trước khi đo.
2. G6 chưa chạy trong CI.
3. Độ trễ cảm biến → sự kiện p95 253 ms trên emulator, sát ngưỡng 250 ms. Chế độ worker chưa xác định được đồng hồ cảm biến.
4. App chết 2/4 lần ở job `camera-pipeline` của R10; R11 xanh 2/2 nhưng chưa tìm ra nguyên nhân.
5. Round log mục 6 đề nghị anh Sơn thử APK debug. Trái quy định: anh Sơn chỉ cài APK ở M6-6.

## Quyết định PM

1. **Nhận R11.** QC đã gộp PR #4 vào `m1-core-engine` (fast-forward) sau khi CI xanh.
2. **Holdout v3:** PM dựng trong lúc builder làm R12, đo ở R13. Điều kiện trước khi đo:
   - giải thích được hai phiên bản landmark (mục "Còn hở" 1);
   - cách đo viết trước: 3 lần chạy CI độc lập, tính lần xấu nhất.
3. **Ca `chair-bends` đóng lại** là giới hạn đã biết. Trong app, bộ đếm chỉ chạy sau hiệu lệnh (ADR-0009).
4. **G5 giữ σ 0,002 và 0,004 làm kiểm tra hồi quy.** Thêm **G7 — video suy giảm thật** qua bộ nhận dạng:
   - bắt buộc: 0 rep ảo ở cả ba hồ sơ (R11 đã đạt);
   - báo cáo: số lượt lõi đúng ở từng hồ sơ. Chưa đặt ngưỡng.
5. **Ánh sáng yếu xử lý ở hai tầng:**
   - trước khi tập: kiểm tra ánh sáng và khung hình, cảnh báo người tập (MS-4, sau là M2-2);
   - trong khi tập: tìm vì sao mất rep (mất người, đổi bên, hay biên độ hụt) rồi mới sửa. R12 chỉ chẩn đoán.
6. **Con số đầu:** giữ ngưỡng mở hiệp. Giao diện hiện số tạm kiểu mờ, đổi đậm khi xác nhận. HLV chỉ đọc số đã xác nhận.
7. **R12 là round trưng bày** (milestone MS mới trong `MILESTONES.md`), theo yêu cầu của anh Sơn và ba video anh gửi (`docs/LEARNED_FROM_REFERENCES.md`):
   - gói `packages/session` dùng chung cho web và app;
   - demo web chạy engine thật, mở bằng một đường link trên mọi máy, kể cả iPhone;
   - clip trưng bày dọc và README.

   Demo web dùng cùng model MediaPipe với app, nên cũng là bước kiểm chứng đầu tiên cho hướng "một model, một core, mọi nền tảng".
8. **Luồng iOS native** (`docs/prompts/R11-ios.md`) chưa chạy; vẫn để ngỏ.

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M0-1 … M0-8, M1-1 … M1-5, M1-8 | PASS (giữ) |
| M1-6 (dev) | Đạt điều kiện giao holdout. Holdout chưa đo |
| M1-7 (dev) | Đạt trên `mp-full` |
| M1-9 🤖 | Điều kiện dev đạt; chờ holdout v3 |
| MT-1 … MT-6, MT-8 | PASS (giữ) |
| MT-7 🤖, MT-11 | Chờ lần chạy cuối |
| MT-9 | Chưa làm |
| MT-10 | Một phần |
| MS-1 … MS-9 | Mới, làm ở R12 |
