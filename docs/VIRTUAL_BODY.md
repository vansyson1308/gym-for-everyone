# Virtual body — avatar mô phỏng động tác

## Mục tiêu

Trước mỗi bài, người tập xem một "người mẫu" do mình tự vẽ thực hiện động tác chuẩn: xoay được để xem nhiều góc,
thấy nhóm cơ đang làm việc, xem chậm, nghe đếm nhịp khớp với chuyển động. Trong lúc tập có thể bật "bóng mẫu" cạnh
khung xương của người tập.

## Ràng buộc

- Nhân vật **tự vẽ**, phong cách minh hoạ phẳng; không có khuôn mặt tả thực (đầu dạng khối đơn giản).
- **Không dùng file Mixamo** (không commit, không đóng gói). Mixamo chỉ được xem để tham khảo nhịp chuyển động.
- Chuyển động lấy từ **video công khai có license cho phép** (xem `CLAUDE.md` luật 3). Chỉ giữ toạ độ khớp; video không commit.

## Pipeline chuyển động (`tools/motion/`, Python)

1. Tìm video demo từng bài (người tập đúng kỹ thuật, quay rõ toàn thân, góc nghiêng hoặc chính diện theo bài) từ nguồn hợp lệ theo `CLAUDE.md` luật 3 (CC0, CC BY, Public domain đã xác minh, hoặc video tự quay có đồng ý; không dùng kho stock). Ghi manifest: URL, license, tác giả, sha256, đoạn thời gian dùng.
2. MediaPipe Pose Landmarker (bản heavy) → world landmarks 3D theo từng frame.
3. Làm mượt (One Euro filter), lấp khoảng thiếu ngắn.
4. Chuẩn hoá về bộ xương chuẩn (độ dài xương cố định theo tỉ lệ cơ thể trung bình), đặt gốc tại hông, căn sàn.
5. Cắt một rep sạch nhất (dựa trên đường cong góc khớp chính của bài), làm cho điểm đầu và cuối khớp nhau để lặp mượt. Bài giữ tư thế: lấy đoạn ổn định + chuyển vào/ra tư thế.
6. Kiểm tra chất lượng tự động: phương sai độ dài xương, trượt chân, góc khớp vượt giới hạn giải phẫu, đối xứng (với bài hai bên). Clip không đạt thì báo trong round log, không âm thầm dùng.
7. Xuất `content/motion/<exerciseId>.json`: 30 fps, toạ độ làm tròn, ≤ 40 KB, kèm `sourceId`, `license`, `phaseMarks` (thời điểm pha hạ/đẩy để đồng bộ đếm nhịp).

Cùng dữ liệu này làm **mẫu chuẩn cho điểm "giống mẫu"** (DTW giữa đường cong góc khớp người tập và clip).

## Renderer (Skia, 2.5D)

- Chiếu 3D → 2D (orthographic), người dùng kéo để xoay quanh trục dọc 360°; mặc định đặt góc nhìn theo `camera.view` của bài.
- Cơ thể vẽ bằng các khối bo tròn (thân, đùi, cẳng chân, cánh tay…) sắp xếp theo độ sâu, tô sáng tối theo hướng; 2 dáng người (nam, nữ) với tỉ lệ khác nhau; bảng màu trung tính, hợp chế độ sáng/tối.
- **Tô cơ:** theo mức điện cơ 1–4 của `content/muscles/exercises.json`; nhịp đậm nhạt theo `MuscleTracker` của `packages/core` (ADR-0031).
- Điều khiển: phát/dừng, 0,5× / 1×, lặp; đếm nhịp bằng giọng khớp `phaseMarks`.
- Hiệu năng: không dựng lại path mỗi frame nếu không cần; mục tiêu 60 fps.

## Bản đồ cơ

Tự vẽ (R20, ADR-0031): `packages/avatar` (`mapFigure('front' | 'back')`, mảng cơ trong `src/muscles.ts`), mặt trước/sau cho từng bài và cho
từng hiệp. Không chép hình của `react-native-body-highlighter`: nguồn gốc hình trong đó không kiểm chứng được. Tổng hợp tuần: M5-4.
Kèm một câu tiếng Việt vì sao bài này dùng nhóm cơ đó, và mức 1–4 lấy từ số điện cơ đã công bố (`content/muscles/`).

## v2 (ngoài phạm vi v1)

3D thật bằng engine 3D (vd. `react-native-filament`) với nhân vật GLB tự dựng.
