# Holdout v4 — bộ kiểm tra niêm phong (PM, 21/12/2026)

**Builder không được tải, xem hay trích nhánh này.** Engine chưa từng chạy trên clip nào ở đây. Bộ này chỉ đo một lần.

## Có gì

| Nhóm | Số clip | Nguồn | Ghi chú |
|---|---|---|---|
| Squat đúng góc | 18 | 15 Mendeley (góc nghiêng) + 3 MM-Fit w13 (chính diện) | |
| Push-up đúng góc | 15 | Mendeley (góc nghiêng) | 1 `hipPike` mức rõ, 3 `hipPike` nhẹ, `faultsComplete: true` |
| Plank đúng góc | 4 | DVIDS 789259 (2 đoạn), 757662 (2 đoạn) | giữ 5,6 s; 4,4 s; 22,6 s; 12,8 s |
| **Lõi đúng góc** | **37** | | vào ngưỡng M1-6 |
| Lõi lệch góc | 3 | push-up MM-Fit w13 (chéo 45°) | báo cáo riêng |
| Ngoài nhóm lõi | 6 | 3 lunge, 3 sit-up MM-Fit w13 | báo cáo riêng |
| Clip âm | 14 | khoảng nghỉ giữa các hiệp MM-Fit w13 | 8 clip có động tác cúi/ngồi giống squat (`squatLike`) |
| Bị loại | 4 | trùng byte | ghi ở manifest (`excluded:`) |

Tổng rep nhãn của nhóm lõi đúng góc: squat 236, push-up 183. Lệch góc: push-up 30. Ngoài nhóm lõi: lunge 30, sit-up 31.

## Luật chọn

Viết trước khi tải: `PREREG.md` (luật chia v3/v4 ngày 18/12 + addendum v4 ngày 21/12).

- **Mendeley:** người số chẵn 006, 008, 012, 014, 018, 020, 022, 024, 026, góc nghiêng, squat + push-up, good + bad, danh sách lấy từ API thư mục công khai (36 ô, 34 file có thật: người 026 không có push-up góc nghiêng).
- **MM-Fit w13:** mọi hiệp squat, push-up, lunge, sit-up trong `w13_labels.csv` của tác giả (đọc bằng HTTP range từ `mm-fit.zip`); clip = hiệp −3,0 s / +1,5 s; clip âm = mọi khoảng nghỉ giáp một hiệp thuộc 4 bài này, từ +3,0 s sau hiệp trước đến −3,5 s trước hiệp sau.
- **Plank DVIDS:** theo thứ tự kết quả tìm kiếm "plank" trên dvidshub.net (đọc 21/12, chỉ đọc chữ trên trang): 859787, 745041, 789259, 757662, dự phòng 1025375. Thông tin xem file nguồn: `scan-manifest.yaml`.
  - 859787: không có đoạn nào thấy cả người (cận cảnh, góc trực diện chỉ thấy nửa trên, có người thứ hai) → không lấy.
  - 745041: cảnh plank góc nghiêng duy nhất dài khoảng 2 s và người mới vào tư thế; thế giữ dưới 1 s → không lấy.
  - 1025375: huấn luyện viên quỳ cạnh người tập trong mọi cảnh plank (người thứ hai trong khung) → không lấy.
  - 789259, 757662: mỗi video lấy 2 đoạn giữ dài nhất thoả luật.

## Bị loại (trước khi niêm phong, lý do thấy được trong file)

| id | lý do |
|---|---|
| squat-mendeley-s006-good-side | trùng byte với squat-mendeley-s005-good-side của v3 (cùng sha256 trong dataset) |
| squat-mendeley-s006-bad-side | trùng byte với squat-mendeley-s005-bad-side của v3 |
| squat-mendeley-s026-bad-side | trùng byte với squat-mendeley-s015-good-side của v3 |
| pushup-mendeley-s020-bad-side | trùng byte với pushup-mendeley-s014-bad-side (giữ một bản) |

## Cách gắn nhãn

- Ảnh dựng trên máy CI (đầu làm mờ bằng landmark và bộ dò mặt), **mã hoá** bằng khoá công khai `sheets-key.pub.pem` (AES-256 + RSA-OAEP), chỉ in bản mã vào log, giải mã trong sandbox của PM rồi xoá. Không ảnh nào được commit hay đăng.
- **Mendeley:** PM xem slit-scan (đếm chu kỳ), bảng khung 1 s và dải khung 4 hình/giây. Luật đếm như dev và v3. 13 clip có `repsAlt`. Lỗi form push-up theo tiêu chí chữ trong `LABEL_PROTOCOL.md` (do dự → mức thấp hơn).
- **MM-Fit:** số rep từ nhãn của tác giả. PM xem bảng khung của hiệp đầu mỗi bài (góc quay, một người, cả người trong khung) và mọi khoảng nghỉ mỗi 1 s.
- **Plank:** PM xem khung mỗi 1 s và sai khác khung (chỗ cắt cảnh); thời gian giữ = cả clip.

## Giới hạn đã biết (ghi trước khi đo)

1. **Chỉ một người gắn nhãn Mendeley** (PM, mô hình ngôn ngữ nhìn ảnh). Hai lượt gắn nhãn độc lập, mù nhau như v3 không chạy được trong phiên này, nên không có số đồng thuận giữa hai người. Nhiều clip push-up nhanh (khoảng 1 s/rep) hoặc nông, camera cầm tay: độ tin cậy ghi trong `labellers.PM.confidence` (low ở 8 clip).
2. **37 clip lõi đúng góc** (ít hơn 38 của v3). Squat MM-Fit chỉ 3 clip vì w13 chỉ có 3 hiệp squat.
3. **M1-7 recall vẫn mỏng:** 1 nhãn `hipPike` mức rõ, 3 mức nhẹ, không có `hipSag`.
4. **MM-Fit không công bố mã người:** không chứng minh được người ở w13 khác người ở các buổi dev hoặc v3 (w00, w12). Mendeley khác người theo mã người của dataset; dataset có file trùng byte giữa các mã người (đã loại 4 file), nên mã người Mendeley không chắc tuyệt đối.
5. **Plank 789259 có thể đã tăng tốc** (chú thích "time speed increased" trong video); `holdMs` là thời gian của clip. Hai đoạn 789259 có chữ tiêu đề lớn ở giữa trên khung, phía trên người.
6. Clip âm 3 kết thúc khi người đã chống tay xuống sàn ở tư thế bắt đầu push-up (chưa có rep); clip âm 11-13 có người nằm/ngồi ở tư thế sit-up nhưng không có rep.

## Bố cục cho máy đo

- `tools/fixtures/manifest.holdout-v4.yaml`: nối vào cuối `tools/fixtures/manifest.yaml`. Bỏ qua mục có `excluded:`.
- `holdout/v4/labels/<exercise>/<id>.labels.json`: chép sang `fixtures/<exercise>/`.
- Trường thêm (như v3): `inView`, `repsAlt` (trong phần tử `evaluate`), `squatLike` (clip âm), `labellers` (chỉ để truy vết).
- `scan-manifest.yaml`, `tools/`, các file `*-request.txt` và workflow `holdout-sheets-v4.yml` chỉ dùng để dựng ảnh gắn nhãn; máy đo không đọc.
