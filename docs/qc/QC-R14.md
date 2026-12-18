# QC-R14 — hai luồng R14, lỗi "0 nhảy lên 3", và vòng hoàn thiện MVP

- Người chấm: PM/QC · Ngày: 18/12/2026
- Đối tượng: PR #7 `m1-holdout` @ `3fceef8` (R14) và PR #6 `ms-viral` @ `a151b01` (R14-web).
- Nhánh tích hợp: `m1-mvp` = `m1-holdout` + `ms-viral` (gộp sạch, không xung đột).
- Checklist đo được của MVP: `docs/MVP_CHECKLIST.md`.

## QC tự kiểm

1. **Trạng thái CI khớp round log.** `m1-holdout`: chỉ `device-replay` đỏ (G7). `ms-viral` và `main`: chỉ `replay-clips` đỏ (cắt clip lệch bảng digest; `m1-holdout` đã có bản sửa).
2. **Ảnh và clip R14-web:** QC xem ảnh trước/sau, hai thẻ kết quả, clip bản 3. Chỉ có avatar và giao diện.
3. **Tái hiện phản hồi của anh Sơn ("đang 0 nhảy lên 3").** QC chạy engine + session trên 12 clip dev. Cả 12 clip: con số xác nhận đứng ở 0 trong 2–3 rep đầu rồi nhảy thẳng lên 2 hoặc 3. Trong lúc đó engine vẫn báo số tạm 1, 2 (`reps.provisional`).

## Lỗi "0 nhảy lên 3"

- **Engine không đếm sai.** Đây là cơ chế mở hiệp theo bằng chứng (ADR-0010): engine giữ 2–3 chu kỳ đầu ở trạng thái "tạm" cho tới khi đủ bằng chứng là người dùng đang tập, rồi xác nhận cả cụm.
- **Lỗi nằm ở cách trình bày.** Số lớn và giọng HLV chỉ dùng số đã xác nhận. Người tập làm hai rep mà màn hình vẫn 0, không ai đếm "một, hai". Bản web hiện "1 đang xác nhận" bằng chữ nhỏ; clip nội bộ của PM thì bỏ hẳn số tạm.
- **Hệ quả đã thấy ở R13/R14-web mà chưa ai gọi tên:** "chạm → rep đầu được đếm 12,8 s" và clip trưng bày bản 3 bắt đầu ở "3/8".
- **Hướng sửa:** khi người dùng đã chủ động vào hiệp, số lớn và giọng đếm theo số xác nhận cộng số tạm. Nếu engine huỷ lần mở hiệp thì rút số lại. Engine giữ nguyên. Tiêu chí: A3–A6, E5, E9 trong checklist.

## Đánh giá R14 (`m1-holdout`)

**Đạt:**
- Phần A: sửa đúng lỗi dải màu, bằng chứng từng khung trên 6 clip; ADR-0017 viết trước mã. Khi tối, rep mất giảm 82 → 18.
- Phần C: máy đo holdout chạy được; tập dượt trùng số dev ở 28/28 lượt.
- Phần B: dừng đúng luật dừng. Số đo cho thấy cả ba cách gộp đối xứng đều tệ hơn cách hiện tại (25 so với 19 rep mất).
- Tìm ra byte clip khác nhau theo đường SIMD của x264 trên từng loại CPU.

**Chưa đạt (builder tự báo, QC xác nhận):** B2, B3, C1, C2, C4 trong checklist. Luật 13 chưa đạt vì `device-replay` đỏ ở G7.

Nhận xét của PM: việc sửa màu làm lộ ra các ca khó mà trước đây bị che vì khung tối bị cắt đen. Đó là tiến bộ thật, nhưng cổng thì vẫn đỏ thật.

## Đánh giá R14-web (`ms-viral`)

**Đạt:** MS-15 … MS-18 về chức năng (E1–E4, E6–E8 trong checklist). Test WebKit chập chờn đã tìm ra nguyên nhân gốc và có cổng lặp 30 lượt.

**Chưa đạt:**
1. Clip trưng bày bắt đầu ở "3/8" (E9), cùng gốc với lỗi "0 nhảy lên 3".
2. Chưa có hướng dẫn cài cho iPhone (E10).
3. Hai ADR trùng số 0017 (`0017-frame-colour-range` và `0017-share-from-joints`).
4. Tư thế avatar trên thẻ kết quả squat trông gò bó (tay co lên đầu, đứng trên mũi chân). Chọn khung đẹp hơn: đang đứng dậy, gần đỉnh.

## Quyết định PM

1. **Chưa gộp gì vào `main`.** Hai nhánh gộp vào `m1-mvp`. `main` chỉ nhận khi `m1-mvp` xanh cả CI lẫn Device.
2. **Chưa đo holdout v3.** M1-9 đòi dev đạt cổng trước. Đo ngay sau khi B2, B3 đạt.
3. **Trả lời builder R14:**
   - Mã `sym/pool` không dùng: gỡ khỏi `packages/core`, giữ trong lịch sử git và ADR-0018.
   - G6: giữ ngưỡng ≥ 45/48 làm tiêu chí MVP (C1). Job CI giữ nguyên.
   - Cắt clip `no-asm`: hoãn. Bảng digest nhiều dòng cộng cache clip của `main` đủ dùng cho vòng này.
4. **Vòng hoàn thiện MVP do sub-agent làm, PM chấm** (anh Sơn chỉ đạo 18/12/2026). Người viết không tự chấm: mỗi nhánh có một agent khác soát trước khi PM chấm.

| Gói | Nhánh | Phạm vi được sửa | Tiêu chí |
|---|---|---|---|
| W — đếm từ rep 1 và hoàn thiện web | `m1-mvp-count` | `packages/session`, `apps/web-demo`, `docs/showcase`, `README*`, `docs/adr` | A3, A4, A5, A6, E5, E9, E10; không làm xấu E1–E4, E6–E8 |
| E — rep ảo và ca khó của engine | `m1-mvp-engine` | `packages/core`, `content/exercises`, `tools/fixtures` | B2, B3, C1; giữ A1 ≥ 46/48, B1 = 0, D1 ≥ 80%; luật viết trước, có luật dừng |
| D — lệch app/web khi tối (chỉ điều tra) | `m1-mvp-parity` | `android/`, `tools/device`, workflow; không commit fixture | báo cáo nguyên nhân C2 có bằng chứng và đề xuất sửa |

5. **Dữ liệu cấm đụng** (mọi agent): nhánh `data/holdout-*`; Mendeley ngoài s001, s002, s003, s004, s007, s010, s013, s016; MM-Fit w00, w12, w13; DVIDS 871026, 832907, 773312.

## Việc chỉ anh Sơn làm được

F1, F2, F3 trong checklist. Ba mục này quyết định MVP có "đến tay người dùng" được hay không, và không máy nào thay được.
