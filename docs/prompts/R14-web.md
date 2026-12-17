Bạn là builder của dự án Gym for Everyone (repo vansyson1308/gym-for-everyone). Làm việc hoàn toàn tự chủ, không hỏi lại giữa chừng. Gặp chỗ mơ hồ thì chọn phương án hợp lý nhất theo SPEC và ghi lại trong round log.

1. **Chuẩn bị.**
   - Tạo nhánh `ms-viral` từ đầu nhánh `main` (đã gồm R13). Mở PR nháp vào `main`. **Không merge** (luật Git trong `CLAUDE.md` đã sửa: QC gộp).
   - Đọc `CLAUDE.md`, skill `gfe-round-protocol`, rồi:
     - `docs/qc/QC-R13.md`: "Đánh giá" và "Quyết định PM";
     - `docs/MILESTONES.md`: MS-15 … MS-18;
     - `docs/DESIGN.md` mục 6;
     - `docs/qc/MS-9-phan-hoi.md` nếu có (anh Sơn thử link trên điện thoại). Có thì sửa các lỗi trong đó trước mọi việc khác.
   - Một phiên builder khác làm song song trên nhánh `m1-holdout` theo `docs/prompts/R14.md`. **Phiên này không sửa** `packages/core`, `content/exercises`, `fixtures`, `android/`, `ios/`, `tools/device`, `tools/fixtures`.
   - **Việc đầu tiên:** sửa test chập chờn nêu ở QC-R13 "Chưa đạt" mục 6 (`cross.spec.ts`, "stop and skip at every step", WebKit máy tính). Tìm nguyên nhân gốc, chứng minh bằng chạy lặp ≥ 30 lượt trên WebKit. Không bật `retries`.
   - Mỗi lần đẩy lên `main` thì link demo mới đổi. Nhánh `ms-viral` không tự lên Pages; dùng artifact `web-demo-<sha>` để kiểm.

2. **Đây là Round R14-web — làm cho bản demo đáng được chia sẻ.**
   - Kết quả phải có: người lạ mở link thấy ngay một hình người lớn, rõ, đang tập; tập xong có thứ để khoe mà không lộ mặt, không lộ nhà.
   - Thứ tự ưu tiên: A → B → C → D → E. A, B, C phải xong.
   - Không chạy Firebase Test Lab. Không gửi anh Sơn APK.

3. **Phần A — sân khấu và tự căn khung** (MS-15).

   a. **Tự căn khung:** ở chế độ không có hình camera (xem thử, buổi mẫu, "Chỉ hiện avatar"), khung nhìn bám theo hộp bao của avatar.
      - Người đứng: cao 60–75% màn hình. Người nằm ngang (push-up, plank): dài ≥ 80% bề ngang.
      - Khung nhìn chuyển mượt, không giật theo từng khung. Tôn trọng "giảm chuyển động".
      - Thẻ số rep và thẻ lời sửa không che thân avatar.
      - Test Playwright đo tỉ lệ hộp bao trên ảnh chụp cho squat nghiêng, squat chính diện, push-up, plank.
   b. **Sân khấu:** vạch sàn, bóng đổ mờ dưới avatar, nhịp nháy nhẹ ở con số khi rep được xác nhận. Tự vẽ, không thư viện ngoài.
   c. **Sửa hình "Đặt máy":** avatar push-up và plank đang lơ lửng chéo trên vạch sàn. Avatar phải nằm hoặc đứng trên vạch sàn, đúng tư thế bắt đầu của bài.
   d. **Bộ mẫu chính đổi sang dữ liệu có nhãn form đã kiểm.**
      - Bộ `pushup-slowing` (MM-Fit, quay chéo 45°) báo "0/10 đạt form" trong khi dữ liệu nguồn không có nhãn form và góc quay lệch `camera.view` của bài. Một bản trưng bày không được chiếu lời sửa chưa biết đúng sai.
      - Chọn trong dev: một hiệp có lỗi nhãn mức "rõ" mà engine bắt đúng, và một hiệp sạch, đều quay đúng góc của bài. Ghi id clip và nhãn làm căn cứ.
      - Bộ lệch góc vẫn được giữ ở tab "Xem thử" nếu trang nói rõ là lệch góc và không chấm form.

4. **Phần B — khoe kết quả mà không lộ mặt** (MS-16).

   a. **Thẻ kết quả:** ảnh PNG dựng ngay trong máy sau tổng kết buổi, hai cỡ 1080×1920 và 1080×1080. Có avatar ở tư thế đẹp nhất, bài tập, số rep đếm được và đạt form, nhịp, tên dự án và link demo. Không có cân nặng, chiều cao, tên người, vị trí.
   b. **Clip phát lại bằng avatar:** 5–8 giây, dựng từ toạ độ khớp của chính người tập (rep đẹp nhất hoặc 3 rep cuối), có số đếm. Dùng canvas và `MediaRecorder`; trình duyệt không hỗ trợ thì chỉ có ảnh.
   c. **Chia sẻ:** Web Share API (kèm file) nếu có, không thì nút tải về. **Không tải lên đâu cả.** Người dùng tự chọn nơi gửi.
   d. **Bằng chứng riêng tư:**
      - đường dựng thẻ và clip chỉ nhận toạ độ khớp, không nhận phần tử video hay khung hình camera (kiểm bằng kiểu dữ liệu và test);
      - test riêng tư MS-3 thêm bước dựng thẻ và clip: 0 yêu cầu ra ngoài nguồn.

