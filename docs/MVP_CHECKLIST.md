# Checklist MVP — tiêu chí đo được (PM, QC-R14, 18/12/2026; số đo QC-R15, 19/12/2026)

**Cập nhật QC-R19 (22/12/2026):** các dòng A2, A6, B4, D1, D3 mang số của `main` @ `3e3bbde` và của lần đo holdout v4 (run 50984246107). Các dòng khác giữ số QC-R15 trừ khi ghi khác. Kết luận M1: `docs/qc/QC-R19.md` phần 2.

MVP ở đây là **bản web cài được** (PWA) tại https://vansyson1308.github.io/gym-for-everyone/ cộng engine M1. App Android/iOS đầy đủ (M2 trở đi) chưa thuộc MVP này.

Mỗi dòng có cách đo và ngưỡng. "Hiện tại" là số PM đo ở QC-R15 trên `main` @ `73eeb5e` (CI 50437245628, Device 50437245625: cùng cây; nguồn từng số trong `docs/qc/QC-R15.md`). Một mục chỉ được chuyển ✓ khi có số đo trong CI hoặc trong báo cáo có lệnh tái lập.

## A. Đếm

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| A1 | Đếm đúng trên dev, tốc độ gốc | cổng G1 `mp-full`, nhóm lõi | ≥ 44/48 (cổng), mục tiêu ≥ 47 | 46/48 ✓ (CI 50437245628) |
| A2 | Đếm đúng trên holdout v3 | máy đo `holdout.yml`, clip lõi đúng góc | ≥ 90% clip (≥ 35/38), sai số thời gian giữ ≤ 1,5 s | **v4: 32/33 = 97,0%** ở cả hai thế hệ (squat 17/18, push-up 15/15), theo PREREG-R19 mục 3 và theo cả luật cũ; sai số squat 1/236, push-up 0/183; plank lệch 0,33 s ✓ (holdout run 50984246107, engine `3e3bbde`). v3 (QC-R15, engine cũ): 80,0% ✗ |
| A3 | **Đếm ngay từ rep đầu:** con số người dùng thấy tăng đúng 1 mỗi rep, kể từ rep 1 | `scan-count-ux` trên mọi clip dev lõi đúng góc có nhãn dương: số clip có bước nhảy > 1 | 0 clip | 0/48 clip ✓ (`scan-count-ux`, PM chạy) |
| A4 | HLV đọc số cho rep 1 và rep 2 | cùng công cụ: có câu đếm ở đúng khung con số tăng | 100% clip | 48/48 ✓ (`scan-count-ux`) |
| A5 | Không rút lại số trên clip dương | cùng công cụ: số lần con số giảm | 0 trên clip dương dev | 0 ✓ (`scan-count-ux`) |
| A6 | Con số "chớp" trên clip âm | cùng công cụ: số clip âm sạch từng hiện số > 0, và thời gian tới lúc rút | báo cáo; mỗi lần rút ≤ 3 s; tổng kết luôn 0 | 9/48 lượt âm từng hiện số (10 lần); rút chậm nhất 6,10 s (ngưỡng anh Sơn chốt: ≤ 6,5 s); tổng kết 0/48; số chưa xác nhận hiện kiểu chữ khác (R17); số đã đọc bị rút luôn có câu sửa (R18) ✓ |
| A7 | Trễ từ cảm biến tới sự kiện (app Android) | `device-smoke`, p95 | ≤ 300 ms | 186 ms ✓ (Device 50437245625) |
| A8 | Lùi ra xa rồi tập ngay | thân mô phỏng: ×1,3 trong 4 s rồi ×0,65, squat ngay (ADR-0011, phụ lục R15-A8) | đếm đủ, số đầu trễ ≤ 0,5 s; G1–G7 không lùi | nghiêng 6/6, sớm 0,27–0,33 s ✓; chính diện 6/6 nhưng trễ 0,97–1,0 s ✗ |

## B. Rep ảo

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| B1 | Clip âm sạch | G1 | 0 rep ảo | 0 ✓ |
| B2 | Clip âm khi tối, mờ, phân giải thấp | G7 (`device-replay`) | 0 rep ảo ở cả ba hồ sơ | 0 / 0 / 0 ✓ (G7, Device 50437245625; clip cắt no-asm, ADR-0023) |
| B3 | Clip âm khi có nhiễu | G5, các ô cổng σ 0,002 và 0,004 | 0 rep ảo | 0, G5 đạt ✓ (CI 50437245628) |
| B4 | Clip âm holdout v3 | máy đo | 0 rep ảo trên 12 clip | **v4: 0 rep ảo trên 14 clip âm** ở cả bốn bài chấm, cả ba hồ sơ suy giảm cũng 0 ✓ (run 50984246107). v3 trước R19: 5 rep ảo ✗; v3 sau R19 (PM chấm): 0 |

