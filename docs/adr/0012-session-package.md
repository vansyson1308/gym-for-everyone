# ADR-0012: `packages/session` — trạng thái hiển thị của một hiệp, nguồn chung cho web và mobile

- Trạng thái: **Chấp nhận** (R12, milestone MS, MS-1 và MS-5).
- Liên quan: luật vàng 7 (logic bài tập trong TS thuần), ADR-0003 (core trên luồng JS), ADR-0006 (f_min),
  ADR-0009 (trạng thái sẵn sàng), ADR-0010 (bằng chứng mở hiệp), ADR-0011 (đơn vị cơ thể, số tạm), ADR-0013 (chậm
  dần), `docs/COACH_BRAIN.md`, `docs/DESIGN.md`.
- Code: `packages/session/src/{session,coach,slowdown,units,format}.ts`; nội dung `content/coach/session/lines.json`.

## Bối cảnh

- Engine (`packages/core`) trả **sự kiện** (`REP_DONE`, `REP_PENDING`, `REP_CANCELLED`, `FORM_FAULT`,
  `SIGNAL_TOO_NOISY`, `HOLD_*`…) và **ảnh chụp trạng thái** (`snapshot()`). Màn hình tập cần nhiều hơn thế: số còn
  lại, số tạm, pha động tác, nhịp từng rep, điểm và danh sách kiểm, đường tín hiệu, cảnh báo chậm dần, **một** lời
  sửa, câu HLV, tổng kết, đồng hồ nghỉ, chế độ hẹn giờ.
- Milestone MS cần một demo web (React DOM); M2 cần app mobile (React Native). Nếu mỗi bên tự suy ra những thứ này
  từ sự kiện, hai bên sẽ lệch nhau (vd. web đọc số tạm, mobile không) và mỗi bên phải tự test.

## Quyết định

1. **Một package TS thuần** `@gfe/session` (không import React, React Native hay DOM), test bằng Node (jest project
   `session`). Web demo dùng ngay ở R12; app mobile dùng lại ở M2-0, không viết lại.
2. **Chỉ đọc, không đổi engine.** `SetSession.update({t, events, snapshot, landmarks?, aspect?})` nhận đúng thứ
   engine trả mỗi khung và trả `SessionState` — một object thuần mà màn hình chỉ việc vẽ. Session không gọi
   `process`, không sửa luật đếm; cổng G1–G6 không phụ thuộc package này.
3. **Số đã xác nhận là nguồn của mọi lời nói.** `reps.confirmed` đếm `REP_DONE`; `reps.provisional` (số tạm,
   ADR-0011) chỉ để vẽ mờ, không bao giờ được đọc. Mỗi khung có rep mới tạo **tối đa một câu**, cho số cuối cùng đã
   xác nhận (lúc mở hiệp engine xác nhận tới ba rep một lúc, ADR-0010). Câu an toàn (lỗi `danger`) **không bị bỏ**:
   nếu cùng khung có rep mới, câu an toàn thay câu đếm.
4. **Một lời sửa.** Thứ tự: an toàn (`danger`) > lỗi form `warn` còn mới (≤ 4 s) > biên độ rep vừa xong dưới
   `rom.minPct` > rep nhanh hơn `tempo.minRepMs`. Lời sửa giữ ≥ 3 s, trừ khi lời an toàn thay. Chỉ hiện luật có
   `speak ≠ false` và mức `warn`/`danger` (theo `docs/FAULT_TAXONOMY.md`: squat chưa có luật nào được nói).
   **Mục tiêu chỉ lấy từ định nghĩa bài tập** (giới hạn của luật, `rom.minPct`, `tempo.minRepMs`): R12 không thêm
   mục tiêu nhịp hạ (vd. "nên 1,5–2 giây") vì chưa xác minh được nguồn chính thức cho bài tự trọng lượng; thiếu nguồn
   thì không bịa số.
5. **Vùng hỗ trợ (MS-8).** `support.fps` = số khung/s thật đưa vào core (cửa sổ 2 s). Dưới **f_min = 7,5 khung/s**
   (ADR-0006, f_min chính thức của G2 và G6, R10) liên tục ≥ 2 s khi đang đếm, hoặc khi engine báo
   `SIGNAL_TOO_NOISY`, session chuyển **chế độ hẹn giờ** cho phần còn lại của hiệp và có câu giải thích.
6. **Câu HLV dạng chữ** (MS-5) ở `content/coach/session/lines.json`: một tập nhỏ, tất định, giọng trung tính, của
   Coach Brain (M3). Ngữ cảnh: đếm thường, nửa hiệp, còn hai, còn một, đang chậm lại (và gần cuối), xong hiệp, nửa
   thời gian giữ, xong giữ, an toàn. `validate:content` kiểm id trùng, đủ ngữ cảnh, ≤ 8 từ, slot hợp lệ, không từ cấm
   (ngoại hình, cân nặng, y khoa). Khi Coach Brain M3 xong, persona thay tập câu này nhưng `SessionState.coach` giữ
   nguyên hình dạng.
7. **Đơn vị thật tuỳ chọn.** Có chiều cao người tập thì đổi quãng đi của hông (squat) hoặc vai (push-up) ra cm và
   cm/s qua đơn vị cơ thể ADR-0011 (chân + thân ≈ 0,779 chiều cao, bảng Drillis & Contini 1966 trong Winter 2009).
   Luôn hiện "≈". Không có chiều cao thì chỉ % và giây. Sai số đo trên `synth` ghi ở R12.

## Hệ quả

- Web và mobile vẽ cùng một trạng thái; test của session là test chung cho cả hai.
- Màn hình không tự tính gì từ sự kiện; muốn thêm chỉ số thì thêm vào session kèm test.
- Lời sửa nhịp hạ cần một nguồn chính thức trước khi thêm (ghi ở "Đề xuất round tiếp theo").
- Câu chữ ở R12 chưa có giọng đọc; voice pack sinh ở M3 theo `docs/VOICE_PIPELINE.md`.
