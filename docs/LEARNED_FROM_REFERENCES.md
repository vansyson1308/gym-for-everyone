# Học từ các repo tham khảo

Nguyên tắc: cái hay thì **chuyển hoá** cho mô hình của mình (thiết kế lại cho kiến trúc TS core + Coach Brain + offline),
cái dở thì bỏ. Repo không có license: chỉ học ý tưởng, không dán code (xem `CLAUDE.md` luật 3).

| Repo | License | Học gì (chuyển hoá thế nào) | Bỏ gì |
|---|---|---|---|
| JerveGuiral/Exercise_pose_corrector (Expo) | Không có | Logic thuần TS test được trên Node (→ TS core của mình). Rep thiếu biên độ được đánh dấu "partial" và không tính. Điểm 0–100 mỗi rep + biểu đồ trong tổng kết. Rung khác nhau cho rep chuẩn/lỗi. Đếm ngược 3-2-1, hiệp/nghỉ có nút bỏ qua. Lỗi hay gặp + mẹo sửa cụ thể. Hiệu chỉnh tư thế theo dáng chuẩn của chính người dùng. Chế độ giám sát tư thế ngồi bàn làm việc (→ bài `desk-posture-check`, rất hợp dân văn phòng). Bảng hướng dẫn đặt máy theo từng bài. Khớp lỗi đổi màu đỏ, thanh biên độ | MoveNet 17 điểm (mình dùng 33 điểm native); giọng đọc máy |
| Voxmatic/APK (Flutter) | Không có | Offline-first; frame không rời native. HLV chỉ được chọn câu đã duyệt, không được tự bịa số đếm hay bỏ qua lệnh dừng (→ luật an toàn của Coach Brain). Giọng là file đóng gói sẵn (→ voice pack). Ghim sha256 cho model/asset. Lịch sử mã hoá cục bộ, có xuất/xoá. Bảng trạng thái trung thực "không công bố độ chính xác khi chưa đánh giá" (→ round log). Ý tưởng "3D ghost trainer" (→ virtual body + bóng mẫu) | Chỉ 2 bài; Flutter |
| yo-WASSUP/Good-GYM | MIT | Bài tập định nghĩa bằng dữ liệu, thêm bài không cần sửa code (→ `content/exercises/*.json`). Âm thanh mốc (milestone). Mục tiêu/lịch sử/cài đặt rõ ràng | Bản desktop PyQt; app iOS là mã đóng |
| yakupzengin/fitness-trainer-pose-estimation | MIT | 18 bài với luật form, điểm form có xếp hạng chữ A–F (→ có thể hiển thị kèm điểm số). Port luật hữu ích có ghi công | Web Python |
| NgoQuocBao1010/Exercise-Correction | MIT | Phân loại lỗi cụ thể: plank hông cao/thấp, squat tỉ lệ độ rộng chân/gối, curl ngả lưng (→ định nghĩa `faultId` có căn cứ). Mô hình ML bắt lỗi: để dành sau v1 | "Gối vượt mũi chân" là lỗi chính của lunge — chỉ để mức `info` |
| wkliwk/gym-form-coach | Không có | Mỗi rep chỉ một câu nhắc + rung, không nói quá nhiều (→ ngân sách lời nói của Director) | TF.js MoveNet |
| Lanrey/on-device-ai-fitness-form-coach | Không có | Ý tưởng gửi keypoint cho LLM ở ranh giới rep để coaching | Không dùng LLM trong v1 (offline, an toàn, chi phí) |
| vuxminhan/Human-pose-feedback-system + bài báo Springer (3D pose + DTW) | Không có | So động tác người tập với mẫu chuyên gia bằng DTW (→ điểm "giống mẫu", M4) | Code nghiên cứu Python |
| Valve — dynamic dialog (GDC 2012, Elan Ruskin) | Bài nói | Khớp luật theo dữ kiện, câu cụ thể nhất thắng, ký ức, dễ cho người viết thoại (→ Coach Brain) | — |
| yuhonas/free-exercise-db | Unlicense | Trường dữ liệu cơ chính/phụ, cấp độ, cơ học; hướng dẫn tham khảo (viết lại tiếng Việt) | Ảnh chụp người thật (không dùng) |
| HichamELBSI/react-native-body-highlighter | MIT | Bản đồ cơ trước/sau | — |
| vansyson1308/srt-whiteboard-animation | MIT | Cách gọi VieNeu, chọn take hợp lý, danh sách giọng preset | — |
