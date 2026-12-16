# ADR-0013: Cảnh báo "đang chậm lại" trong một hiệp

- Trạng thái: **Chấp nhận** (R12, MS-1).
- Liên quan: ADR-0012 (`packages/session`), luật vàng 6 (không lời khuyên y khoa).
- Code: `packages/session/src/slowdown.ts`; test `packages/session/src/__tests__/{parts,session}.test.ts`.

## Bối cảnh

Màn hình tập cần báo khi rep hiện tại **chậm hơn các rep đầu cùng hiệp**. Đây là mô tả số đo, không phải chẩn đoán:
app không nói "bạn mệt", không khuyên dừng vì lý do sức khoẻ.

## Nguồn

- Sánchez-Medina L., González-Badillo J. J. (2011). *Velocity loss as an indicator of neuromuscular fatigue during
  resistance training.* Medicine & Science in Sports & Exercise 43(9): 1725–1734. doi:10.1249/MSS.0b013e318213f880,
  PMID 21311352. Nghiên cứu dùng mức **giảm vận tốc pha đẩy lên** trong hiệp, tính từ rep nhanh nhất, làm chỉ số khách
  quan của mỏi thần kinh–cơ ở squat và đẩy ngực.
- Pareja-Blanco F. và cs. (2017). *Effects of velocity loss during resistance training on athletic performance,
  strength gains and muscle adaptations.* Scandinavian Journal of Medicine & Science in Sports 27(7): 724–735.
  doi:10.1111/sms.12678. So sánh dừng hiệp squat khi vận tốc giảm **20%** (VL20) và **40%** (VL40).

Giới hạn khi áp dụng: hai nghiên cứu đo vận tốc thanh tạ bằng cảm biến vị trí, ở người tập có tạ. App đo **thời gian
pha đẩy lên** của động tác tự trọng lượng từ landmark 2-D. Vì vậy ngưỡng dưới đây là một ngưỡng mô tả mượn mức 20% đã
được nghiên cứu, không phải một kết luận sinh lý cho người tập của app.

## Quyết định

1. **Đại lượng.** Với mỗi rep đã xác nhận: thời gian đẩy lên `lift` = `tempo.upMs` (pha `up` của engine), nếu không
   có thì nửa `durationMs`. Vận tốc trung bình tương đối `v = romPct ÷ lift` (biên độ % ÷ giây): cùng thời gian mà
   biên độ ngắn hơn cũng là chậm hơn.
2. **Mốc so sánh.** Rep nhanh nhất (v lớn nhất) trong **3 rep đầu** của hiệp (`SLOWDOWN_BASELINE_REPS`).
3. **Điều kiện.** `loss = 1 − v ÷ v_mốc`. Cảnh báo bật khi **2 rep liên tiếp** sau 3 rep đầu đều có
   `loss ≥ 0,20` (`SLOWDOWN_LOSS`, `SLOWDOWN_CONSECUTIVE`). Ở cùng biên độ, 20% vận tốc tương ứng thời gian đẩy lên
   ≥ 1,25 lần mốc. Hai rep liên tiếp (lựa chọn của dự án, không từ nguồn) để một rep lẻ do nhiễu không bật cảnh báo.
4. **Lời và chữ.** Chỉ mô tả và có số so sánh: "Đang chậm lại: lên 1,1 giây, đầu hiệp 0,8 giây". Câu HLV nói một lần
   khi cảnh báo bắt đầu ("Bảy. Đang chậm lại."), không lặp mỗi rep. Không dùng chữ "mệt", không khuyên y khoa.

## Hệ quả

- Cần ≥ 5 rep đã xác nhận mới có thể bật; hiệp ngắn hơn không có cảnh báo.
- Hiệp nhanh dần (khởi động chậm) không bật vì mốc là rep nhanh nhất trong 3 rep đầu.
- Ngưỡng đổi phải có ADR mới và test cập nhật.
