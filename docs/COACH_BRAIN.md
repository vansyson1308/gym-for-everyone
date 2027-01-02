# Coach Brain — HLV ảo kiểu NPC

Mục tiêu: người tập có cảm giác đang được một người thật kèm. HLV nói đúng lúc, nói về đúng điều đang xảy ra, nhớ
chuyện cũ, có tính cách, thỉnh thoảng làm điều bất ngờ — giống cảm giác NPC trong các game thế giới mở: không đoán
trước được nhưng luôn hợp lý.

Không dùng LLM trong app (offline, quyết định được, kiểm soát an toàn). Độ "sống" đến từ ba lớp:

1. **Luật thoại theo dữ kiện** (mô hình dynamic dialog của Valve, GDC 2012 — Elan Ruskin, "AI-driven Dynamic Dialog through Fuzzy Pattern Matching"): hàng nghìn câu, mỗi câu kèm điều kiện; hệ thống chọn câu khớp **cụ thể nhất** với tình huống, rồi random có trọng số giữa các câu ngang hạng.
2. **Đạo diễn (Director)** điều nhịp như "AI Director": biết lúc nào nên im, lúc nào nên nói, lúc nào tung sự kiện bất ngờ, dựa trên mức mệt và tâm trạng buổi tập.
3. **Ký ức & mạch truyện:** nhớ trong buổi và giữa các buổi; mỗi persona có cuộc sống hư cấu tiến triển theo số buổi tập của người dùng.

## 1. Kho dữ kiện (blackboard)

Dữ kiện là cặp khoá–giá trị, cập nhật liên tục. Nhóm khoá:

| Nhóm | Ví dụ |
|---|---|
| `event.*` | `event.concept` (REP_DONE…), `event.faultId`, `event.severity` |
| `exercise.*` | `exercise.id`, `exercise.category`, `exercise.mode`, `exercise.isNew` (lần đầu tập bài này) |
| `set.*` / `rep.*` | `set.index`, `set.total`, `rep.index`, `rep.target`, `rep.left`, `rep.score`, `rep.romPct`, `rep.tempoS` |
| `session.*` | `session.phase` (intro/warmup/active/rest/cooldown/summary), `session.elapsedS`, `session.cleanStreak`, `session.faultStreak`, `session.fatigue` (0–1), `session.mood` (vui/căng/mệt), `session.linesSaid` |
| `user.*` | `user.level`, `user.goal`, `user.dayStreak`, `user.sessionsTotal`, `user.daysSinceLast`, `user.prBeaten`, `user.favoriteExercise`, `user.avoid` |
| `world.*` | `world.hour`, `world.weekday`, `world.holiday` (lịch Việt Nam: Tết, Trung thu, 2/9…), `world.isMonday` |
| `coach.*` | `coach.persona`, `coach.energy`, `coach.storyArc`, `coach.storyChapter`, cờ tự đặt (`coach.askedChallengeToday`…) |
| `memory.*` | ký ức giữa các buổi: `memory.lastSessionWorstFault`, `memory.lastChallengeResult`, `memory.promisedToTry` |

## 2. Câu thoại (rule)

Lưu trong `content/coach/<persona>/*.yaml`, kiểm tra bằng JSON Schema (`yarn validate:content`).

```yaml
- id: dang.squat.depth_good.03
  concept: REP_DONE
  criteria:                       # tất cả phải đúng
    - exercise.id == squat
    - rep.romPct >= 95
    - session.cleanStreak >= 3
  weight: 1.0                     # trọng số khi random giữa các câu ngang hạng
  cooldown: { lineS: 900, tags: { praise: 20 } }   # câu này 15 phút; nhóm "praise" 20 giây
  maxPerSession: 1
  priority: normal                # safety > critical > high > normal > ambient
  text: "Xuống sâu chuẩn bài luôn! Giữ đúng nhịp này cho tôi."
  slots: []                       # hoặc [{ name: n, from: rep.left }] cho câu có số
  remember: { coach.praisedDepth: true }
  followUp: null                  # id câu nối tiếp (chuỗi thoại nhiều bước)
  interruptible: true
  tags: [praise, squat]
```

