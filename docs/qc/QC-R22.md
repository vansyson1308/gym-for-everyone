# QC-R22 — chấm R22 (sửa theo QC-R21, PR #23) (PM, 23/12/2026)

Chấm trên commit cuối `071b9e4`. Mọi số ở mục 2 là số PM tự đo hoặc tự đọc từ log CI và từ bài báo.

## 1. Kết luận

- **R22 được nhận, gộp vào `main`.** Xong 3 trong 4 mục của QC-R21 mục 7. Mục 1 (câu trung thực mới) **BLOCKED đúng quy định**:
  anh Sơn chưa duyệt chữ, builder không tự sửa.
- Màn hình người tập không đổi gì trong round này (PM đã tự kiểm, mục 2).
- PR #22 (nhánh `m4-r22-qc-fixes`) đã đóng, không gộp: có sửa ngoài 4 mục. PR #23 thay nó và chỉ chứa đúng 4 mục.

## 2. PM tự đo trên `071b9e4`

| Phép kiểm | Kết quả của PM | Khớp round log |
|---|---|---|
| CI + Device trên `071b9e4` | 45/45 kiểm tra xanh (giống `main`, trừ job `deploy` chỉ chạy trên `main`) | có |
| File đổi | 8 file: 4 tài liệu, `load.ts` và test của nó, `tools/fixtures/loads.ts` và test của nó | có |
| `counter.ts`, `checkExercise.ts` so với `main` | 0 dòng | có |
| `loads:fixtures --check` (PM chạy) | 3a 68,1 / 70,3 % · 3b 174/174 có số (205 đếm) · 3c 67,6 / 72,2 % · 3d 420/420 · 3e 226/226 có số (231 đếm) · 3f 0/10 663 | có |
| Dòng mới "rep có số" | squat 226/231 (97,8 %) · chống đẩy mũi chân 174/178 (97,8 %) · quỳ gối 27, cố ý không có số | có |
| **Người tập có thấy khác không** (PM tự kiểm): băm mọi khung có hiện số (clip, thời điểm, giá trị) với `load.ts` của `main` và của R22 | hai mã băm **giống hệt** (`078354e6…`), 10 663 khung; với `load.ts` cũ phép đo ra lại 172 và 217 | có |
| Đổi thử 1 giây về 2 giây trong `load.ts` | 1 test trượt ("settles on the side within a second…"); trả lại thì 18/18 đạt | có |
| Kim 2021, Bảng 1 (gối 90°, hông dang 0°, n = 33) | lưng dưới 46,95 · mông lớn 21,10 · nhị đầu đùi 15,15: PM mở bản PDF, khớp cả 3 | có |
| Nadzalan 2021, Bảng 2 (chống đẩy thường, n = 30) | ngực 57,59 · vai trước 47,50 · tam đầu 42,45: PM mở bản PDF, khớp cả 3 | có |
| Log CI `test` | 119 bộ, 1920 đạt, 2 bỏ qua | có (builder ghi 1922 trên máy mình, ở đó 2 test cắt clip chạy được) |
| Log CI `dev-gates`, `web-demo` | G1 46/48, 3/581, 0 rep ảo; G3, G5 đạt · 270 đạt, 1 bỏ qua; lặp WebKit 120 đạt | có |
| `device-smoke` | cả hai phần đạt, 0 crash, **0 ANR**; phần đo 29,5 khung/giây | có |
| `device-replay`, G7 | 46/48 clip lõi, 68/71 mọi bài, 0/55 rep ảo · blur 41, dark 44, lowres 45, 0 rep ảo · đạt | có |

Với hai bài này, phần đối chiếu số đo cơ của QC-R21 mục 3 lên 211 con số, sai 0. Còn chưa đối chiếu: các số "≈" đọc từ biểu đồ
trong Oliva-Lozano 2020 và dòng "64, một nghiên cứu" của Moore 2020.

## 3. Nhận xét

1. **MV-3e nay đạt cả theo câu chữ gốc của QC-R20:** 226/231 = 97,8 % trên mọi rep squat đã đếm (ngưỡng 95 %). MV-3b trên mọi rep chống
   đẩy đã đếm là 174/205 = 84,9 %; 27 rep thiếu là rep quỳ gối, ngoài phạm vi "chống đẩy chuẩn", nên vẫn chấm như QC-R21 mục 4.
2. **Mức 1 giây được chọn sau khi đo thử năm mức trên dữ liệu dev.** Builder nói rõ điều này và không lấy mức cho tỉ lệ cao nhất. PM nhận,
   vì phần người tập thấy không đổi một khung nào và 3f vẫn bằng 0; đổi lại, con số 97,8 % không được coi là bằng chứng độc lập.
3. **Nadzalan 2021 ghi đơn vị là %MVC và độ lệch chuẩn rất nhỏ (1,2–2,6) cho 30 người**, khác thường với số đo điện cơ. App chỉ dùng số
   trung bình, gộp với các nghiên cứu khác; giữ nguyên, ghi chú này để người sau biết nguồn này yếu hơn.

## 4. Việc cho R23 (ưu tiên số 1)

1. **Câu trung thực mới**, khi anh Sơn đã trả lời "duyệt" (chữ ở QC-R21 mục 7.1; bản tiếng Anh ở R22 mục 8).
2. **Ba chỗ sai builder tự tìm ra (R22 mục 8): cho phép sửa.** ADR-0035 (câu "Một thẻ, hoặc đồng hồ đúng: 0 lần" sai khi máy hết chỗ lưu và
   mở hai thẻ: ghi đúng 52/477 396 và nói rõ hệ quả là thẻ kia có thể chưa biết lời báo đau); R21 mục 7.2 ("sót ba" thành "sót bốn").
3. **Hai test cắt clip bị bỏ qua trên CI vì thiếu `ffmpeg`:** cài `ffmpeg` cho job `test`, hoặc để nguyên và ghi lý do bỏ qua ngay trong tên
   test. Không được để một test "bỏ qua" mà không ai biết vì sao.
4. **ANR của app Android trên máy ảo chậm:** 1 lần trong 4 lần chạy job chụp màn hình gần nhất (`c8214eb` 0, `9cea582` lần đầu 1, lần chạy lại 0,
   `071b9e4` 0). Chưa rõ nguyên nhân. Việc cần làm: khi có ANR, job lưu thêm tệp trace của hệ thống (`/data/anr`) vào artifact để lần sau đọc
   được luồng nào đứng. Chưa cần sửa app khi chưa có trace.

## 5. Còn treo, không thuộc builder

- Anh Sơn duyệt chữ: câu trung thực mới; tên 18 nhóm cơ và 43 câu "vì sao" (R20 mục 6); phụ lục A của R21.
- SQ-9: huấn luyện viên và nhân viên y tế duyệt nội dung squat. Milestone SQ chưa đóng.
- Anh Sơn thử bản demo trên điện thoại (QC-R21 mục 9.1).
