# QC-R15 — vòng hoàn thiện MVP: gói đếm, gói engine, cắt clip độc lập CPU, tích hợp

- Người chấm: PM/QC · Ngày: 19/12/2026
- Đối tượng: PR #8 `m1-mvp-count`, PR #9 `m1-mvp-engine`, PR #10 `m1-mvp-cut-noasm`; điều tra `m1-mvp-parity`.
- Nhánh tích hợp: `m1-mvp` @ `73eeb5e` → `main` (đẩy tiến, cùng cây với lần chạy xanh của PR #9).
- Số trong tài liệu này do PM chạy lại hoặc đọc từ log CI (artifact không tải được ở phiên này). Bảng tiêu chí:
  `docs/MVP_CHECKLIST.md`.

## 1. Cắt clip độc lập CPU (PR #10, ADR-0023)

- `replay-clips` đỏ trên `2a914d8` (9/342) và `765954a` (8/342) vì byte clip theo đường SIMD của x264 trên từng CPU.
- Sửa: x264 `no-asm`, 4 luồng cố định, `-cpuflags 0`. 12 lần cắt Cut tools trên 5 loại CPU (Xeon Platinum 8573C, Xeon
  6975P-C, EPYC 9V74, EPYC 9V45, **EPYC 7763 chỉ AVX2** ×3) cho cùng byte. Device cắt đủ 342 clip hai lần độc lập, trùng
  từng byte.
- Landmark: byte mới thì landmark mới (0/114 clip giống hệt fixture). G7 trên byte mới **đạt** (0 rep ảo; trước PR tối 3).
  G1–G6 chấm trên landmark mới lệch một clip theo cả hai chiều so với fixture; không cổng nào từ đạt thành trượt. Điều kiện
  "trùng" PM viết trước không đạt; PM nhận với điều kiện yếu hơn, ghi đủ số trong ADR-0023 mục Đo. Bảng digest ghi sau đó.
- Còn nợ: sinh lại fixture `mp-full` từ byte mới (cần tải artifact).

## 2. Gói engine (PR #9)

- Rep ảo khi cúi gập (B2, B3): chọn B (vai cao hơn hông ≥ 0,55 thân). Quét nhiễu σ 0,002 / 0,004 / 0,006, 30 seed, sạch và
  ba hồ sơ, cho B, A (θ 30°, 35°, 40°) và A+B: 0 rep ảo ở mọi phương án; giữ B (ADR-0021, phụ lục PM). Lề của B phía rep ảo
  chỉ 0,01–0,02 thân: một ca cúi nông hơn có thể lọt.
- A8 (lùi ra xa): sửa đơn vị thân theo cửa sổ 10 s. Quay nghiêng 6/6, số đầu sớm 0,27–0,33 s → đạt. Chính diện 6/6 đếm đủ
  nhưng số đầu trễ 0,97–1,0 s → **chưa đạt** (hông hạ mức nghỉ khi đổi cỡ). Cổng dev trước và sau giống nhau.
- C1 (gai một khung ở 10 khung/s): luật chung viết trước cho 43/48 (44/48 nếu thêm xả cuối), dưới 44/48 hiện tại → dừng,
  revert, ghi lại. **Chưa đạt.**
- Gỡ `sym`, `pool` khỏi `packages/core` và `content/schema/exercise.schema.json`.
- CI #9 trên fixture đã commit: G1 46/48, 0 rep ảo, G2 f_min 7,5, G3 94% / 95%, **G5 đạt** (trước: 3 rep ảo một ô), G6
  10 khung/s 44/48.

## 3. Gói đếm (PR #8)

- Agent soát độc lập: duyệt. Hai điểm vừa: số đã đọc ra rồi rút lại không có câu nói sửa; sau khi engine huỷ, số hiển thị
  đứng một rep thật. Hai điểm nhỏ: có thể bỏ sót câu ngữ cảnh; dấu giữ mất sau khi huỷ.
- PM chạy `scan-count-ux` (trên `m1-mvp-count`, và trên bản gộp #8 + #9): A3 0/48 clip nhảy > 1, A4 48/48, A5 0 lần giảm.
- A6: 10/48 lượt âm từng hiện số (12 lần trên bản gộp), rút sau 2,80–6,10 s, 3 lần còn hiện khi hết clip, tổng kết luôn 0.
  Lượt dương phải giữ số tới 4,27 s chờ rep kế; một hạn cứng 2,80 s rút nhầm trên 8/48 clip dương. Không có hạn thời gian
  nào tách được hai phía, và cơ chế engine thứ ba không được phép trong vòng này. **Chưa đạt ngưỡng 3 s.** Đề xuất ngưỡng
  mới (anh Sơn quyết): "mỗi lần rút ≤ 6,5 s kể từ lần tăng cuối; tổng kết luôn 0; số chưa xác nhận hiện khác kiểu chữ".
  Không tự nới.
- E5: chạm vào hiệp tới số đầu tiên, trung vị 5 lượt 2737 ms, rep 1 hết ở 2733 ms, ngưỡng 3033 ms → đạt (CI web-demo).
- E9: PM tách khung và tiếng `docs/showcase/showcase.mp4`: 2,4 s hiện "1/8" và đọc "Một." → đạt.
- E10: `cross.spec` "install steps for iPhone Safari" đạt trên chromium, webkit-phone, webkit-desktop, firefox → đạt.

## 4. camera-pipeline (bước 2a)

- `2a914d8` (job 154979772699): app chết đầu đoạn 6/6 (worker, bận 120 ms), "app process gone after 310s". Cùng lỗi trên
  PR #10, không đụng mã app (job 155455423107). Các lần khác cùng mã xanh. Lỗi "Failed to find ColorBuffer" có cả ở lần
  xanh.
- Kết luận: app chết ngắt quãng ở đoạn tải nặng nhất, có từ nền `m1-mvp`, **không do #8**. Chưa có dòng logcat gây chết:
  `ecafc3d` in logcat crash và dòng chết khi job đỏ, để lần sau có bằng chứng.

## 5. Parity khi tối (C2, run 50243515990)

- App 41/48 (cbl 42, wts 41) so với web-video 46/48 khi tối. Hai biến thể web nhận đúng phép đổi màu của app (bilinear 23/29,
  nearest 24/29) trượt đúng những clip app trượt (s004 bad-side 7→0, s002 bad-front 9→6).
- Điểm ảnh: nearest khớp trình duyệt trong 0,008–0,1 mức trung bình, 88,5% điểm trùng hẳn. Landmark lệch p90 giữa các biến
  thể khi tối ≈ 0,02 (sạch ≈ 0,005).
- Kết luận: khung tối làm bộ nhận dạng rất nhạy với lệch dưới một mức điểm ảnh, nên kết quả đếm lật. Phép đổi màu của app
  không sai; đường trình duyệt chỉ là một mẫu may mắn. **Không sửa** (nguyên nhân ở độ bền của detector/engine, hạn hai cơ
  chế đã dùng hết).
- Sau khi cắt lại clip bằng no-asm (mục 1), Device trên bản tích hợp cho app tối 44/48, web 43/48: C2 đạt. Đây là hệ quả của
  byte mới, không phải bản sửa; cùng cơ chế nhạy như trên vẫn còn.

## 6. Tích hợp

- Thứ tự: #10 (`68127d1`) → #8 (`b1c650f`) → #9 nhập `m1-mvp` mới rồi gộp (`73eeb5e`). Mỗi PR gộp khi CI và Device xanh:
  #10 CI 50413998403, Device 50413998312; #8 CI 50414031887 (job `build-ios` chạy lại vì dịch vụ artifact của GitHub quá
  giờ), Device 50414031996; #9 trên bản tích hợp đủ ba gói CI 50437245628, Device 50437245625 (job `build-android-x86`
  chạy lại một lần vì không tải được plugin Gradle; các mảnh phát lại chạy lại vì cache bộ clip của nhánh khác không đọc
  được từ PR).
