# QC-R21 — chấm R20 (Nhìn cơ, PR #20) và R21 (Bài squat trọn vẹn, PR #21) (PM, 23/12/2026)

Chấm trên commit cuối `c8214eb` (chứa cả R20 `79ecf49`). Mọi số ở mục 2 và 3 là số PM tự đo hoặc tự đọc từ log CI và từ bài báo,
không chép từ round log.

## 1. Kết luận

- **R20 và R21 được nhận, gộp vào `main`.** Bản web mới lên trang demo sau lần gộp này.
- **MV (Nhìn cơ): nhận.** MV-1, 2, 4, 5, 6 đạt. MV-3 nhận ở dạng "ước tính", kèm ghi chú ở mục 4.
- **SQ (Bài squat trọn vẹn): PM chốt 8 tiêu chí builder đề xuất và thêm SQ-9.** SQ-1, 3, 4, 6, 7, 8 đạt. SQ-2 và SQ-5 đạt phần máy
  kiểm được; nội dung dạy, lời an toàn và luật gợi ý **chưa có huấn luyện viên hay nhân viên y tế duyệt** (SQ-9), nên milestone SQ
  chưa đóng. Giao diện đã ghi rõ "chưa được huấn luyện viên duyệt": giữ dòng đó cho tới khi có người duyệt.
- Không có lỗi chặn. Có 4 việc sửa nhỏ cho R22 (mục 7).

## 2. PM tự đo trên `c8214eb`

| Phép kiểm | Kết quả của PM | Khớp round log |
|---|---|---|
| CI + Device trên `c8214eb` và `79ecf49` | 46/46 kiểm tra xanh ở cả hai | có |
| `git diff origin/main -- counter.ts checkExercise.ts`; các file engine khác trong `packages/core/src` | 0 dòng; chỉ `index.ts` thêm export | có |
| Log CI `dev-gates (mp-full)` | G1 46/48, sai số 3/581, 0 rep ảo · G2 f_min 7,5 · G3 100 % · G5 đạt | có |
| Log CI `test` | 119 bộ, **1917 đạt, 2 bỏ qua** (round log ghi 1919/1919) | lệch nhỏ |
| Log CI `web-demo` | 270 đạt, 1 bỏ qua; chạy lặp WebKit 120 đạt | có |
| `scan-count-ux` (PM chạy tại máy) | A3 0 · A4 48/48 · A5 0 · A6 9/48 · 0 lần rút im lặng | có, bằng `main` |
| `muscles:fixtures --check` (PM chạy) | 2a 100 % · 2b, 2c 761/763 · 2d p99 0,077 · 2e 158/43 608 (0,4 %) · 2f 98,6 %, 566 ms | có |
| `loads:fixtures --check` (PM chạy) | 3a 68,1 / 70,3 % · 3b 172/172 có số (205 đếm) · 3c 67,6 / 72,2 % · 3d 420/420 · 3e 217/217 có số (231 đếm) · 3f 0/10 663 | có |
| `avatar-audit --check` (PM chạy) | 6 bộ, 3149 khung: 0 khung bàn chân rời cẳng, 0 lần đổi lớp | có |
| Cùng phép kiểm đó trên mã avatar **trước khi sửa** (PM đổi lại `packages/avatar/src` về `5a49ce6~1`) | trượt: 3419 bàn chân rời cẳng; squat-clean 429/186, squat-shallow 328/234 và 25 lần đổi lớp | có: phép kiểm bắt được đúng lỗi anh Sơn chỉ ra |
| `validate:content` | đạt | có |
| Test riêng tư | 0 yêu cầu mạng ra ngoài; `sessionStorage` chỉ có `gfe.draft.v1`, dưới 1000 byte, 21 tên trường được phép, không toạ độ khớp; "Xoá mọi thứ" để lại 0 khoá | có |
| Ảnh `docs/showcase/r20-*`, `r21-*` | PM đã xem: chân nối liền; cơ tím, lỗi form cam; tổng kết nói "quan sát đủ N lần"; màn báo đau không khen | có |

PM không chạy lại tại máy `eval.ts --gates` và `yarn test` (đã đọc thẳng log CI của commit cuối).

