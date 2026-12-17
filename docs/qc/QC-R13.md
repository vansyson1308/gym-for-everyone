# QC-R13 — nhận bản trưng bày, gộp vào `main`, niêm phong holdout v3

- Người chấm: PM/QC · Ngày: 18/12/2026
- Đối tượng: PR #5 `ms-showcase` @ `7b90735` (R12 + R13).
- Cổng thiết bị (luật 13): CI 49995467007, Device 49995466972, Cut tools 49995467175, voice-packs 49995467179, Pages 49995460275 trên `7b90735` đều xanh (45/45 lượt kiểm).

## QC tự kiểm

1. **Engine không đổi:** `git diff 7792968..7b90735 -- packages/core content/exercises fixtures` rỗng.
2. **Clip và ảnh:** QC xem toàn bộ clip bản 2 (28,6 giây, có tiếng) và các ảnh mới. Chỉ có avatar và giao diện.
3. **Giọng:** QC cho một bộ nhận dạng tiếng nói (Whisper small) chép lại cả 50 clip, hai lượt (lượt hai có đệm lặng và câu mồi). Đây là kiểm bằng máy, không thay được tai người. Kết quả ở mục "Giọng".
4. **License VieNeu:** trang model và kho mã ghi Apache-2.0; `NOTICE` chép đúng. Clip giữ watermark âm thanh mặc định.
5. **Mã đổi màu Android:** `YuvToArgb.kt` dùng `(Y − 16)` và hệ số 1,164 ở mọi khung, đúng như round log mô tả.
6. **README:** mục "Tình trạng dự án" trung thực, không có con số nào ngoài round log và QC.

## Đánh giá

**Đạt:** MS-10 đến MS-14 về chức năng. MS-12 chờ anh Sơn nghe. MS-9 chờ anh Sơn mở link trên điện thoại.

Làm tốt hơn yêu cầu:
- tìm ra đúng nguyên nhân lệch app/web khi tối: app luôn coi video là dải màu giới hạn, cắt đen mọi điểm có Y < 16. Bằng chứng từng khung, không ảnh;
- đo ba cách dò đổi nhầm trái/phải rồi **bác chính cách dò** vì báo nhầm gấp 2–40 lần số bắt đúng;
- bắt và sửa lỗi trang tự tải lại trên WebKit, có test lặp 44 lượt;
- từ chối AAC vì trình duyệt của CI không chắc giải mã được, có ADR.

**Chưa đạt mức "người lạ muốn chia sẻ":**

1. **Avatar quá nhỏ ở bài nằm.** Trong clip trưng bày, hình push-up chỉ chiếm khoảng một phần mười màn hình, phần còn lại là nền đen. Ở góc quay chéo, avatar còn khó nhận ra là đang chống đẩy.
2. **Bộ mẫu chính chiếu một lời sửa chưa biết đúng sai.** Bộ `pushup-slowing` (MM-Fit) quay chéo 45°, lệch góc của bài, và nguồn không có nhãn form. Clip lại kết bằng "0/10 đạt form". README đã tự ghi điều này; bản trưng bày thì không được dựa vào nó.
3. **Hình "Đặt máy" của push-up:** avatar lơ lửng chéo phía trên vạch sàn.
4. **Chưa có lý do để chia sẻ.** Tập xong chỉ có bảng tổng kết. Không có gì để gửi cho bạn bè.
5. **Chưa ai dùng camera thật trên điện thoại thật.** Mọi kiểm thử là dữ liệu khớp phát lại và camera giả.
6. **Còn một test WebKit chập chờn.** Trên `main` @ `e8da296` (commit chỉ có tài liệu), CI 50125202769 đỏ ở `cross.spec.ts` "guided session: stop and skip at every step" trên WebKit máy tính: test chờ nút `skip` tới hết 180 giây; 71 test còn lại đạt. Test đọc bước hiện tại rồi mới bấm, nên bước có thể đổi giữa hai thao tác. Chưa rõ lỗi ở test hay ở trang. R14-web tìm nguyên nhân gốc và sửa; không được bật `retries` để che.

## Giọng (kiểm bằng máy)

Hai lượt chép lời đều lệch câu gốc ở các clip dưới đây. Anh Sơn nghe các clip này trước tại https://vansyson1308.github.io/gym-for-everyone/voice.html

