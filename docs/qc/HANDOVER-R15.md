# Bàn giao giữa vòng R15 — hoàn thiện MVP (PM, 18/12/2026, 15:10)

PM dừng giữa vòng theo yêu cầu của anh Sơn để một phiên khác làm nốt. File này là trạng thái thật tại lúc dừng.
Đọc kèm: `docs/qc/QC-R14.md` (quyết định), `docs/MVP_CHECKLIST.md` (tiêu chí đo được), `CLAUDE.md` (luật).

## Nhánh và PR

| Nhánh | PR | Commit | Nội dung | Trạng thái lúc dừng |
|---|---|---|---|---|
| `m1-mvp` | — | xem `git log` | nhánh tích hợp = `m1-holdout` (R14) + `ms-viral` (R14-web) + tài liệu QC | chưa gộp vào `main` |
| `m1-mvp-count` | #8 (nháp) | `2a914d8` | gói W: đếm từ rep 1, clip trưng bày từ rep 1, hướng dẫn cài iPhone, đổi số ADR-0019 | CI 50247646236 và Device 50247646213 đang chạy; `camera-pipeline` đã đỏ một lần, **chưa xem nguyên nhân** |
| `m1-mvp-engine` | #9 (nháp) | `ced9d3b` | gói E: tư thế bắt đầu cho bài đứng (ADR-0021, cơ chế B), gỡ `sym/pool` | CI 50250202737 và Device 50250202773 đang chạy; **chưa biết G7 có xanh trên Device không** |
| `m1-mvp-parity` | chưa có | `a77ec9a` | gói D: workflow chẩn đoán lệch app/web khi tối | lần chạy Parity 50243515990 đang chạy; **chưa có kết luận** |
| `m1-holdout`, `ms-viral` | #7, #6 (nháp) | `3fceef8`, `a151b01` | đã nằm trong `m1-mvp` | đóng sau khi `m1-mvp` vào `main` |
| `data/holdout-v3` | — | `89494fc` | holdout niêm phong | **chưa đo. Không ai được mở.** |

Round log của hai gói: `docs/rounds/R15-web.md` (trên `m1-mvp-count`), `docs/rounds/R15-engine.md` (trên `m1-mvp-engine`).

## Đã xong và đã được PM kiểm độc lập

1. Tái hiện lỗi "0 nhảy lên 3": engine giữ 2–3 rep đầu ở trạng thái tạm (ADR-0010); số lớn và giọng chỉ dùng số đã xác nhận.
2. Gói W, bằng công cụ riêng của PM (không dùng công cụ của builder), trên 48 clip dev dương: A3 = 0 clip có bước > 1; A4 = 48/48 có câu đếm ở rep 1 và rep 2; A5 = 0 lần số giảm. Diff không chạm `packages/core`, `content/exercises`, `fixtures`, `android`, `tools/device`, `tools/fixtures`.
3. Gói E: diff chỉ nằm trong phạm vi cho phép (PM kiểm `git diff --stat`).

## Builder tự báo, PM CHƯA kiểm

- Gói W: E5 (bắt đầu hiệp → số đầu 2,74 s, khớp lúc rep 1 kết thúc), E9 (rep 1 hiện ở 2,27 s), E10 (test WebKit).
- Gói W, **A6 chưa đạt trọn:** trên clip âm, 10/48 lượt từng hiện số; 4 lần rút mất 5,2–6,1 s (ngưỡng 3 s); 3 lần số còn hiện khi hết clip. Tổng kết luôn 0. Cần quyết: rút nhanh hơn, hay nới ngưỡng có lý do.
- Gói E: B2 = 0/0/0 và B3 = 0 ở cả 6 ô cổng (đo tại máy trên landmark của Device run 50208014469); A1 giữ 46/48; lõi dark/blur/lowres giữ 41/40/43; kiểm chéo bỏ một người 0 lượt mất.
- Gói E, **lề rất mỏng:** ngưỡng 0,55; chu kỳ ảo đo 0,53–0,54 (lề 0,01–0,02); hiệp thật ≥ 0,68. Cơ chế A (thân nghiêng ở đỉnh ≤ θ) có lề rộng hơn (hiệp thật ≤ 24°, chu kỳ ảo ≥ 47°) nhưng bị loại theo luật chọn viết trước.