Toán tử điều kiện: `==`, `!=`, `>`, `>=`, `<`, `<=`, `in [..]`, `exists`, `!exists`, `chance 0.3` (xác suất).

**Chọn câu:**
1. Lọc câu đúng `concept` và đúng persona, bỏ câu đang cooldown hoặc đã đạt `maxPerSession`.
2. Tính độ cụ thể = số điều kiện. Giữ nhóm có độ cụ thể cao nhất (câu đặc thù thắng câu chung chung; câu chung là phương án dự phòng).
3. Random có trọng số trong nhóm, giảm trọng số các câu gần đây nói cùng `tags` (chống nhàm).
4. Áp `remember`, ghi lịch sử, đưa vào hàng đợi audio với `priority`.

Mỗi concept bắt buộc có ít nhất một câu chung (không điều kiện ngoài concept) để không bao giờ "câm" sai lúc.

## 3. Danh sách concept (tối thiểu 45)

Mở đầu & chuẩn bị: `SESSION_INTRO`, `COMEBACK_AFTER_GAP`, `WARMUP_START`, `EXERCISE_INTRO`, `EXERCISE_FIRST_TIME`,
`CAMERA_SETUP_HINT`, `NOT_IN_FRAME`, `POSTURE_GATE_WAIT`, `POSTURE_GATE_OK`, `COUNTDOWN`.

Trong hiệp: `REP_COUNT`, `REP_DONE_CLEAN`, `REP_PARTIAL`, `REP_REJECTED`, `FORM_FAULT` (theo `faultId`), `FORM_FIXED`,
`LAST_REPS`, `SPEED_TOO_FAST`, `FATIGUE_DETECTED`, `HOLD_START`, `HOLD_TICK`, `HOLD_HALF`, `HOLD_BREAK`, `HOLD_DONE`,
`ASYMMETRY_NOTICED`, `USER_LEFT_FRAME`, `IDLE_TOO_LONG`.

Giữa hiệp: `SET_DONE`, `REST_START`, `REST_BEAT` (đạo diễn chọn loại beat), `REST_END`, `CHALLENGE_OFFER`,
`CHALLENGE_ACCEPT`, `CHALLENGE_DECLINE`, `CHALLENGE_SUCCESS`, `CHALLENGE_FAIL`, `TRIVIA_ANATOMY`, `STORY_BEAT`,
`BANTER`, `HYDRATION`.

Kết thúc & tiến bộ: `PR_BEATEN`, `STREAK_MILESTONE`, `SESSION_OUTRO`, `SUMMARY_PRAISE`, `SUMMARY_FOCUS_NEXT`,
`DESK_BREAK_NUDGE`, `HOLIDAY_GREETING`, `TIME_OF_DAY_REMARK`.

Tương tác & an toàn: `GESTURE_PROMPT`, `GESTURE_ACK_YES`, `GESTURE_ACK_NO`, `PAIN_CHECK`, `SAFETY_STOP`,
`SAFETY_DANGER_FORM`.

## 4. Đạo diễn (Director)

- **Ngân sách lời nói:** trong hiệp, ngoài đếm số, tối đa một câu nhận xét mỗi ~3 rep; không nói đè; câu `ambient` bị huỷ nếu tới lượt câu ưu tiên cao hơn.
- **Đường cong căng thẳng:** ước tính `session.fatigue` từ tempo chậm dần, điểm form giảm, thời gian nghỉ kéo dài. Mệt → giọng động viên ngắn gọn, bớt đùa, gợi ý giảm biên độ; khoẻ → tung thử thách, đùa nhiều hơn.
- **Beat giữa hiệp:** mỗi lần nghỉ chọn 0–2 beat theo bảng xác suất có điều chỉnh: góp ý kỹ thuật cho hiệp sau (ưu tiên nếu có lỗi), kiến thức giải phẫu, một chương truyện, đùa, thử thách, nhắc uống nước. Không chọn hai beat cùng loại liên tiếp.
- **Sự kiện bất ngờ (xác suất thấp, có điều kiện):** "hiệp thưởng" thêm 2 rep, HLV giả vờ đếm nhầm rồi tự sửa, đố vui nhanh trả lời bằng cử chỉ, lời khen đặc biệt khi phá kỷ lục, câu chuyện "hôm nay tôi cũng tập bài này" của persona. Tối đa 2 sự kiện mỗi buổi; không bao giờ khi mệt cao hoặc đang có lỗi form.
- **Seed:** mỗi buổi có seed lưu lại, để mô phỏng tái lập được khi QC.