| Clip | Câu gốc | Máy nghe ra (lượt 2) |
|---|---|---|
| `line.session.hold.done.01` | Xong! Hạ xuống nghỉ. | không ra câu |
| `flow.restOver` | Hết giờ nghỉ. Vào tư thế nào. | Hết sơ nghỉ… |
| `line.session.hold.half.01` | Được nửa thời gian rồi. | Đức nửa thời gian rồi. |
| `line.session.hold.half.02` | Nửa chặng rồi, thở đều. | Đưa chẳng rôi… |
| `sfx.session.count.half.01` | Được nửa rồi. | Đức mở rồi. |
| `sfx.session.count.half.02` | Qua nửa hiệp rồi. | Quân lửa hiếp rồi. |
| `sfx.session.count.half.03` | Nửa chặng rồi, giữ nhịp. | Mười chặn rồi… |
| `sfx.session.count.plain.03` | Giữ nhịp này. | Dừng lại. |
| `sfx.session.last.one.02` | Cái cuối nào. | Tài quý nào? |
| `sfx.session.slowing.02` | Đang chậm lại, giữ form. | …giữ phòng. |
| `num.7`, `num.15`, `num.17`, `num.18` | Bảy; Mười lăm; Mười bảy; Mười tám | Mai; Mười lắm; Mời bài; Mười tạm |

Clip ngắn dưới nửa giây thì máy hay nghe sai, nên bảng này là danh sách nghi, không phải kết luận. Cách chọn lần đọc hiện chỉ dựa vào độ dài; R14-web thêm cổng nghe máy (MS-18).

## Quyết định PM

1. **Nhận R13. Đã gộp `ms-showcase` vào `m1-core-engine` và `main`** (đẩy tiến thẳng, không tạo commit gộp), theo uỷ quyền của anh Sơn ngày 18/12/2026. PR #5 và PR #3 đóng ở trạng thái đã gộp. `CLAUDE.md` mục Git sửa theo: builder không gộp, QC gộp sau khi nhận round và CI xanh.
2. **Dải màu (câu hỏi 2 của builder): sửa ở R14, có ADR.** Xét cả phương án để nền tảng đổi màu thay cho công thức tự viết.
3. **Đổi nhầm trái/phải (câu hỏi 1): duyệt đề xuất A, có sửa.** Trung bình hai bên có thể làm xấu tín hiệu ở góc nghiêng, vì bên khuất vẫn có visibility khá nhưng toạ độ kém. R14 thử ba cách gộp đối xứng và chọn theo luật viết trước.
4. **Lần chạy thiết bị cuối (câu hỏi 3):** có đo dải màu của camera (dải khai báo và tỉ lệ điểm Y < 16). Ghi vào `docs/TESTING.md` ở R14.
5. **R14 chạy hai luồng song song**, hai nhánh, đụng các thư mục khác nhau:
   - `m1-holdout` (`docs/prompts/R14.md`): dải màu, tín hiệu đối xứng, máy đo holdout;
   - `ms-viral` (`docs/prompts/R14-web.md`): MS-15 … MS-18.
6. **Holdout v3 đã niêm phong** ở nhánh `data/holdout-v3` (mục dưới). PM bấm đo một lần sau khi nhận luồng `m1-holdout`.
7. **MS-9:** anh Sơn mở link demo trên điện thoại, bật camera, tập thử một hiệp squat. Đây là dùng trình duyệt, không phải cài APK. Phản hồi ghi vào `docs/qc/MS-9-phan-hoi.md`.

## Tiêu chí viết trước cho R14

Bảng cổng nằm ở `docs/prompts/R14.md` mục 6. Hai điểm chốt:

- Cổng là ngưỡng đã có từ QC-R08/QC-R09 (G1 lõi ≥ 44/48, 0 rep ảo…). Kỳ vọng giữ ≥ 47/48; thấp hơn thì giải thích từng clip.
- Mục tiêu của phần đổi trái/phải (rep mất loại này: `blur` ≤ 7, `dark` ≤ 11, tức giảm ít nhất 70% so với R12) không phải cổng. Không đạt thì phân tích, không chồng luật.

## Holdout v3

Niêm phong ở nhánh `data/holdout-v3` @ `89494fc`. **Builder không được tải, xem hay trích.** Engine chưa chạy trên clip nào của bộ này.

