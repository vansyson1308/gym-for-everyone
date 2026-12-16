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
   có thì nửa `durationMs`. Cùng biên độ, vận tốc tỉ lệ nghịch với thời gian, nên mức giảm vận tốc
   `loss = 1 − lift_mốc ÷ lift`. Biên độ **không** đưa vào luật: rep nông đã có lời sửa riêng (biên độ, ADR-0012
   mục 4), và biên độ 2-D của động tác tự trọng lượng nhiễu hơn thời gian.
2. **Mốc so sánh.** Rep có `lift` ngắn nhất trong **3 rep đầu** của hiệp (`SLOWDOWN_BASELINE_REPS`).
3. **Điều kiện.** Cảnh báo bật khi **2 rep liên tiếp** sau 3 rep đầu đều có `loss ≥ 0,20` (`SLOWDOWN_LOSS`, tức
   `lift ≥ 1,25 × lift_mốc`) **và** dài hơn mốc ít nhất **100 ms** (`SLOWDOWN_MIN_EXTRA_MS`). Hai điều kiện phụ là lựa
   chọn của dự án, không từ nguồn:
   - Hai rep liên tiếp: một rep lẻ chậm do nhiễu không bật cảnh báo.
   - 100 ms (3 khung ở 30 khung/s): ranh giới pha xê dịch 1–2 khung (33–67 ms); với push-up nhanh `lift` ≈ 0,3 s, chừng
     đó đã là 10–20%. Bản đầu của R12 (biên độ ÷ thời gian, không có ngưỡng 100 ms) bật cảnh báo trên 11 hiệp dev, nhiều
     hiệp với hai số hiện ra bằng nhau ("lên 0,3 giây, đầu hiệp 0,3 giây"); bản này còn 8, mọi hiệp đều dài hơn mốc
     ≥ 0,1 s (bảng ở `docs/rounds/R12.md`).
4. **Lời và chữ.** Chỉ mô tả và có số so sánh: "Đang chậm lại: lên 1,1 giây, đầu hiệp 0,8 giây". Câu HLV nói một lần
   khi cảnh báo bắt đầu ("Bảy. Đang chậm lại."), không lặp mỗi rep. Không dùng chữ "mệt", không khuyên y khoa.

## Hệ quả

- Cần ≥ 5 rep đã xác nhận mới có thể bật; hiệp ngắn hơn không có cảnh báo.
- Rep rất nhanh cần chậm đi ≥ 0,1 s mới được báo; đổi ngưỡng này cần số đo trên dev.
- Hiệp nhanh dần (khởi động chậm) không bật vì mốc là rep nhanh nhất trong 3 rep đầu.
- Ngưỡng đổi phải có ADR mới và test cập nhật.
