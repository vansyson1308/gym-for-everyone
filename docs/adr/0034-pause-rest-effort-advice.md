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
| 2 | nặng và chưa đủ số (có hiệp chưa đủ, hoặc bớt hiệp; lý do nói rõ là cái nào) | bớt 2 rep (hoặc 5 giây) |
| 3 | nặng nhưng đủ số, hoặc chỉ thiếu vì camera (R23) | giữ số, nghỉ thêm 30 giây |
| 4 | dừng sớm hoặc chưa đủ số | giữ nguyên |
| 5 | không trả lời sau hiệp cuối, có "Không chắc", hoặc số rep có nhận xét dưới một nửa (camera không thấy đủ, hoặc lỗi còn đang đo thử; lý do nói rõ là cái nào) | giữ nguyên |
| 6 | dưới một nửa số rep quan sát đủ là đạt form | giữ nguyên |
| 7 | đây là buổi đầu của bài này được tập xong sau một lần báo đau (đau ở bài nào cũng tính) | giữ nguyên |
| 8 | nhẹ | thêm 2 rep (hoặc 5 giây) |
| 9 | vừa sức hai buổi liền cùng mức, cả hai buổi đều có trả lời | thêm 2 rep (hoặc 5 giây); một buổi thì giữ |

   Bài giữ không có rep, nên từ R23 dòng 5 và 6 tính theo thời gian: camera quan sát đủ dưới một nửa thời gian giữ, hoặc có điều cần sửa trong
   hơn một nửa thời gian giữ, thì giữ nguyên. Có lỗi mức `danger` (plank võng lưng) một lần cũng giữ nguyên. Trước đó một plank võng lưng suốt vẫn
   được gợi ý "thêm một chút". Giữ thành từng đoạn (ra khỏi tư thế từ 5 giây trở lên trong một hiệp) cũng giữ nguyên, với lý do riêng; đứng đồng
   hồ vì máy quay thì không tính.
   **Thiếu vì camera không phải là thiếu** (R23, sau lượt phản biện 3): hiệp mà camera bỏ lỡ từ 5 giây trở lên, và với bài giữ thì cộng phần bỏ lỡ
   vào là đủ số, có lý do riêng ("Có lúc camera chưa thấy rõ bạn…") và không bị bớt vì thiếu số. Trước đó người giữ 45 giây cho mục tiêu 30, bàn chân
   khuất 22 giây, bị gợi ý "bớt một chút".
   **Chỉ miễn phần có thể đã mất** (R24, QC-R23 M1). Trước đó 5 giây mất hình miễn hết phần thiếu, dù thiếu bao nhiêu. Nay, với bài đếm rep:
   - Hiệp được tính là thiếu vì camera khi số đã đếm **cộng số rep camera có thể đã bỏ lỡ** (`mayMiss`, lưu cùng hiệp) đạt mục tiêu.
   - Ước theo nhịp của chính người tập: khoảng cách giữa hai rep liền nhau, đã bỏ thời gian camera không thấy, lấy trung vị. Không đếm được rep nào
     thì theo nhịp của hiệp khác trong buổi.
   - Tính ở **từng quãng giữa hai rep đã đếm**: (thời gian không thấy + tối đa 3 nhịp thấy được ngay cạnh đó) chia cho nhịp. Ba nhịp vì khoảng mất
     hình cắt dở một rep ở mỗi đầu, và bộ đếm còn giữ một rep chờ nửa sau. Thấy rõ lâu hơn thế mà không có rep thì đó là người tập nghỉ.
   - Quãng sau rep cuối: khoảng vắng liền dài nhất thường là lúc đi tới điện thoại, nên trừ tối đa 5 giây; tay khuất thì không trừ, vì người vẫn ở đó.

   Người phản biện độc lập thử 343 hiệp thật bị che giữa chừng: bản đầu của R24 đổ lỗi cho người tập ở 156 hiệp (`main`: 0), bản này 5 hiệp, đều
   thiếu đúng một rep trong ước tính. Mười rep đủ rồi bỏ đi 5–8 giây với mục tiêu 14 thì gợi ý bớt, như trước khi có luật miễn.
   **Bài giữ** thì cộng giây thật: giữ 5 giây, camera không thấy 34,4 giây trên mục tiêu 40 là 39,6, vẫn tính là thiếu. Tập thêm vài giây thì đủ.
   **R25 (F4):** ngưỡng 5 giây chỉ là ngưỡng lời tổng kết và ước lượng rep, không phải ngưỡng độ tin cậy của thời gian giữ.
   Nếu phần thiếu của một hiệp được giải thích trọn bằng thời gian camera đã mất (sau khi đã loại phần đi tới điện thoại như R24), dù dưới 5 giây,
   giữ nguyên số giây mục tiêu; nếu người tập nói "nặng", thêm thời gian nghỉ như luật cũ. Không cộng vào số giây thực đo và không tự tăng mức.
   Nếu thiếu 400 ms nhưng chỉ có 399 ms camera không đo được thì vẫn thiếu. Các luật rep và báo đau giữ nguyên.
   **Giữ thành từng đoạn bằng nút tạm dừng** cũng là giữ từng đoạn: đoạn liền mạch dài nhất phải đạt mục tiêu thì mới được gợi ý tăng, kể cả khi
   tập không cần camera.
   Đang ở mức thấp nhất mà cần bớt thì bớt hiệp, rồi nghỉ thêm, rồi giữ. Hơn 14 ngày chưa tập thì giữ mức cũ. Mỗi gợi ý kèm lý do và câu "Đây chỉ là gợi ý. Bạn quyết định." App không tự đổi kế hoạch.
