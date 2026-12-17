# QC-R12 — demo đã lên mạng và chạy đúng; còn thiếu phần "trông như một sản phẩm"

- Người chấm: PM/QC · Ngày: 17/12/2026
- Đối tượng: PR #5 `ms-showcase` → `m1-core-engine` @ `2450a6a`.
- Cổng thiết bị (luật 13): CI 49928810454 và Device 49928810440 trên `2450a6a` đều xanh.

## QC tự kiểm

1. **GitHub Pages đã bật** (QC làm qua trình duyệt theo yêu cầu của anh Sơn: nguồn `gh-pages` / `(root)`). Lần triển khai đầu xanh. **Link sống:** https://vansyson1308.github.io/gym-for-everyone/
2. **QC mở link trên Chrome máy tính:** chế độ xem thử tự chạy, đếm tới 3/10 sau 9 giây, lời HLV "Ba. Đều lắm.", nhịp, biên độ, điểm và đường tín hiệu hiện đúng. Trang "Tập thử" tải được; QC không bật camera trên máy anh Sơn.
3. **Engine không đổi:** không có khác biệt nào ở `packages/core`, `content/exercises`, `fixtures` so với R11. Cổng G1–G6 giữ đúng số R11 (CI).
4. **Clip và ảnh:** QC xem toàn bộ clip 22 giây và các ảnh trong `docs/showcase/`. Chỉ có khung xương và giao diện, không có hình người thật.

## Đánh giá

**Đạt:** MS-1 đến MS-8 về chức năng. MS-9 chờ anh Sơn mở link.

Ba điểm làm tốt hơn yêu cầu:
- test riêng tư ghi đủ 14 yêu cầu mạng, 0 ra ngoài;
- ngưỡng ánh sáng có luật viết trước khi đo;
- từ chối thêm mục tiêu nhịp hạ "nên 1,5–2 giây" vì chưa có nguồn chính thức. PM đồng ý: ví dụ trong prompt R12 là số của video tham khảo, không phải số có căn cứ.

**Chưa đạt mức trưng bày.** Demo hiện là một bảng điều khiển đúng và rõ, chưa phải thứ khiến người xem muốn thử:

1. **Hình người là khung xương mảnh**, đầu là một vòng tròn lơ lửng, chiếm một ô nhỏ ở trên. Ba video tham khảo đều để chuyển động chiếm trọn màn hình và đè số liệu lên trên.
2. **Không có tiếng.** "HLV ảo nói tiếng Việt" là linh hồn của app, mà demo im lặng.
3. **Chế độ tập thử chỉ có một nút "Bật camera".** Chưa có hướng dẫn đặt máy, chưa có buổi tập nhiều hiệp, chưa tối ưu cho điện thoại (camera trước, soi gương, giữ màn hình sáng).
4. **Lỗi hiển thị:**
   - dòng giới thiệu ở đầu trang bị cắt chữ trên điện thoại ("…ngay trên má…");
   - tổng kết ghi "Rep hợp lệ 10/10" nhưng cả 10 rep đều mang biểu tượng cảnh báo và cùng điểm 85;
   - nhãn thô "Tín hiệu đếm (knee, °)";
   - biên độ hiện 112–127% không kèm giải thích;
   - thẻ "Đang chậm lại" xuống ba dòng, biểu tượng lệch.
5. **Máy không có GPU thật chạy chậm gấp ba** vì trang luôn chọn GPU trước. Trên máy đó demo rơi vào chế độ hẹn giờ dù CPU đủ nhanh.

**Phát hiện kỹ thuật từ phần D:**

1. **"Hai phiên bản landmark" là do byte của clip**, không do CPU hay số luồng: cắt lại bằng cùng bản ffmpeg ra landmark giống từng bit trên 5 loại CPU. Engine nhạy với việc mã hoá lại video: 2–3 clip sát ngưỡng đổi số.
2. **Cùng file video làm tối: web đếm đúng 46/48, app Android trên emulator chỉ 38/48.** Cùng model. Khác biệt nằm ở đường giải mã và đổi màu của Android. Nếu lỗi nằm ở bước đổi màu dùng chung với camera thật thì đây là lỗi sản phẩm, không chỉ là lỗi phòng thử.
3. **Rep mất khi tối và mờ chủ yếu do bộ nhận dạng đổi nhầm trái/phải** (79% khi mờ, 43% khi tối), không phải do biên độ.
4. Bộ nhận dạng web đếm đúng 45/48 trên clip sạch (app 47/48); ba clip sai đều là clip sát ngưỡng.

## Quyết định PM

1. **Nhận R12 về chức năng.** Chưa gộp PR #5: R13 làm tiếp trên chính nhánh `ms-showcase`, mỗi lần đẩy thì link demo tự cập nhật.
2. **R13 là round hoàn thiện bản trưng bày** (MS-10 … MS-14 mới trong `MILESTONES.md`):
   - màn tập toàn màn hình và avatar thân người tự vẽ;
   - buổi tập thử có hướng dẫn, chạy tốt trên điện thoại;
   - giọng HLV: gói giọng nhỏ VieNeu, không tạo được thì dùng giọng tạm của trình duyệt và ghi rõ;
   - cài được lên màn hình chính, chạy không cần mạng;
   - clip bản 2 có tiếng.
3. **Đo holdout** (trả lời câu hỏi 2 và 3 của builder):
   - đồng ý đo theo "thế hệ clip": một lần cắt, cộng một lần mã hoá lại độc lập, tính lần xấu nhất;
   - **không lưu video ở đâu cả.** Ghim công cụ cắt (ảnh container theo digest, bản ffmpeg và x264 cố định) để byte tái lập được, và kiểm digest sau mỗi lần cắt.
4. **Đường ảnh Android khi tối:** R13 chỉ đo (so khung giải mã của Android với của trình duyệt). Sửa ở round sau.
5. **Đổi nhầm trái/phải:** sửa trong engine ở R14, cùng lúc với holdout v3. Engine đóng băng trong R13.
6. **Holdout v3:** PM chưa dựng xong. Làm ngay sau R13.
7. **Gộp vào `main`:** README mới và clip chỉ hiện trên trang chính của repo khi `m1-core-engine` được gộp vào `main` (PR #3). Việc này thuộc quyền anh Sơn.

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M1, MT | Giữ như QC-R11 |
| MS-1 … MS-8 | PASS về chức năng |
| MS-9 | Link đã sống; chờ anh Sơn mở thử |
| MS-10 … MS-14 | Mới, làm ở R13 |
| G7 | ĐẠT trong CI (0 rep ảo ở ba hồ sơ video suy giảm) |