## 3. Đối chiếu số đo cơ với bài gốc (MV-1c)

PM đọc lại bảng gốc, độc lập với builder:

| Nguồn | Số đã đối chiếu | Sai |
|---|---|---|
| Khaiyat 2018, Bảng 1 (squat, lunge, cầu mông, gập bụng, nâng chân) | 40 | 0 |
| Ekstrom 2007, Bảng 1–4 (cầu mông, plank, plank nghiêng, lunge) | 32 | 0 |
| Escamilla 2016, Bảng 1 (gập bụng, plank, plank nghiêng) | 21 | 0 |
| Kowalski 2021, Bảng 1 (chống đẩy: ngực, tay sau, răng trước, thang) | 42 | 0 |
| Oliva-Lozano 2020, Bảng 3 (mẫu 11 nhóm số) | 48 | 0 |
| Escamilla 2024, Bảng 1 (cầu mông, bàn chân đặt phẳng) | 13 | 0 |
| Moore 2020 (số gộp mông nhỡ) | 6 | 0 |
| Snarr 2013 | 3 | 0 |

205 con số, sai 0. **Chưa đối chiếu:** Kim 2021 (3 số), Nadzalan 2021 (3 số; trang tạp chí chỉ cho xem tóm tắt, khớp về số người và hướng kết quả), các số "≈" đọc từ biểu đồ trong Oliva-Lozano, và dòng
"64, một nghiên cứu" của Moore 2020. Ghi chú: số gộp 43,12 của Moore cho bài dang chân đứng là của **chân trụ**, không phải chân đưa ra.

Khối lượng 7 đoạn thân trong `SEGMENT_TABLE` khớp các giá trị de Leva 1996 mà PM biết; PM cũng chưa mở được bài gốc, nên mục này
vẫn là "nguồn thứ cấp".

## 4. MV-3 (tải ước tính): PM quyết

- Đạt đúng như đã ghi: 3a, 3c, 3d, 3f.
- 3b, 3e: mô hình cho đáy > đỉnh ở **mọi rep có số** (172/172, 217/217). Tính trên mọi rep đã đếm thì squat là 217/231 = **93,9 %, dưới
  ngưỡng 95 %**; chống đẩy 172/205 = 83,9 %, hoặc 172/178 = 96,6 % nếu bỏ 27 rep quỳ gối (ngoài phạm vi "chống đẩy chuẩn").
- Các rep thiếu là rep **không hiện số** (rep đầu clip, lúc góc quay chưa chốt), không phải rep hiện số sai. Việc không hiện số khi chưa
  chắc là điều 3f đòi. Ngưỡng 3b, 3e PM viết đã không lường trường hợp "không có số".
- **Quyết định, đưa ra sau khi đã thấy số:** chấm 3b, 3e trên rep có số; lớp tải được bật, nhãn giữ chữ "ước tính". PM ghi rõ đây là PM
  đọc lại ngưỡng của chính mình, không phải builder dời ngưỡng.
- Điểm yếu còn lại, không che: luật quỳ gối (½ độ cao cổ chân) chọn sau khi thấy dữ liệu dev; chưa kiểm với cân lực thật; chênh
  trên–dưới của mô hình (2–5 điểm %) nhỏ hơn số đo của Mier 2014 (5–8 điểm %).

Hai câu hỏi của R20: nhận 43 bài (PM đếm nhầm 45) và 24 clip âm / 60 lượt (con số 55 của PM là số lượt của `device-replay`).

## 5. SQ: tiêu chí đã chốt

Giữ nguyên SQ-1…SQ-8 như builder đề xuất trong `docs/MILESTONES.md`. Thêm:

- **SQ-9 🎓** Một huấn luyện viên có chứng chỉ duyệt động tác mẫu, bài học và luật gợi ý squat; một nhân viên y tế duyệt lời an toàn
  và màn báo đau. Tên, ngày duyệt ghi vào sổ bằng chứng; dòng "chưa được huấn luyện viên duyệt" chỉ được gỡ khi có mục này.