7. **Không dùng** cân nặng, tuổi, giới tính, ngoại hình. Không yêu cầu thử sức tối đa.
8. **Tập không cần camera** dùng chung máy trạng thái. Người tập tự nhập số; mọi nơi ghi "Tự ghi, camera không đo"; không có thẻ chia sẻ.

9. **Báo đau trước rep đầu tiên cũng được nhớ**, kể cả khi không lưu lịch sử. Báo đau ở một bài thì **mọi bài** lần sau bắt đầu không
   quá mức mặc định của bài đó, cho tới khi tập **xong** một buổi của chính bài đó mà không đau. Dừng sớm sau một rep không tính là xong;
   từ R23, một rep rồi bấm "Xong hiệp" ở mọi hiệp cũng không: xong là **đủ số ở mọi hiệp** của kế hoạch buổi đó.
   **Từ R24 (QC-R23 mục 5.7) buổi đó còn phải ít nhất bằng mức khởi đầu của bài** (squat: 2 hiệp × 10). Trước đó một buổi 1×3 trọn vẹn là đủ
   để mức nặng cũ quay lại. Tập ít hơn mức khởi đầu mà xong, không đau, thì gợi ý được tăng từng bước nhỏ **về phía** mức khởi đầu, không
   vượt quá nó: 1×3, 1×5, … 1×10, 2×10; xong 2×10 thì hết hạn chế.
   Đồng hồ máy bị chỉnh lùi sau lúc báo đau thì chỉ còn số thứ tự buổi làm chứng, nên cần **hai** buổi như vậy thay vì một.
   Mức này áp cả cho kế hoạch còn trên màn (kể cả khi báo đau ở thẻ khác), nút "Tập lại" (R23) và kế hoạch trong đường dẫn; buổi **đang tập** thì không đổi kế
   hoạch. Bài vừa báo đau thì không có mục tiêu nào. Tổng kết và màn chọn bài nói như nhau. Lời báo đau còn nhớ khi bỏ bản nháp và khi tải
   lại trang, tới khi đóng thẻ hoặc xoá dữ liệu.
   "Tập xong sau khi báo đau" nghĩa là buổi đó **bắt đầu sau lúc báo**, đúng cả theo số thứ tự buổi lẫn theo đồng hồ. Báo đau muộn ở tổng
   kết của buổi cũ thì buổi đã tập trước lúc báo không gỡ được. Buổi mang ngày ở tương lai (đồng hồ sai) không chứng minh được gì. Kế hoạch
   bị hạ mà màn không có thẻ gợi ý thì có một câu nói lý do.
10. **Chạm đúp không bấm nhầm.** Mỗi khi màn đổi (sang bước khác, tấm mới, câu hỏi "Xoá hết?"), trang bỏ qua mọi chạm trong 500 ms. Phần
    nằm dưới một tấm phủ hoặc dưới ngăn chi tiết không chạm, không Tab tới được.
    Tải lại trang hay bấm Back **không phải là một cú chạm**: không buổi nào tự bắt đầu, kể cả từ nút "Thử ngay" hay đường dẫn.
11. **Không khen khi chưa làm gì.** Buổi kết thúc với 0 lần, 0 giây thì không có câu "Làm tốt lắm".
12. **Dữ liệu mẫu chạy như thật không phải buổi tập của ai:** không lưu, không gợi ý, không chia sẻ, và tổng kết nói rõ.

## Hệ quả

- Tập không camera: báo đau giữa hiệp thì số rep của hiệp đó không được hỏi, nên không ghi.
- Không lưu lịch sử thì lời báo đau chỉ sống trong thẻ đang mở: còn sau khi tải lại trang, mất khi đóng thẻ.
- Bước tăng 2 rep, 5 giây, 30 giây nghỉ và mốc 14 ngày là **lựa chọn của dự án**. Hai nguồn đã đọc ở R21 mục 7.1 (ACSM 2026, Singer 2024
  PMC11349676) không nêu con số nào cho các bước này.
- Gợi ý chỉ nhớ buổi trước khi người tập chọn lưu lịch sử (ADR-0035).