## C. Chịu điều kiện xấu

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| C1 | Camera chậm 10 khung/s | G6 | ≥ 45/48, 0 rep ảo | 44/48 ✗ (luật C1 viết trước cho 43/48; dừng, ADR-0021) |
| C2 | App Android khi tối so với web | `device-replay` + `web-detector`, hồ sơ dark | app ≥ web − 2 | app 44, web 43 ✓ (Device 50437245625, clip no-asm) |
| C3 | Nhịp khung tối thiểu | G2 | f_min ≤ 7,5 | 7,5 ✓ |
| C4 | Rep mất do đổi nhầm trái/phải khi mờ | `lostReps` | ≤ 7 (mục tiêu) | 26 ✗ (mờ: 35 rep mất, 26 do đổi trái/phải; clip no-asm) |

## D. Sửa form

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| D1 | Lỗi push-up nói ra là lỗi thật | G3 | precision ≥ 80% | 5/5 = 100% trên dev (ngưỡng hông võng 22,5°, R16); `pushup.hipPike` im lặng từ R19 ✓ |
| D2 | Không chấm form trên dữ liệu lệch góc hoặc không nhãn | `previewSets.json` có `noForm`, test | 0 lời sửa trên bộ `noForm` | ✓ (test CI) |
| D3 | Lỗi push-up trên holdout v3 | máy đo | precision ≥ 80%; recall chỉ báo cáo | **v4: 0 lần báo, 0 lần báo sai** → đạt theo PREREG-R19 mục 4 (nhánh "báo sai ≤ 1"); precision và recall không tính được vì không có lần báo nào. Phần sửa form push-up coi như **chưa được kiểm chứng**, không phải đã chính xác |

## E. Bản web