## 5. Ký ức & mạch truyện

- **Trong buổi:** lỗi đã nhắc bao nhiêu lần (nhắc lần 3 đổi cách nói, gợi ý bài dễ hơn), lời hứa ("hiệp sau xuống sâu hơn nhé" → hiệp sau kiểm tra và phản hồi).
- **Giữa các buổi:** lỗi nặng nhất buổi trước, kết quả thử thách, kỷ lục, ngày nghỉ dài. Đầu buổi mới HLV gợi lại ít nhất một chi tiết cụ thể.
- **Mạch truyện persona:** mỗi persona ≥ 3 mạch × ≥ 6 chương (vd. Đăng tập cho giải chạy 10 km của công ty; nuôi một con mèo béo tên Mỡ đang "giảm cân"). Chương mở theo `user.sessionsTotal`, kể rải rác trong lúc nghỉ, kết chương bằng chi tiết gợi tò mò. Truyện hư cấu, không nhắc người thật, không chủ đề nhạy cảm.

## 6. Persona (nhân vật hư cấu)

| Persona | Giọng VieNeu (đề xuất, nghe thử rồi chốt) | Tính cách |
|---|---|---|
| **Đăng** (mặc định) | Minh Quân — nam, giọng Bắc (R34: có trong danh sách thương mại của model card; `vieneu` 3.8 gọi cùng giọng này là "Hải Đăng") | 28 tuổi, vui tính, hơi "lầy", mê bóng đá, khen thật lòng, đùa nhưng không chê người tập |
| **Trang** | Đoan Trang hoặc Ngọc Linh — nữ, giọng Bắc | Gốc pilates, nhẹ nhàng, tinh tế, hay giải thích giải phẫu, tập trung hơi thở |
| **Quang** | Quang Sơn — nam, giọng Trung | Cựu bộ đội, kỷ luật, câu ngắn dứt khoát, ít đùa nhưng ấm áp, rất coi trọng an toàn |

Xưng hô: HLV xưng "tôi"/"mình", gọi người tập là "bạn" (cấu hình được về sau). Mỗi persona có guide văn phong riêng
trong `content/coach/<persona>/STYLE.md`.

## 7. Tương tác

- Cử chỉ (TS core nhận diện): giơ tay phải quá đầu ≥ 0,6 s = "có / tiếp"; giơ hai tay = "không / nghỉ". Chỉ lắng nghe khi đang có `GESTURE_PROMPT` (cửa sổ 6 s, có gợi ý trên màn hình), tự tắt trong bài có động tác giơ tay.
- Chạm màn hình luôn là phương án dự phòng (nút lớn).
- Ví dụ chuỗi: `CHALLENGE_OFFER` ("Còn sức không? Giơ tay phải nếu chơi thêm 2 rep!") → `GESTURE_ACK_YES` → theo dõi → `CHALLENGE_SUCCESS`/`CHALLENGE_FAIL` → ghi `memory.lastChallengeResult` → buổi sau nhắc lại.
- v2 (ngoài phạm vi): lệnh giọng nói nhận diện trên máy.

## 8. An toàn và giới hạn

- `safety` luôn thắng mọi thứ, bỏ qua cooldown, ngắt câu đang phát.
- Không chê ngoại hình, cân nặng, tuổi tác; không hứa hẹn kết quả y khoa; không khuyến khích tập qua cơn đau.
- Đùa vui nhưng tử tế; tránh chính trị, tôn giáo, tiếng lóng thô tục.

## 9. Kiểm thử

- Unit test bộ khớp luật, cooldown, độ cụ thể, ưu tiên, ký ức.
- `yarn coach:simulate --sessions 5 --seed 42` phát lại fixture qua session engine, xuất transcript Markdown có timestamp vào `.cache/transcripts/` (đính kèm trích đoạn vào round log để QC đọc).
- Thống kê trong round log: số câu theo persona/concept, tỉ lệ lặp, khoảng lặng dài nhất, số lần gợi lại ký ức.
