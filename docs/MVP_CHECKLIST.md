# Checklist MVP — tiêu chí đo được (PM, QC-R14, 18/12/2026)

MVP ở đây là **bản web cài được** (PWA) tại https://vansyson1308.github.io/gym-for-everyone/ cộng engine M1. App Android/iOS đầy đủ (M2 trở đi) chưa thuộc MVP này.

Mỗi dòng có cách đo và ngưỡng. "Hiện tại" là số đã kiểm ở QC-R14. Một mục chỉ được chuyển ✓ khi có số đo trong CI hoặc trong báo cáo có lệnh tái lập.

## A. Đếm

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| A1 | Đếm đúng trên dev, tốc độ gốc | cổng G1 `mp-full`, nhóm lõi | ≥ 44/48 (cổng), mục tiêu ≥ 47 | 46/48 ✓ |
| A2 | Đếm đúng trên holdout v3 | máy đo `holdout.yml`, clip lõi đúng góc | ≥ 90% clip (≥ 35/38), sai số thời gian giữ ≤ 1,5 s | chưa đo |
| A3 | **Đếm ngay từ rep đầu:** con số người dùng thấy tăng đúng 1 mỗi rep, kể từ rep 1 | `scan-count-ux` trên mọi clip dev lõi đúng góc có nhãn dương: số clip có bước nhảy > 1 | 0 clip | mọi clip nhảy 0 → 2 hoặc 0 → 3 ✗ |
| A4 | HLV đọc số cho rep 1 và rep 2 | cùng công cụ: có câu đếm ở đúng khung con số tăng | 100% clip | 0% ✗ |
| A5 | Không rút lại số trên clip dương | cùng công cụ: số lần con số giảm | 0 trên clip dương dev | chưa đo |
| A6 | Con số "chớp" trên clip âm | cùng công cụ: số clip âm sạch từng hiện số > 0, và thời gian tới lúc rút | báo cáo; mỗi lần rút ≤ 3 s; tổng kết luôn 0 | chưa đo |
| A7 | Trễ từ cảm biến tới sự kiện (app Android) | `device-smoke`, p95 | ≤ 300 ms | 190 ms ✓ |

## B. Rep ảo

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| B1 | Clip âm sạch | G1 | 0 rep ảo | 0 ✓ |
| B2 | Clip âm khi tối, mờ, phân giải thấp | G7 (`device-replay`) | 0 rep ảo ở cả ba hồ sơ | tối: 3 (`neg-mmfit-w20-chair-bends`) ✗ |
| B3 | Clip âm khi có nhiễu | G5, các ô cổng σ 0,002 và 0,004 | 0 rep ảo | 3 ở một ô cổng ✗ |
| B4 | Clip âm holdout v3 | máy đo | 0 rep ảo trên 12 clip | chưa đo |

## C. Chịu điều kiện xấu

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| C1 | Camera chậm 10 khung/s | G6 | ≥ 45/48, 0 rep ảo | 44/48 ✗ |
| C2 | App Android khi tối so với web | `device-replay` + `web-detector`, hồ sơ dark | app ≥ web − 2 | app 41, web 46 ✗ |
| C3 | Nhịp khung tối thiểu | G2 | f_min ≤ 7,5 | 7,5 ✓ |
| C4 | Rep mất do đổi nhầm trái/phải khi mờ | `lostReps` | ≤ 7 (mục tiêu) | 15 ✗ |

## D. Sửa form

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| D1 | Lỗi push-up nói ra là lỗi thật | G3 | precision ≥ 80% | 94% ✓ |
| D2 | Không chấm form trên dữ liệu lệch góc hoặc không nhãn | `previewSets.json` có `noForm`, test | 0 lời sửa trên bộ `noForm` | ✓ |
| D3 | Lỗi push-up trên holdout v3 | máy đo | precision ≥ 80%; recall chỉ báo cáo | chưa đo |

## E. Bản web

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| E1 | Riêng tư | Playwright `privacy.spec`, mọi chế độ kể cả dựng thẻ và clip | 0 yêu cầu ra ngoài nguồn, 0 cookie | 87 yêu cầu, 0 ra ngoài ✓ |
| E2 | Chạy không cần mạng | `pwa.spec` | mọi chế độ chạy sau lần tải đầu | ✓ |
| E3 | Đa trình duyệt | Playwright trên Chromium, WebKit, Firefox × điện thoại, máy tính, không chạy lại | 100% đạt; lặp 30 lượt WebKit 100% | 92/92, 120/120 ✓ |
| E4 | Một chạm tới lúc vào hiệp | `viral.spec`, trung vị 5 lượt | ≤ 5 s | 4,9 s ✓ |
| E5 | Một chạm tới con số đầu tiên | `viral.spec`, phát lại `squat-clean` | ≤ thời điểm hết rep 1 của clip + 0,3 s | 12,8 s (số đầu là rep 3) ✗ |
| E6 | Tải lần đầu tới lúc bấm được | đo ở 9 Mb/s | ≤ 0,5 s | 0,32 s ✓ |
| E7 | Avatar đủ lớn | `stage.spec` | đứng 60–75% chiều cao, nằm ≥ 80% bề ngang | 65–67%, 83–86% ✓ |
| E8 | Giọng đọc đúng chữ | cổng nghe máy trong `voice-packs` | ≥ 95% clip khớp; câu còn nghi có trong danh sách | 49/50 ✓ |
| E9 | Clip trưng bày bắt đầu từ rep 1 | kịch bản `showcase.ts` kiểm mốc | rep 1 hiện trong 3 giây đầu | bắt đầu ở rep 3 ✗ |
| E10 | Gợi ý cài trên iPhone | test WebKit | có hướng dẫn chữ khi không có `beforeinstallprompt` | chưa có ✗ |

## F. Chỉ con người kiểm được

| ID | Tiêu chí | Ai | Hiện tại |
|---|---|---|---|
| F1 | Người thật, camera thật, điện thoại thật: tập 10 squat qua link demo, số đếm đúng | anh Sơn | chưa thử |
| F2 | Nghe giọng trên trang nghe thử, nhất là câu "Hai." | anh Sơn | chưa nghe |
| F3 | Chia sẻ thẻ kết quả từ điện thoại thật | anh Sơn | chưa thử |

## G. Quy trình

| ID | Tiêu chí | Ngưỡng | Hiện tại |
|---|---|---|---|
| G1 | Luật 13 trên `main` | CI và Device xanh trên commit cuối | Device đỏ (cắt clip lệch bảng) ✗ |
| G2 | Người viết không tự chấm | mỗi thay đổi có một agent khác soát trước khi PM chấm | áp dụng từ QC-R14 |