| Nhóm | Số clip | Nguồn |
|---|---|---|
| Squat đúng góc | 21 | 15 Mendeley (nghiêng) + 6 MM-Fit w00, w12 (chính diện) |
| Push-up đúng góc | 15 | Mendeley (nghiêng) |
| Plank đúng góc | 2 | DVIDS 871026, 832907 |
| **Lõi đúng góc (vào ngưỡng M1-6)** | **38** | 8 người Mendeley mới, 2 buổi MM-Fit mới, 2 người DVIDS mới |
| Lõi lệch góc (báo cáo riêng) | 7 | 6 push-up MM-Fit, 1 plank DVIDS 773312 giữ 60 s |
| Ngoài nhóm lõi (báo cáo riêng) | 12 | 6 lunge, 6 sit-up MM-Fit |
| Clip âm | 12 | khoảng nghỉ giữa các hiệp MM-Fit; 5 clip có động tác giống squat |

Cách dựng:

1. **Luật chia v3/v4 viết trước khi tải video:** người Mendeley số lẻ và MM-Fit w00, w12 vào v3; người số chẵn và w13 để dành cho v4.
2. **Nhãn Mendeley gắn mù hai lượt độc lập** trên ảnh slit-scan và bảng khung (đầu làm mờ, dựng trên máy CI rồi xoá; artifact đã xoá). Hai lượt ra cùng số rep ở 25/32 clip. 7 clip lệch 1 rep ở mép clip hoặc chỗ camera rung: nhãn ghi cả hai số (`repsAlt`), báo cáo phải tách riêng.
3. **MM-Fit:** số rep lấy từ nhãn của chính tác giả. **Plank:** PM xem khung.
4. **Loại 3 mục** vì lý do thấy được trong chính file: 2 cặp file trùng byte trong dataset Mendeley (s019 push-up, s023 squat), 1 cảnh plank có đồ hoạ đè lên người.

Giới hạn ghi trước khi đo:

- **M1-7 recall không kết luận được trên v3.** Hai lượt gắn nhãn chỉ thống nhất 1 lỗi push-up mức "rõ". Precision vẫn chấm. Quyết định về recall: báo cáo, không dùng để đóng hay chặn M1.
- **Plank mỏng:** 2 clip đúng góc, đều dưới 6 giây.
- **MM-Fit không công bố mã người,** nên không chứng minh được người ở w00, w12 khác người ở các buổi dev. Mendeley và DVIDS thì khác người chắc chắn.
- Nhãn Mendeley do mô hình nhìn ảnh gắn, không phải người gắn.
- Máy của PM không tải được file Mendeley (trang chặn bot); việc tải và dựng ảnh chạy trên GitHub Actions bằng workflow "Holdout sheets (PM)" trên nhánh niêm phong.

## Giao kèo của máy đo holdout

Builder dựng máy đo theo giao kèo này mà không cần xem nhánh niêm phong.

1. **Bố cục trên nhánh holdout** (chỉ hai đường dẫn được lấy):
   - `tools/fixtures/manifest.holdout-v3.yaml`: các mục cùng dạng với phần tử của `videos:` trong `manifest.yaml` (thụt 2 dấu cách, bắt đầu bằng `- id:`), có `split: holdout`. Nối vào cuối `manifest.yaml` là dùng được. Mục có `excluded:` thì bỏ qua.
   - `holdout/v3/labels/<exercise>/<id>.labels.json`: cùng dạng nhãn dev. Chép sang `fixtures/<exercise>/`.
2. **Trường thêm trong nhãn:**
   - `repsAlt` (trong phần tử `evaluate`): danh sách số rep được chấp nhận khi nhãn mơ hồ ở mép clip. Clip đếm đúng khi số của engine nằm trong danh sách. Báo cáo phải ghi riêng số clip mơ hồ và kết quả khi chỉ chấp nhận `reps`.
   - `inView` (cấp ngoài cùng): `true` nếu clip quay đúng `camera.view` hoặc `altViews` của bài. Chỉ clip `inView` vào ngưỡng M1-6; clip còn lại báo cáo riêng.
   - `squatLike` (clip âm): có động tác giống squat (ngồi xuống ghế, cúi nhặt đồ). Vẫn tính vào tiêu chí 0 rep ảo; trường này chỉ để đọc kết quả.
3. **Cách đo:** như `docs/prompts/R14.md` mục 5 và M1-6, M1-7, M1-9 trong `MILESTONES.md`.
4. **Ai bấm:** chỉ PM. Đầu vào `confirm` phải là `PM-QC-R14`.

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M1, MT | Giữ như QC-R12 |
| MS-1 … MS-8, MS-10, MS-11, MS-13, MS-14 | PASS về chức năng |
| MS-9 | Chờ anh Sơn mở link trên điện thoại |
| MS-12 🎧 | Chờ anh Sơn nghe; có danh sách nghi ở trên |
| MS-15 … MS-18 | Mới, làm ở R14-web |
