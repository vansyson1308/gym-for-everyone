# Giao kèo trước khi đo holdout v4 (PM, 22/12/2026) — viết và commit trước khi sửa engine vòng R19 và trước mọi lần chạy trên v4

Tài liệu này cố định cách chấm và cách ra quyết định. Sau khi có số của v4, không điều nào ở đây được sửa.

## 1. Holdout v3 nay là bộ kiểm định

- v3 đã đo chính thức một lần (QC-R15, trượt). Từ nay PM dùng v3 làm **bộ kiểm định**: PM chấm engine trên landmark mà
  lần đo chính thức đã lưu (artifact `holdout-report-50453757832`, chỉ toạ độ khớp), bằng `evalLib` của chính commit được chấm.
- Kiểm tra cách chấm tại máy: engine `73eeb5e` cho squat 17/20, push-up 13/15 (A) và 12/15 (B), 5 rep ảo trên 1/13 clip âm,
  precision lỗi push-up 41,2% / 43,8%, giữ lệch 0,355 s. Số chính thức: 17/20, 12/15, 11/15, 5 rep ảo, 41,2% / 43,8%, 0,35 s.
  Lệch nhiều nhất một clip push-up mỗi thế hệ.
- Builder vẫn không được đọc nhánh `data/holdout-*`. PM chỉ chuyển cho builder mô tả hiện tượng, không tên clip, không số liệu
  theo clip.
- v4 là bộ kiểm tra duy nhất còn nguyên. Engine chưa từng chạy trên v4.

## 2. PM thấy gì trên v3 với `main` @ `9238b67` (engine của R16–R18)

1. Mọi số của v3 **giống hệt** `73eeb5e`: R16 (ngưỡng hông võng) và R17 (cửa sổ chuyển động) không đổi kết quả nào trên v3.
2. **Rep ảo và một lần đếm thừa có chung một nguyên nhân.** Ở góc chính diện, tín hiệu đếm squat là độ cao hông so với mắt cá
   (`hipHeight`, `scale: rest`). Khi người tập nhấc chân (dậm chân tại chỗ, bước đi sau hiệp), mắt cá đi lên trong ảnh, tín
   hiệu giảm như một lần ngồi xuống, dù hông không hạ. Vết chu kỳ của engine: 5 rep ảo và rep thừa đều có `hipDrop` 0,000–0,008
   đơn vị ảnh; squat thật trên v3 có `hipDrop` 0,106–0,215.
3. **Mọi lần báo lỗi push-up trên v3 là `pushup.hipPike`** (7 đúng, 10 sai; 9/10 lần sai của một người). `pushup.hipSag` không
   báo lần nào trên v3, ở cả 15° lẫn 22,5°.
4. Sai số theo rep nhỏ: 6–7 rep trên 364 rep nhãn (1,6–1,9%). Các clip lõi sai đều lệch đúng 1 rep, trừ một clip chỉ có 2 rep
   (engine đếm 0).
5. Các clip Mendeley bị cắt giữa bài tập: nhiều clip bắt đầu khi người tập đang đi xuống hoặc đang ở đáy. Luật gắn nhãn không
   đếm chu kỳ dở ở đầu clip; engine có thể đếm. Trong app, một hiệp luôn bắt đầu từ tư thế nghỉ sau đếm ngược, nên tình huống
   này không xảy ra với người dùng. Hai người gắn nhãn độc lập của v3 chỉ trùng số rep ở 25/32 clip (78%), thấp hơn ngưỡng 90%
   mà M1-6 đòi engine phải trùng với nhãn.

## 3. Sửa cách chấm M1-6 trên holdout (áp dụng cho v4; v3 được báo theo cả hai cách)

Cơ sở chỉ là trường do người gắn nhãn ghi **trước khi đo** (`labellers.*.startsAtTop`, `endsAtTop`), không dùng đầu ra engine.

- **Clip cắt giữa động tác** = clip có ít nhất một người gắn nhãn ghi `startsAtTop: false` hoặc `endsAtTop: false`.
- Một clip rep của nhóm lõi đúng góc được tính **đúng** khi:
  - số engine đếm bằng `reps` hoặc nằm trong `repsAlt` (như cũ); hoặc
  - clip là clip cắt giữa động tác **và** |số đếm − `reps`| ≤ 1.
- Clip không cắt giữa động tác (mọi hiệp MM-Fit, clip Mendeley bắt đầu và kết thúc ở đỉnh): vẫn phải đúng bằng `reps`/`repsAlt`.
- Ngưỡng không đổi: clip đúng ≥ 90% (thế hệ kém hơn), tổng sai số rep ≤ 5% **từng bài**, 0 rep ảo **từng bài**, plank lệch ≤ 1,5 s.
- Báo cáo ghi cả số theo luật cũ (không nới ±1) để so sánh.

## 4. M1-7 (lỗi form push-up) trên v4

- Chỉ chấm luật có `speak: true` (MILESTONES M1-7, không đổi).
- Đạt khi precision ≥ 80%, **hoặc** tổng số lần báo sai của các luật được nói ≤ 1 trên cả bộ (v4 chỉ có nhãn `hipPike`; nếu luật
  còn nói gần như không báo gì thì không có mẫu số để tính precision).
- Recall chỉ báo cáo.

## 5. Quyết định viết trước

**D1 — `pushup.hipPike` im lặng (`speak: false`) trong MVP.** Lý do: precision 41–44% trên bộ kiểm định, dưới ngưỡng 80% của
chính M1-7. Luật vẫn chạy và ghi vào tổng kết; HLV không nói. `pushup.hipSag` (22,5°) giữ nguyên. Quyết định này không chờ v4.

**D2 — Sửa engine vòng R19 (squat phải có hông hạ).** Builder chọn ngưỡng chỉ trên dev theo luật viết trước trong ADR. PM nhận
bản sửa khi và chỉ khi, trên v3 (cả hai thế hệ, landmark sạch):
1. rep ảo khi chấm squat trên clip âm = 0;
2. số clip lõi đúng theo mục 3 không thấp hơn `main` @ `1a2d185` ở thế hệ nào;
3. tổng sai số rep của squat và của push-up không cao hơn `main`;
4. cổng dev G1–G7 và `scan-count-ux` (A3–A6) không lùi so với `main`.
Trượt một điều: không nhận, engine giữ như `main`, không thử phương án thứ hai trên v3 trong vòng này.

**D3 — Đo v4 đúng một lần** bằng `holdout.yml` trên `main` sau D1–D2, dù D2 được nhận hay không.
- Đạt mục 3 và mục 4: **M1 đạt.** MVP là bản web PWA đang chạy; còn lại ba việc chỉ người làm được (F1–F3).
- Trượt mục 3: **M1 chưa đạt.** v4 thành bộ kiểm định, không còn dữ liệu công khai dự trữ; vòng sau cần clip tự quay theo
  `docs/fixtures/RECORDING_SCRIPT.md`. Bản web vẫn chạy với nhãn "Thử nghiệm".
- Trượt riêng mục 4: mọi luật form push-up chuyển `speak: false`; M1-7 để mở, không chặn MVP đếm rep.

## 6. Giới hạn đã biết, không chặn MVP (ghi vào README khi phát hành)

A8 góc chính diện (số đầu trễ khoảng 1 s sau khi lùi ra), C1 (10 khung/s: 44/48), C4 (ảnh mờ), hiệp chỉ có 2 rep có thể đếm 0,
rep ảo trên bộ ghép đoạn cúi/ngồi của ADR-0027 (bộ thử khó hơn đời thật), app Android chết ngắt quãng trên emulator khi camera
chạy lâu (MVP là bản web).