- Bản tích hợp: G1 46/48, 0 rep ảo; G2 f_min 7,5; G3 94% / 95%; G5 đạt; G6 10 khung/s 44/48; G7 đạt (0 rep ảo; lõi tối 44,
  mờ 41, thấp 45); app tối 44/48, web 43/48; `camera-pipeline` xanh; A7 186 ms.
- `main` = `73eeb5e`. Pages xanh. Trang demo sống (https://vansyson1308.github.io/gym-for-everyone/): buổi tập mẫu hiện "1/5"
  và đọc "Một." ngay sau rep 1, "2/5" và "Hai." sau rep 2.
- Luật 13 trên `main` @ `73eeb5e`: CI 50453363535 xanh; Device 50453363589 xanh (G7 đạt) sau một lần chạy lại bước cắt.
- PR #6, #7, #8, #9, #10 đã đóng (gộp).
- Lần cắt clip đầu trên `main` (cache trống) chạm hạn 105 phút trên EPYC 7763: cắt không SIMD chậm hơn. Phần đã cắt được giữ,
  lần chạy lại xong. PR #11 nâng hạn bước cắt lên 165 phút (không đổi cổng nào).

## 7. Holdout v3 (một lần)

- Một lần duy nhất, sau bước 4: run [50453757832](https://github.com/vansyson1308/gym-for-everyone/actions/runs/50453757832),
  `holdout_ref` = `data/holdout-v3` (`89494fc`), `engine_ref` = `73eeb5e`, 3 lần chạy mỗi clip mỗi thế hệ, không thiếu lần
  nào. PM chỉ đọc báo cáo trong log.
- Nhóm lõi đúng góc: squat 17/20 (A và B), push-up 12/15 (A) và 11/15 (B). Gộp theo thế hệ kém hơn **28/35 = 80,0%**, ngưỡng
  90% → **M1-6 chưa đạt**. Plank: giữ lệch 0,35 s, đạt.
- Clip âm: 1/13 clip cho **5 rep ảo** khi chấm squat; push-up, lunge, sit-up 0.
- Lỗi form push-up: precision **41,2% (A) / 43,8% (B)**, ngưỡng 80% → **M1-7 chưa đạt**.
- Ba hồ sơ suy giảm (chỉ báo cáo): lõi đúng 26–28/35, rep ảo xấu nhất 5.
- **Kết luận: M1 chưa đạt trên holdout.** Dev đạt cổng mà holdout không. Nhận định của PM (chưa đo nguyên nhân): engine
  còn khớp sát dữ liệu dev, rõ nhất ở phần chấm lỗi push-up. Không chỉnh engine theo kết quả này. v3 coi như đã dùng; vòng sau dựng v4.
  Báo cáo không ghi tên clip holdout.

## 8. Việc còn lại

- F1, F2, F3: chỉ anh Sơn làm được.
- Bước 7 (clip nội bộ trên máy anh Sơn): **chưa làm vì phiên này không có quyền vào máy anh**.
- M1 trên holdout (A2, B4, D3): chưa đạt; cần dữ liệu và holdout v4.
- A6 chờ anh quyết ngưỡng; A8 góc trước; C1 (44/48); C4 (mờ: 26 rep mất do đổi trái/phải, trước 15).
- Sinh lại fixture `mp-full` từ byte clip mới (cần tải artifact; phiên này không tải được).
- Nguyên nhân app chết ở `camera-pipeline` (chờ dòng logcat của `ecafc3d` ở lần đỏ tới).
- E6, E8 chưa đo lại vòng này (không có thay đổi liên quan); số QC-R14 giữ nguyên.