## Việc còn dở, theo thứ tự

1. **Soát độc lập gói E** (chưa chạy xong). Người soát không phải người viết. Phải đo: tỉ lệ rep ảo trên mọi clip âm dev khi thêm nhiễu (σ 0,002 / 0,004 / 0,006, ≥ 30 seed, trên bản sạch và ba hồ sơ suy giảm) và tỉ lệ mất hiệp thật, cho B (0,55), A (θ = 30°, 35°, 40°) và A+B. Chọn theo số đo đó. Mã của A nằm ở commit `c2f91a1`, `269d0ec`.
2. **Lỗi lùi ra xa** (gói E phát hiện, có từ ADR-0011, chưa sửa): người đứng gần máy rồi lùi ra và tập ngay thì mất các rep đầu (6 rep → đếm 2–3, số đầu trễ khoảng 8 giây) vì đơn vị thân lấy theo cửa sổ 10 giây. Đây đúng là cách người thật dùng app. Thêm tiêu chí **A8:** đứng ở cỡ ×1,3 trong 4 s rồi ×0,65 và squat ngay → đếm đủ, số đầu trễ ≤ 0,5 s. Luật viết trước, có test tổng hợp.
3. **Soát độc lập gói W** (chưa chạy) và quyết A6.
4. **Gói D:** đọc kết quả lần chạy Parity 50243515990, kết luận nguyên nhân C2 (app 41/48, web 46/48 khi tối) có bằng chứng. Chưa sửa gì.
5. **C1 (10 khung/s, 44/48):** gói E đã chẩn đoán: gai một khung của tín hiệu đếm lọt qua bộ làm mượt ở nhịp thấp (`squat-mendeley-s001-good-side`, `squat-mendeley-s002-good-side`). Cần một luật chung, viết trước.
6. Dọn: `content/schema/exercise.schema.json` còn liệt kê `sym`, `pool`.
7. **Tích hợp:** PR #8 và #9 xanh và đã soát → gộp vào `m1-mvp` → CI và Device xanh trên `m1-mvp` → đẩy tiến `main` → kiểm link demo sống.
8. **Đo holdout v3, đúng một lần,** chỉ sau khi B2, B3 đạt trên Device: workflow `holdout.yml`, `holdout_ref=data/holdout-v3`, `engine_ref=<commit đã gộp>`, `confirm=PM-QC-R14`. Sau khi đo không được chỉnh engine theo kết quả v3.
9. Cập nhật cột "Hiện tại" của `docs/MVP_CHECKLIST.md` bằng số đã đo, viết `docs/qc/QC-R15.md`.
10. Dựng lại clip nội bộ (đếm từ rep 1): script ở máy anh Sơn, `C:\Users\MSI\Documents\App gymer\demo-noi-bo\`. Clip này không vào repo.

## Quyết định PM còn hiệu lực

- Không gộp nhánh đỏ vào `main`. Không tắt, nới hay bỏ cổng, test, số lần chạy lại để xanh.
- Người viết không tự chấm: mỗi thay đổi engine hoặc session có một agent khác soát.
- Tối đa hai cơ chế mới cho engine trong vòng này; không tên clip, tên người, tên dataset trong mã hay nội dung.
- Dữ liệu cấm: nhánh `data/holdout-*`; Mendeley ngoài s001, s002, s003, s004, s007, s010, s013, s016; MM-Fit w00, w12, w13; DVIDS 871026, 832907, 773312.
- Không chạy Firebase Test Lab. Không gửi anh Sơn APK.
- GitHub GraphQL bị chặn ở một số phiên: mở PR bằng REST (`gh api repos/<owner>/<repo>/pulls -f title=… -f head=… -f base=… -F draft=true`).

## Chỉ anh Sơn làm được

F1, F2, F3 trong checklist: tập thử 10 squat bằng điện thoại thật qua link demo, nghe giọng (nhất là câu "Hai."), thử chia sẻ thẻ kết quả.
