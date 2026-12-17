# Holdout v3 — bộ kiểm tra niêm phong (PM, QC-R13, 18/12/2026)

**Builder không được tải, xem hay trích nhánh này.** Engine chưa từng chạy trên clip nào ở đây. Bộ này chỉ đo một lần.

## Có gì

| Nhóm | Số clip | Nguồn | Ghi chú |
|---|---|---|---|
| Squat đúng góc | 21 | 15 Mendeley (góc nghiêng) + 6 MM-Fit w00, w12 (chính diện) | có 1 clip 0 rep (bắt đầu ở đáy rồi đứng yên) |
| Push-up đúng góc | 15 | Mendeley (góc nghiêng) | 1 lỗi `hipPike` mức rõ, 3 `hipPike` nhẹ, 1 `hipSag` nhẹ |
| Plank đúng góc | 2 | DVIDS 871026, 832907 | giữ 5,0 s và 4,4 s |
| **Lõi đúng góc** | **38** | | vào ngưỡng M1-6 |
| Lõi lệch góc | 7 | 6 push-up MM-Fit (chéo 45°), 1 plank DVIDS 773312 (chéo, giữ 60 s) | báo cáo riêng |
| Ngoài nhóm lõi | 12 | 6 lunge, 6 sit-up MM-Fit | báo cáo riêng |
| Clip âm | 12 | khoảng nghỉ giữa các hiệp MM-Fit w00, w12 | 5 clip có động tác giống squat (`squatLike`) |
| Bị loại | 3 | 2 file trùng byte trong dataset, 1 cảnh có đồ hoạ đè lên người | lý do thấy được trong chính file, ghi ở manifest |

Tổng rep nhãn của nhóm lõi đúng góc: squat 238, push-up 122.

## Luật chia v3 / v4

Viết trước khi tải bất kỳ video nào: `PREREG.md`. Người Mendeley số lẻ và MM-Fit w00, w12 vào v3. Người số chẵn và w13 để dành cho v4.

## Cách gắn nhãn

- **Mendeley:** hai người gắn nhãn độc lập, không thấy kết quả của nhau, không dùng engine. Mỗi clip có một ảnh slit-scan (đếm chu kỳ) và một bảng 24 khung (mép clip, đường thân), đầu đã làm mờ, dựng trên máy CI rồi xoá. Giao thức: `LABEL_PROTOCOL.md`.
  - Số rep: 25/32 clip hai người ra cùng số. 7 clip lệch 1 rep ở mép clip hoặc chỗ camera rung; các clip này có `repsAlt`.
  - Lỗi form push-up: lệch một mức thì lấy mức thấp hơn. Một clip lệch hai mức (rõ / không lỗi): PM xem bảng khung và lấy trung vị ba phiếu.
- **MM-Fit:** số rep lấy từ nhãn của chính tác giả (`w00_labels.csv`, `w12_labels.csv`). PM xem khung ở đầu, giữa, cuối từng hiệp và mỗi 2 giây trong các khoảng nghỉ.
- **Plank:** PM xem khung, tìm chỗ cắt cảnh bằng sai khác khung hình. Thời gian giữ bằng cả clip.

## Giới hạn đã biết (ghi trước khi đo)

1. **M1-7 recall không kết luận được trên v3:** chỉ có 1 nhãn lỗi push-up mức rõ. Precision vẫn tính bình thường.
2. **Plank mỏng:** 2 clip đúng góc, đều ngắn. Clip giữ 60 s thì lệch góc.
3. **MM-Fit không công bố mã người:** không chứng minh được người ở w00, w12 khác người ở các buổi dev (w05, w16, w19, w20). Mendeley và DVIDS thì khác người chắc chắn.
4. Nhãn Mendeley do mô hình ngôn ngữ nhìn ảnh gắn, không phải người. Hai lượt độc lập trùng nhau 25/32 clip về số rep.

## Bố cục cho máy đo

- `tools/fixtures/manifest.holdout-v3.yaml`: nối vào cuối `tools/fixtures/manifest.yaml`. Bỏ qua mục có `excluded:`.
- `holdout/v3/labels/<exercise>/<id>.labels.json`: chép sang `fixtures/<exercise>/`.
- Trường thêm: `inView` (cấp ngoài cùng), `repsAlt` (trong phần tử `evaluate`), `squatLike` (clip âm), `labellers` (số của từng người gắn nhãn, chỉ để truy vết).
