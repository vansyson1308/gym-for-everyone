# Kịch bản tự quay video fixture

Mục đích: có dữ liệu đánh giá giống hệt tình huống dùng thật (điện thoại đặt cố định ở nhà), license sạch. Video **không
rời máy người quay** và không commit. Chỉ trích toạ độ khớp (đã bỏ điểm mặt chi tiết) để đưa vào repo theo MIT. Người
trong video đồng ý cho việc này; người dưới 18 tuổi không tham gia.

## Chuẩn bị (làm một lần)

- **Điện thoại:** dựng cố định trên giá hoặc tựa vào chồng sách. Không cầm tay, không di chuyển máy trong lúc quay.
- **Thông số quay:** dọc, 1080p, 30 fps. Không dùng góc siêu rộng, không bật làm đẹp.
- **Khung hình:** thấy trọn người từ đầu tới chân. Chừa thêm khoảng trống trên đầu và dưới chân, khi nằm hay chống đẩy cũng vậy.
- **Ánh sáng, trang phục, phông nền:**
  - phòng đủ sáng, không ngược sáng cửa sổ;
  - quần áo vừa người, màu khác với tường và sàn;
  - trong khung chỉ có một người.
- **Thao tác mỗi clip:** đứng yên 2 giây trước khi bắt đầu và sau khi kết thúc.
- **An toàn:**
  - với clip làm sai kỹ thuật cố ý (F1–F4), chỉ làm nhẹ, không gồng;
  - đau thì dừng ngay.

Đặt máy theo cột "Góc máy":

- **Nghiêng:** máy ở bên cạnh người, cách 2–3 m, cao ngang hông.
- **Nghiêng sàn:** máy đặt sát sàn, nhìn ngang người.
- **Chính diện:** máy đặt trước mặt, cách 2–3 m.

## Danh sách clip (35 clip, khoảng 50 phút)

Đặt tên file đúng theo mã, ví dụ `squat-A.mp4`. Mỗi clip ghi một dòng vào `ghi-chep.txt`:
`mã | số rep đã làm (hoặc số giây đã giữ) | ghi chú`.

### Bài chuẩn: mỗi bài 2 clip, làm đúng kỹ thuật

| Mã | Bài | Góc máy | Clip A | Clip B |
|---|---|---|---|---|
| squat | Squat | A: nghiêng · B: chính diện | 8 rep nhịp vừa | 8 rep, có rep nhanh, có rep chậm |
| pushup | Chống đẩy | Nghiêng sàn | 6–8 rep | 6–8 rep nhanh hơn |
| knee-pushup | Chống đẩy gối | Nghiêng sàn | 8 rep | 8 rep, máy đặt phía bên kia |
| lunge | Lunge lùi, đổi chân | Nghiêng | 8 rep | 8 rep |
| glute-bridge | Cầu mông | Nghiêng sàn | 10 rep | 10 rep, có giữ 2 s ở đỉnh |
| plank | Plank | Nghiêng sàn | giữ 20 s | giữ 30 s |
| side-plank | Plank nghiêng | Chính diện | giữ 15 s | giữ 15 s, bên còn lại |
| jumping-jack | Bật nhảy dang tay chân | Chính diện | 15 rep | 15 rep nhanh |
| high-knees | Nâng gối cao | Chính diện | 20 bước | 20 bước nhanh |
| situp | Gập bụng | Nghiêng sàn | 8 rep | 8 rep |
| wall-sit | Ngồi dựa tường | Nghiêng | giữ 20 s | giữ 30 s |
| chair-squat | Ngồi–đứng với ghế | Nghiêng | 8 rep | 8 rep |

### Clip âm tính: không phải bài tập, app phải đếm 0

| Mã | Nội dung (20 s) |
|---|---|
| neg-stand | Đứng yên, xem điện thoại |
| neg-walk | Đi lại trong khung hình, quay người |
| neg-sit | Ngồi ghế, đứng lên chỉnh máy, ngồi lại |
| neg-pickup | Cúi nhặt đồ dưới sàn vài lần |

### Clip lỗi kỹ thuật cố ý: làm nhẹ, an toàn

| Mã | Bài, góc máy | Nội dung |
|---|---|---|
| F1-squat | Squat, chính diện | 3 rep đúng → 3 rep chụm gối vào trong → 2 rep xuống nông |
| F2-pushup | Chống đẩy, nghiêng sàn | 3 rep đúng → 3 rep võng hông |
| F3-plank | Plank, nghiêng sàn | 10 s đúng → 10 s võng hông → 5 s nhô hông |
| F4-lunge | Lunge, nghiêng | 3 rep đúng → 3 rep thân đổ về trước |

Ghi rõ trong `ghi-chep.txt` đoạn nào làm sai, ví dụ `F1-squat | 8 | rep 4–6 chụm gối, rep 7–8 nông`.

### Plank: chống gối, hông chạm sàn, tay thẳng (thêm ở R24)

Để đo app có phân biệt được plank bằng gối với hông sụp xuống sàn hay không (ADR-0033). Cần ít nhất 5 người khác nhau cho P1 và P2, 3 người
cho P3. Máy nghiêng sàn, thấy trọn người kể cả bàn chân. P2 làm nhẹ: hạ hông từ từ rồi nằm nghỉ trên sàn, không ưỡn lưng; đau lưng thì bỏ P2.

| Mã | Nội dung |
|---|---|
| P1-plank-goi | 10 s plank khuỷu tay → hạ gối xuống sàn, thân vẫn thẳng, giữ yên 20 s |
| P2-plank-hong | 10 s plank khuỷu tay → hạ hông chạm sàn, khuỷu tay vẫn chống, mũi chân vẫn chống, nằm yên 10 s |
| P3-plank-tay | plank tay thẳng, giữ 20 s |

## Sau khi quay

1. Chép toàn bộ video và `ghi-chep.txt` vào `Documents\App gymer\fixtures-raw\` trên máy tính.
2. Báo PM. PM chạy trích landmark ngay trên máy anh, nên video không rời máy:
   - trích landmark;
   - gắn nhãn thời điểm từng rep dựa trên `ghi-chep.txt`;
   - commit vào repo phần toạ độ khớp + nhãn, đăng ký nguồn "tự quay, có đồng ý" trong `docs/ASSET_LICENSES.md`.
3. Xoá video gốc khi không cần nữa để giải phóng ổ đĩa.
