# ADR-0034: Tạm dừng, nghỉ thêm, cảm nhận của người tập và gợi ý buổi sau

- Trạng thái: **đề xuất, đã cài ở R21**, chờ PM; chữ **chờ anh Sơn và người có chuyên môn duyệt**.
- Liên quan: ADR-0012 (gói session).
- Code: `packages/session/src/{workout,advice,guidance}.ts`, `content/coach/session/guidance.json`,
  `apps/web-demo/src/components/FlowSheets.tsx`, `apps/web-demo/src/modes/{Guided,Manual}.tsx`.

## Bối cảnh

Trước R21, buổi tập không có nút tạm dừng, hết giờ nghỉ là tự đếm ngược, thoát giữa chừng thì mất hết, và không có chỗ nói "tôi đau".

## Quyết định

1. **Tạm dừng ở bất kỳ lúc nào.** Số đã đếm giữ nguyên, không đếm khi đang dừng, tập tiếp có 3-2-1. Trang ngủ quá 3 giây giữa hiệp (cuộc
   gọi, khoá màn) thì tự tạm dừng.
2. **Nghỉ theo người tập.** Nút "+30 giây", "Chưa sẵn sàng" ở lúc đếm ngược quay về nghỉ. Hết giờ nghỉ mà trang từng ngủ hoặc camera không
   thấy ai thì **chờ người tập bấm**, không tự chạy. Giờ nghỉ dự định và giờ nghỉ thật ghi riêng.
3. **Dừng là một kết quả, không phải hủy.** Dừng sớm hay thoát giữa chừng vẫn ra tổng kết với phần đã làm.
4. **Nút "Tôi thấy đau hoặc chóng mặt"** có ở lúc tạm dừng, nghỉ và tổng kết. Bấm là hết buổi: tắt giọng, hiện việc cần làm (nghỉ, khi nào
   gọi 115, khi nào hỏi nhân viên y tế), nói rõ app không chẩn đoán. Không khen, không chia sẻ, không đặt mục tiêu.
5. **Hỏi cảm nhận** bốn mức, có "Không chắc". Không bắt trả lời.
6. **Gợi ý buổi sau** theo thứ tự cố định, dòng đầu đúng thì dừng:

| # | Khi | Gợi ý |
|---|---|---|
| 1 | báo đau, chóng mặt | không đặt mục tiêu |
| 2 | nặng và chưa đủ số | bớt 2 rep (hoặc 5 giây) |
| 3 | nặng nhưng đủ số | giữ số, nghỉ thêm 30 giây |
| 4 | dừng sớm hoặc chưa đủ số | giữ nguyên |
| 5 | không trả lời, không chắc, hoặc camera quan sát đủ dưới một nửa | giữ nguyên |
| 6 | nhẹ | thêm 2 rep (hoặc 5 giây) |
| 7 | vừa sức hai buổi liền cùng mức | thêm 2 rep (hoặc 5 giây); một buổi thì giữ |

   Hơn 14 ngày chưa tập thì giữ mức cũ. Mỗi gợi ý kèm lý do và câu "Đây chỉ là gợi ý. Bạn quyết định." App không tự đổi kế hoạch.
7. **Không dùng** cân nặng, tuổi, giới tính, ngoại hình. Không yêu cầu thử sức tối đa.
8. **Tập không cần camera** dùng chung máy trạng thái. Người tập tự nhập số; mọi nơi ghi "Tự ghi, camera không đo"; không có thẻ chia sẻ.

## Hệ quả

- Bước tăng 2 rep, 5 giây, 30 giây nghỉ và mốc 14 ngày là **lựa chọn của dự án**, chưa có nguồn nào đã đọc chống lưng. Hai nguồn định đọc
  (ACSM 2026, PMC11349676) chưa mở được từ môi trường này.
- Gợi ý chỉ nhớ buổi trước khi người tập chọn lưu lịch sử (ADR-0035).