Nguồn khoa học của R21, PM mở lại: tuyên bố ACSM 2026 (tập tới kiệt sức không cho kết quả tốt hơn; tầm vận động đầy đủ tăng sức
nhiều hơn), Singer 2024 (nghỉ > 60 giây lợi nhỏ, khoảng tin cậy gồm 0), Straub & Powers 2024 (bình luận lâm sàng, mức bằng chứng 5;
thân ngả thì tải dồn về hông, ống chân ngả thì dồn về gối). Câu chữ trong bài học không nói quá các nguồn này.

## 6. Trả lời câu hỏi của builder (R21 mục 8)

1. **SQ-1…SQ-8:** chốt, thêm SQ-9 (mục 5).
2. **"Cơ đã làm việc" hiện mức thay cho phần trăm:** giữ. %MVIC của hai cơ khác nhau không so thành tỉ lệ được, nên mức là cách nói
   đúng hơn. MV-5a (tổng 100 %) từ nay chỉ là phép kiểm nội bộ của `packages/core`.
3. **Câu trung thực:** builder nói đúng, câu của PM nói quá ở chỗ "theo tư thế của bạn". Sửa ở R22 (mục 7.1).
4. **Squat quay từ phía trước chỉ đếm, không nhận xét độ sâu:** nhận. Không nhận xét khi không đo được là đúng tinh thần SQ-3. Cái giá
   phải ghi nhận: trên clip dev, 149/373 rep squat thuộc trường hợp này. Màn hình phải luôn nói cách xoay người để được nhận xét.
5. **Test riêng tư cho phép `gfe.draft.v1`:** nhận. Danh sách trường được phép nằm trong test, không có hình hay toạ độ, trang Riêng tư
   đã nói rõ, và có nút xoá hết.

## 7. Yêu cầu sửa cho R22 (ưu tiên số 1)

1. **Câu trung thực mới** (thay câu ở QC-R20 mục 4.4, sau khi anh Sơn duyệt chữ):
   *"Mức của từng cơ lấy từ các nghiên cứu đo điện cơ trên người khác. App chỉ biết lúc nào bạn đang chuyển động. Không phải số đo
   cơ của bạn."* Dòng tải ước tính giữ nhãn riêng của nó.
2. **`loads:fixtures` in thêm một dòng "tỉ lệ rep có số"** (squat 217/231, chống đẩy mũi chân 172/178), chỉ báo cáo. Nếu chốt được
   góc quay sớm hơn mà 3f vẫn bằng 0 thì làm; không thì để nguyên.
3. **Sửa số và câu đã cũ:** round log ghi "1917 đạt, 2 bỏ qua"; `docs/adr/0034` mục Hệ quả còn ghi hai nguồn "chưa mở được" trong khi
   R21 mục 7.1 nói đã đọc.
4. **Đối chiếu nốt** Kim 2021 và Nadzalan 2021 với bảng gốc, ghi bảng/trang; không mở được thì ghi BLOCKED.

## 8. Chưa kiểm, giới hạn đã biết

- Chưa thử trên điện thoại thật (luật 13: chờ lần chạy cuối trước M6-6). WebKit cấu hình điện thoại chạy trong CI, không thay cho máy thật.
- Người thứ hai, thiếu sáng, bàn chân bị che: mới thử bằng dữ liệu khớp làm hỏng nhân tạo.
- Góc máy chéo chưa nhận ra được; iPhone tự xoá dữ liệu trang sau thời gian dài chưa thử.
- Phần mới chỉ có ở bản web; app Android/iOS chưa có các màn này.
- Số đo điện cơ là của người khác, đa số nghiên cứu nhỏ (7–40 người); cầu mông và plank có khoảng dao động rất rộng giữa các nghiên cứu.

## 9. Việc của anh Sơn (không cần cài gì)

1. Mở bản demo trên điện thoại, đi hết hành trình squat một lần; làm 5 squat và 5 chống đẩy, nhìn 2 giây xem có biết cơ nào đang làm.
2. Duyệt chữ: tên 18 nhóm cơ và 43 câu "vì sao" (R20 mục 6), phụ lục A của R21, và câu trung thực mới ở mục 7.1.
3. Quyết định có mời huấn luyện viên và nhân viên y tế duyệt nội dung squat không (SQ-9).