5. **Phần C — vào tập trong một chạm, thử thách bằng link** (MS-17).

   a. **"Thử ngay 5 squat"** ở trang đầu: một chạm → xin quyền camera → kiểm tra nhanh → đếm. Đo thời gian từ chạm tới rep đầu tiên được đếm (Playwright, camera giả bằng dữ liệu khớp) và ghi vào round log.
   b. **Link thử thách:** `?c=<bài>-<rep>x<hiệp>` (ví dụ `?c=squat-20x1`). Mở link thấy "Thử thách 20 squat" và nút bắt đầu. Thẻ kết quả kèm đúng link đó.
      - Tham số chỉ gồm bài, số rep, số hiệp. Không có dữ liệu cá nhân. Tham số lạ hoặc ngoài khoảng cho phép thì bỏ qua và về trang đầu.
      - Chạy offline được như các trang khác.
   c. **Lời mời cài lên màn hình chính** hiện sau khi xong buổi đầu tiên, một lần, có nút bỏ qua.

6. **Phần D — giọng HLV qua cổng nghe máy** (MS-18).

   a. `docs/qc/QC-R13.md` có danh sách clip PM nghi đọc chưa rõ (kiểm bằng nhận dạng tiếng nói, không phải tai người).
   b. Thêm bước kiểm vào `tools/voice` và `voice-packs.yml`: mỗi lần đọc được một bộ nhận dạng tiếng nói mã nguồn mở (license hợp lệ) chép lại; chọn lần đọc có lời chép khớp câu gốc sau chuẩn hoá. Tối đa 6 lần đọc cho một câu.
      - Clip quá ngắn thì bộ nhận dạng hay sai: tự tìm cách kiểm đáng tin (đệm lặng, đọc trong câu mang rồi cắt…) và báo bảng tỉ lệ khớp.
      - Câu không có lần đọc nào khớp: ghi vào round log; thử viết lại câu bằng skill `gfe-coach-lines`, giữ nghĩa.
   c. Sinh lại gói giọng, cập nhật manifest và trang nghe thử. Trang nghe thử đánh dấu câu nào mới đổi.
   d. Có góp ý nghe của anh Sơn trong `docs/qc/MS-9-phan-hoi.md` thì ưu tiên góp ý đó hơn kết quả máy.

7. **Phần E — clip trưng bày bản 3 và README.**
   - Quay lại từ màn tập mới với bộ mẫu ở mục 3d. Ba giây đầu phải có avatar lớn và con số đang đếm. Có cảnh thẻ kết quả.
   - README vi/en: GIF mới, thêm một dòng về chia sẻ không lộ mặt và link thử thách. "Tình trạng dự án" giữ trung thực; không thêm con số độ chính xác nào chưa có trong round log hay QC.

8. **Luật.**
   - Không hình người thật trong commit, artifact, clip, ảnh, thẻ kết quả mẫu.
   - Không kết nối ra ngoài nguồn của trang. Không analytics, không cookie theo dõi, không lưu khung hình.
   - Thư viện mới: chỉ MIT, BSD, Apache-2.0, Unlicense, CC0; đăng ký trong `NOTICE` và `docs/ASSET_LICENSES.md`.
   - Lời HLV và chữ trên thẻ: không chê ngoại hình, cân nặng; không lời khuyên y tế.
   - Việc nào không làm được thì ghi `BLOCKED` kèm lý do và cách gỡ. Không bịa số.

9. **Kết round.**
   - CI, `device-smoke` và `device-replay` xanh trên commit cuối.
   - Dọn tiến trình nền và `.cache/`.
   - Viết `docs/rounds/R14-web.md` theo TEMPLATE, có:
     - bảng MS-15 … MS-18 kèm bằng chứng;
     - ảnh trước/sau của màn tập push-up và hình "Đặt máy";
     - id clip và nhãn của bộ mẫu chính mới;
     - ảnh thẻ kết quả mẫu và đường dẫn clip phát lại mẫu (chỉ avatar);
     - bảng yêu cầu mạng của test riêng tư, có bước dựng thẻ;
     - thời gian từ chạm tới rep đầu tiên;
     - bảng tỉ lệ khớp của cổng nghe máy, danh sách câu đổi và câu còn nghi.
   - Push nhánh, cập nhật PR nháp. **Không merge.**
   - In toàn bộ round log ở tin nhắn cuối.
