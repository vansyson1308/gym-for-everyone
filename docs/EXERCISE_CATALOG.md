# Thư viện bài tập v1 — 32 bài

Tiêu chí chọn: tập được trong phòng 2×2 m, không dụng cụ hoặc chỉ ghế/tường/chai nước; camera điện thoại theo dõi
được; đủ nhóm cơ cho giáo án toàn thân; có cấp dễ/khó để lũy tiến. "Có sẵn" = có cấu hình upstream cần chuyển sang
JSON và kiểm chứng lại; "Mới" = tự viết.

Mỗi `ExerciseDef` phải có `references` từ nguồn uy tín (ưu tiên ACE Exercise Library, NHS, ACSM, NSCA, bài báo có
bình duyệt). Lỗi form chỉ đưa vào khi có căn cứ; quan niệm đã lỗi thời thì không dùng làm lỗi `warn`/`danger`
(vd. "gối vượt mũi chân" khi lunge/squat chỉ là `info`, vì nhiều hướng dẫn hiện nay không coi là lỗi).

| # | id | Tên tiếng Việt | Nhóm | Kiểu | Góc máy | Dụng cụ | Nguồn | Lỗi chính cần bắt |
|---|---|---|---|---|---|---|---|---|
| 1 | high-knees | Nâng gối cao tại chỗ | Khởi động/cardio | rep | chính diện | — | Mới | gối chưa tới hông, ngả người ra sau |
| 2 | jumping-jack | Bật nhảy dang tay chân | Khởi động/cardio | rep | chính diện | — | Mới | tay chưa qua đầu, chân chưa dang đủ |
| 3 | knee-raise | Nâng gối đứng | Khởi động | rep | nghiêng | — | Có sẵn | gù lưng, gối thấp |
| 4 | hip-abduction | Dang chân đứng | Khởi động | rep | chính diện | ghế/tường để vịn | Có sẵn | nghiêng thân bù, biên độ thấp |
| 5 | overarm-reach | Vươn tay qua đầu | Khởi động | rep | chính diện | — | Có sẵn | nhún vai, ưỡn lưng |
| 6 | squat | Squat | Thân dưới | rep | nghiêng/chính diện | — | Có sẵn | chưa đủ sâu, gối chụm vào trong, thân đổ trước quá, nhấc gót |
| 7 | sumo-squat | Squat chân rộng | Thân dưới | rep | chính diện | — | Có sẵn | gối chụm, chưa đủ sâu |
| 8 | chair-squat | Ngồi–đứng với ghế | Thân dưới (người mới) | rep | nghiêng | ghế | Mới | dùng tay chống, đổ người, chưa đứng thẳng |
| 9 | lunge | Lunge lùi | Thân dưới | rep | nghiêng | — | Có sẵn | gối sau chưa đủ thấp, thân nghiêng, mất thăng bằng |
| 10 | side-lunge | Lunge ngang | Thân dưới | rep | chính diện | — | Có sẵn | gối chụm, chưa đủ sâu |
| 11 | glute-bridge | Cầu mông | Thân dưới/sau | rep | nghiêng (máy ở sàn) | — | Có sẵn | hông chưa lên đủ thẳng hàng vai–hông–gối, ưỡn lưng quá |
| 12 | calf-raise | Nhón gót | Thân dưới | rep | nghiêng | tường để vịn | Có sẵn | biên độ thấp, nảy nhanh |
| 13 | wall-sit | Ngồi dựa tường | Thân dưới | hold | nghiêng | tường | Có sẵn | đùi chưa song song, gối vượt góc |
| 14 | pushup | Chống đẩy | Thân trên | rep | nghiêng (máy ở sàn) | — | Có sẵn | võng hông, nhô hông, chưa xuống đủ, cúi đầu |
| 15 | knee-pushup | Chống đẩy gối | Thân trên (dễ) | rep | nghiêng | — | Mới | gập hông, chưa xuống đủ |
| 16 | incline-pushup | Chống đẩy tay trên bàn/tường | Thân trên (dễ nhất) | rep | nghiêng | bàn/tường | Mới | võng hông, biên độ thấp |
| 17 | tricep-dip | Chống ghế sau lưng | Thân trên | rep | nghiêng | ghế | Có sẵn | khuỷu chưa 90°, nhún vai, hông xa ghế |
| 18 | lateral-raise | Dang tay ngang | Vai | rep | chính diện | chai nước (tuỳ chọn) | Có sẵn | nâng quá vai, nhún vai, đung đưa |
| 19 | shoulder-press | Đẩy tay qua đầu | Vai | rep | chính diện | chai nước (tuỳ chọn) | Có sẵn | ưỡn lưng, chưa duỗi hết tay |
| 20 | plank | Plank | Core | hold | nghiêng (máy ở sàn) | — | Có sẵn | võng hông (danger nếu kéo dài), nhô hông, vai không trên khuỷu |
| 21 | side-plank | Plank nghiêng | Core | hold | chính diện | — | Có sẵn | hông chùng xuống |
| 22 | situp | Gập bụng | Core | rep | nghiêng | — | Có sẵn | giật cổ, biên độ thấp |
| 23 | leg-raise | Nâng chân nằm | Core | rep | nghiêng | — | Có sẵn | lưng dưới rời sàn, đung đưa |
| 24 | v-up | V-up | Core (khó) | rep | nghiêng | — | Có sẵn | gập không đồng bộ, rơi chân mạnh |
| 25 | bird-dog | Bird dog | Core/lưng | rep | nghiêng | — | Mới | xoay hông, võng lưng, tay chân chưa thẳng |
| 26 | dead-bug | Dead bug | Core | rep | nghiêng | — | Mới | lưng dưới rời sàn, tay chân không đối bên |
| 27 | mountain-climber | Leo núi | Core/cardio | rep | nghiêng | — | Mới | nhô hông, vai lệch khỏi cổ tay |
| 28 | wall-angel | Thiên thần dựa tường | Tư thế văn phòng | rep | chính diện | tường | Mới | khuỷu rời tường, ưỡn lưng |
| 29 | desk-posture-check | Kiểm tra tư thế ngồi | Tư thế văn phòng | hold (giám sát) | nghiêng/chính diện | ghế | Mới | gù vai, đầu đưa trước, lệch vai — so với dáng chuẩn đã hiệu chỉnh |
| 30 | cobra-pose | Rắn hổ mang (giãn) | Giãn cơ | hold | nghiêng | — | Có sẵn | nhún vai, ngửa cổ quá |
| 31 | childs-pose | Tư thế em bé (giãn) | Giãn cơ | hold | nghiêng | — | Có sẵn | — (chỉ giữ thời gian) |
| 32 | downward-dog | Chó úp mặt (giãn) | Giãn cơ | hold | nghiêng | — | Có sẵn | gù lưng, khuỷu khoá |

Các cấu hình upstream còn lại (yoga nâng cao, deadlift, pull-up, front raise…) giữ trong kho nhưng ẩn khỏi v1.

Lũy tiến gợi ý: incline-pushup → knee-pushup → pushup; chair-squat → squat → sumo-squat; knee-raise → high-knees;
plank → side-plank; leg-raise → v-up.
