# ADR-0035: Lịch sử buổi tập trên máy: có phiên bản, cứu được, xoá được

- Trạng thái: **đề xuất, đã cài ở R21**, chờ PM.
- Liên quan: luật vàng 5 (riêng tư), ADR-0016 (PWA).
- Code: `packages/session/src/history.ts`, `apps/web-demo/src/lib/{localData,draft}.ts`,
  `apps/web-demo/src/components/HistoryPanel.tsx`.

## Quyết định

1. **Chỉ lưu khi được chọn.** Ô "Lưu kết quả buổi này" tắt sẵn. Đã chọn thì các buổi sau lưu luôn, **từng hiệp một**, nên cuộc gọi hay
   lần tải lại không làm mất phần đã tập. Bỏ chọn thì xoá buổi đang xem. Không ghi được lựa chọn thì ô trở về như cũ và nói lý do.
2. **Chỉ có con số:** ngày, bài, kế hoạch, số đếm, số quan sát đủ, số đạt form, cảm nhận, giờ nghỉ, cách kết thúc. Không khung hình, không
   toạ độ khớp, không cân nặng.
3. **Khoá trong bộ nhớ trình duyệt:**

| Khoá | Nội dung |
|---|---|
| `gfe.history.v2` | `{version: 2, workouts: […]}`, tối đa 200 buổi |
| `gfe.history.keep` | lựa chọn lưu |
| `gfe.history.damaged` | phần không đọc được, giữ để tải về |
| `gfe.draft.v1` | các buổi bị ngắt mà chưa lưu, tối đa 20, chỉ trong thẻ này (`sessionStorage`). Đã chọn lưu thì chỉ dùng khi máy hết chỗ |
| `gfe.lang.v1` | ngôn ngữ, chỉ khi người dùng bấm đổi |

4. **Bản nháp là một danh sách.** Bắt đầu buổi mới không đè buổi bị ngắt trước đó; thẻ "chưa lưu" hiện đủ các buổi, lưu hoặc bỏ cùng lúc.
   **Đây là ngoại lệ có chủ ý** của luật "không ghi gì khi chưa hỏi". Nó cần để một cuộc gọi hay lần tải lại không làm mất hiệp đã
   tập; nó chết cùng thẻ trình duyệt, chỉ có con số, và được nói rõ ở trang Riêng tư. Test riêng tư liệt kê từng trường được phép.
5. **Không nhân đôi:** mã buổi = giờ bắt đầu + tên bài; lưu lại là ghi đè.
6. **Chuyển đổi:** đọc mảng `gfe.history.v1` của R13, ghi sang v2 rồi bỏ khoá cũ.
7. **Hỏng thì nói.** JSON hỏng: phần đọc được vẫn hiện, phần hỏng để riêng và nằm trong file tải về. Không đủ chỗ để riêng thì để nguyên
   tại chỗ, không ghi đè. Bộ nhớ đầy hoặc bị chặn: báo rõ là chưa lưu, kết quả vẫn ở trên màn.
   **Lịch sử của phiên bản mới hơn** (`version` > 2): chỉ đọc, tải về và xoá hết; không ghi đè để khỏi mất trường lạ. Giá trị lạ (vd. cách
   kết thúc không biết) thì để riêng, không đoán.
8. **Xoá thật.** Xoá từng buổi, xoá lịch sử (hai bước), và ở trang Riêng tư "Xoá mọi thứ trang này đã lưu": xoá mọi khoá `gfe.` ở cả hai bộ
   nhớ rồi kiểm lại, còn sót thì báo chưa xoá được. Xoá ở một thẻ thì thẻ khác cũng quên ngay (sự kiện `storage`; khoá `gfe.deleted` được
   ghi rồi xoá liền để báo cả khi không có gì khác để xoá).
9. **Một buổi, một bản ghi, ở một chỗ.** `apps/web-demo/src/lib/localData.ts` là nơi duy nhất ghi buổi tập: vào lịch sử nếu đang chọn lưu,
   không thì vào bản nháp của thẻ. Thẻ khác bỏ chọn lưu thì phần đã ghi của buổi đang tập rời lịch sử về bản nháp. Bản ghi đã bị xoá thì
   thẻ còn mở buổi đó không ghi lại, trừ khi người tập tích ô lưu lần nữa. Bộ nhớ đầy giữa buổi thì bản mới nhất chờ ở thẻ "chưa lưu".
10. **Hai thẻ ghi cùng lúc:** `localStorage` không có khoá, nên thẻ này có thể ghi đè việc xoá của thẻ kia. Bản ghi vừa lấy ra mà hiện lại
    trong 500 ms thì được lấy ra lần nữa. Hai thẻ cùng **lưu** hai buổi khác nhau đúng một lúc thì vẫn có thể mất một buổi: coi là rất hiếm
    vì một người tập một buổi mỗi lúc.

## Phương án đã loại

IndexedDB: hợp với dữ liệu lớn, nhưng ở đây tối đa khoảng 100 KB và cần ghi đồng bộ lúc trang sắp bị đóng (`pagehide`). Đồng bộ lên máy
chủ: trái luật riêng tư.

## Hệ quả

- Xoá dữ liệu trình duyệt là mất lịch sử. Giao diện nói rõ và có nút tải về JSON. Chưa có nút nạp lại file đó.
- iOS có thể tự xoá bộ nhớ trang ít dùng; thêm vào màn hình chính thì bền hơn. Chưa kiểm trên iPhone thật.