| ID | Tiêu chí | Cách đo | Ngưỡng | Hiện tại |
|---|---|---|---|---|
| E1 | Riêng tư | Playwright `privacy.spec`, mọi chế độ kể cả dựng thẻ và clip | 0 yêu cầu ra ngoài nguồn, 0 cookie | 87 yêu cầu, 0 ra ngoài, 0 cookie ✓ (CI web-demo) |
| E2 | Chạy không cần mạng | `pwa.spec` | mọi chế độ chạy sau lần tải đầu | ✓ (`pwa.spec`) |
| E3 | Đa trình duyệt | Playwright trên Chromium, WebKit, Firefox × điện thoại, máy tính, không chạy lại | 100% đạt; lặp 30 lượt WebKit 100% | 105/105, 120/120, WebKit ×30 đạt ✓ |
| E4 | Một chạm tới lúc vào hiệp | `viral.spec`, trung vị 5 lượt | ≤ 5 s | 4,4 s ✓ (trung vị 5 lượt 4396 ms) |
| E5 | Một chạm tới con số đầu tiên | `viral.spec`, phát lại `squat-clean` | ≤ thời điểm hết rep 1 của clip + 0,3 s | 2,74 s, hết rep 1 ở 2,73 s, hạn 3,03 s ✓ (số đầu "1/5") |
| E6 | Tải lần đầu tới lúc bấm được | đo ở 9 Mb/s | ≤ 0,5 s | 0,32 s (QC-R14; chưa đo lại vòng này) |
| E7 | Avatar đủ lớn | `stage.spec` | đứng 60–75% chiều cao, nằm ≥ 80% bề ngang | `stage.spec` đạt ✓ |
| E8 | Giọng đọc đúng chữ | cổng nghe máy trong `voice-packs` | ≥ 95% clip khớp; câu còn nghi có trong danh sách | 49/50 (QC-R14; gói giọng không đổi vòng này) |
| E9 | Clip trưng bày bắt đầu từ rep 1 | kịch bản `showcase.ts` kiểm mốc | rep 1 hiện trong 3 giây đầu | "1/8" và "Một." ở 2,4 s ✓ (PM tách khung `showcase.mp4`) |
| E10 | Gợi ý cài trên iPhone | test WebKit | có hướng dẫn chữ khi không có `beforeinstallprompt` | ✓ (`cross.spec`, 4 trình duyệt) |
| E11 | Lời miễn trừ y tế (R30) | `health.spec`, `health.test` | có ở trang đầu (một dòng), phần hỏi sức khoẻ, Điều khoản, Riêng tư, hai tệp tĩnh; vi và en | chờ CI (R30; Playwright không chạy được ở máy builder) |
| E12 | Hỏi sức khoẻ trước buổi tập camera đầu tiên (R30) | `health.spec`, `health.test` | hiện trước lần bật camera đầu và sau 180 ngày; "có" chặn tới khi tích tự chịu trách nhiệm; bài mẫu không camera không bị chặn; chỉ lưu ngày, không lưu câu trả lời; "Xoá mọi dữ liệu" xoá luôn | unit 13/13 ✓; Playwright chờ CI |
| E13 | Điều khoản và chính sách riêng tư (R30) | `health.spec` (vi, en, tệp tĩnh), `health.test` (tệp tĩnh khớp nguồn) | `#/terms`, `#/privacy`, `privacy.html`, `terms.html` cùng nội dung; tệp tĩnh 1 yêu cầu, 0 ra ngoài; không tên, email, số điện thoại | unit ✓; Playwright chờ CI |
| E14 | Giấy phép bên thứ ba (R31) | `licences.test` (dependency trong `package.json`, `licenses.txt` khớp nguồn), `licencesPage.test`, `licences.spec` (vi, en, từ Nguồn dữ liệu, Điều khoản, footer) | mọi dependency chạy của bản web có tên, phiên bản, giấy phép, bản quyền; toàn văn MIT và Apache-2.0 mỗi bản một lần; NOTICE của VieNeu; lời miễn trừ DoD cạnh nguồn DVIDS | `licences.test` 8/8 ✓ (bun, máy builder); `licencesPage.test` và Playwright chờ CI |
| E15 | Gói Android cho Google Play (R33, ADR-0037) | workflow `Android app`: `android-shell-build` (APK debug, AAB release không ký, quyền, telemetry, giấy phép classpath) và `android-shell-smoke` trên emulator API 34 | trang chủ hiện không cần mạng; bài mẫu không camera tới 5/5; hỏi sức khoẻ trước hộp thoại camera; cho phép camera → có khung hình, màn kiểm tra hiện; Back không thoát app; bản release mở được; 0 crash, 0 ANR, 0 vi phạm CSP; quyền chỉ CAMERA và INTERNET | ✓ run 53235818169 (`35c7158`): 8/8 bước emulator, 0 crash/ANR/CSP, quyền đúng, 72 module có giấy phép; sau đó thêm bốn bước (từ chối camera rồi thử lại, chia sẻ và lưu thẻ, xoá mọi dữ liệu kể cả bản sao, trang lỗi): ✓ run 53252659049 (`60b2827`), 11/11 bước bản debug và 1/1 bản release, 0 vi phạm CSP, thẻ lưu đúng 496107 byte; máy thật chưa thử |
| E16 | Hồ sơ cửa hàng Google Play (R35) | `store.test.ts` (độ dài, không emoji, không lời xếp hạng/khuyến mãi, câu miễn trừ y tế, `tệp:dòng` của Data safety còn đúng, kích thước và kiểu PNG); job `store-graphics` (không camera, ảnh từ bản dựng của app) | tên ≤ 30, mô tả ngắn ≤ 80, đầy đủ ≤ 4000, ghi chú ≤ 500 ký tự, vi và en; icon 512 có alpha, hình nổi bật 1024×500 và 4–8 ảnh điện thoại 9:16 ≥ 1080 px cao không alpha mỗi ngôn ngữ; không hình camera hay người thật | xem `docs/rounds/R35.md` mục 3; chưa tải lên Play, Data safety và IARC do anh Sơn gửi |

## F. Chỉ con người kiểm được

| ID | Tiêu chí | Ai | Hiện tại |
|---|---|---|---|
| F1 | Người thật, camera thật, điện thoại thật: tập 10 squat qua link demo, số đếm đúng | anh Sơn | chưa thử |
| F2 | Nghe giọng trên trang nghe thử, nhất là câu "Hai." | anh Sơn | chưa nghe |
| F3 | Chia sẻ thẻ kết quả từ điện thoại thật | anh Sơn | chưa thử |

## G. Quy trình

| ID | Tiêu chí | Ngưỡng | Hiện tại |
|---|---|---|---|
| G1 | Luật 13 trên `main` | CI và Device xanh trên commit cuối | CI 50453363535 và Device 50453363589 xanh trên `73eeb5e` ✓ (Device chạy lại một lần: bước cắt chạm hạn 105 phút, PR #11) |
| G2 | Người viết không tự chấm | mỗi thay đổi có một agent khác soát trước khi PM chấm | #8, #9 có agent soát độc lập; #10 PM tự viết, CI và quy trình ADR-0023 kiểm |
