# ADR-0010: Mở hiệp bằng tích luỹ bằng chứng

- Trạng thái: **Chấp nhận** (R10, theo QC-R09 "Quyết định PM" mục 2–3).
- Liên quan: ADR-0004 §4 (cửa "hiệp đang mở"), ADR-0006 (cổng G1–G6, "Chọn k"), ADR-0009 (trạng thái sẵn sàng), QC-R09.
- Code: `packages/core/src/counter.ts` (`EVIDENCE`, `gate`, `chainEvidence`, `cycleEvidence`); công cụ:
  `tools/fixtures/cycles.ts` (chẩn đoán), `tools/fixtures/evidence.ts` (LOSO).

## Bối cảnh

- Đến R09, hiệp mở khi có **hai chu kỳ giống nhau** liên tiếp (biên độ và thời lượng lệch nhau trong [½; 2], nghỉ giữa
  hai chu kỳ ≤ 2 s). R09 trượt G5 vì rep ảo ở σ 0,004 trên `neg-mmfit-w16-rest1`: người nằm sấp đung đưa 34–43% ROM,
  nhiễu đẩy vài lần đung đưa qua ngưỡng, hai chu kỳ "đủ giống" mở hiệp rồi một lần hạ người thật bị đếm (R09 mục 4,
  QC-R09).
- QC đã thử siết [½; 2] xuống [⅔; 1,5]: không sửa được G5 (QC-R09). Độ giống không phân biệt được rep thật với cử
  động lặp lại; cần thêm thông tin mà bộ đếm đã có: chu kỳ sâu bao nhiêu so với ROM, rõ bao nhiêu so với nhiễu đo trong
  phiên, dài bao lâu, đều nhịp tới đâu.
- Dữ liệu trước: R10 thêm 16 đoạn âm khó vào dev (đứng dậy, đi lại, ghế, xuống sàn, giãn cơ; commit `e890c8a`,
  `75f1c25`), gắn nhãn bằng mắt trước khi chạy engine.

## Quyết định

1. **Chuỗi đang giữ.** Khi chưa có hiệp, mỗi chu kỳ hoàn chỉnh rời từ tư thế nghỉ được giữ lại. Chu kỳ giống chu kỳ
   trước (vẫn [½; 2], không đổi) và nghỉ không quá max(2 s; thời lượng chu kỳ trước) thì nối vào chuỗi; không thì chuỗi
   mới bắt đầu từ nó. Chu kỳ ở đầu kia ROM, bước chân (lệch hông) hoặc mất tư thế lâu làm mất chuỗi, như R09.
2. **Bằng chứng của một chu kỳ** ∈ [0; 1] là trung bình có trọng số của bốn thành phần, mỗi thành phần là một dốc tuyến
   tính giữa hai mốc:

   | Thành phần | Đại lượng | 0 tại | 1 tại |
   |---|---|---|---|
   | Độ sâu | biên độ / khoảng ROM (`|rom.target − rom.start|`) | 0,3 | 0,8 (trên 3 khoảng ROM: cả chu kỳ = 0) |
   | Độ rõ | biên độ / nhiễu đo trong phiên (`noise.ts`) | 3 | 12 (chưa đo được nhiễu: giá trị `clarityUnknown`) |
   | Thời lượng | thời lượng chu kỳ | 8 s | 4 s |
   | Nhịp | max(tỉ lệ biên độ, tỉ lệ thời lượng) với chu kỳ trước trong chuỗi (≥ 1) | 2 | 1,25 |

   Chu kỳ đầu chuỗi lấy nhịp của chu kỳ thứ hai. Mọi mốc là tỉ lệ ROM, tỉ lệ hoặc ms; không mốc nào theo số khung.
3. **Mở hiệp** khi chuỗi có ít nhất 2 chu kỳ và tổng bằng chứng ≥ ngưỡng θ. Rep sâu, rõ (mỗi chu kỳ gần 1) mở sau 2
   chu kỳ khi θ ≤ 2; rep nông hoặc tín hiệu nhiễu cần thêm chu kỳ.
4. **Tính lùi (rule f) giữ nguyên:** khi hiệp mở, mọi chu kỳ trong chuỗi được đếm. Rule a (QC-R07) giữ nguyên: chu kỳ
   vừa bị chuỗi thay thế vẫn có thể là rep đầu. Sau khi hiệp mở, rep nông đếm như R09 (chỉ cần qua `minAmplitude`).
5. **Hệ số k của sàn nhiễu.** `minAmplitude` hiệu lực = min(max(content, k × nhiễu), 50% ROM). k ∈ {1; 0} là một tham số
   của lưới LOSO (bỏ hay giữ việc nâng ngưỡng).
6. **`SIGNAL_TOO_NOISY` không phụ thuộc k:** báo khi chính nhiễu đo trong phiên vượt 50% khoảng ROM (giống R09 ở k = 1).
   Trước R10, điều kiện là k × nhiễu > 50% ROM, nên k = 0 sẽ tắt luôn việc chuyển sang chế độ hẹn giờ: ứng viên k = 0
   sẽ "thắng" một phần nhờ không bao giờ chuyển chế độ. Sửa trước khi quét (test `says the signal is too noisy from the
   jitter alone, whatever k`).
7. **Sàn nhiễu của content (`noise.ts`) chỉ đo trên clip nghỉ.** 16 đoạn âm khó của R10 là cử động, không phải nghỉ.
   Tính cả chúng, giá trị đề xuất đổi thành squat gối 33 (content 22), squat hông 0,15 (0,12), push-up 0,11 (0,12):
   rung 1 s của cử động nhanh bị đọc thành nhiễu. Bỏ chúng ra, quy tắc R06 cho lại đúng giá trị content hiện tại (22;
   0,12; 0,12). `isHardNegative` (`evalLib.ts`) nhận các đoạn này theo dấu trong `method` của nhãn; test kiểm đúng 16
   clip, không clip nghỉ hay clip rep nào.

## Chọn tham số (chốt trước khi quét)

- **Chẩn đoán** (`yarn tsx tools/fixtures/cycles.ts --detector mp-full`): bảng đặc trưng chu kỳ của 3 rep đầu mọi hiệp
  dương và mọi chu kỳ trên clip âm, dev, tốc độ gốc, σ ∈ {0; 0,003; 0,005}. Các mốc ở bảng trên đặt từ bảng này (chú
  thích `EVIDENCE` trích số), không theo clip nào:
  - rep 1–3 của bài lõi: độ sâu p10 0,84 (p5 0,74); chu kỳ squat trên clip âm: trung vị 0,35;
  - rep dương sâu tối đa 1,68 khoảng ROM; nằm xuống làm vai đi 7,9–22 khoảng ROM push-up;
  - độ rõ trên clip âm ở σ 0,005: trung vị 5,1 (squat), 6,2 (push-up); rep 1 ở σ 0: p10 9,0;
  - rep dương dài tối đa 3,9 s; chu kỳ âm tới 6,5 s;
  - rep 2 và 3: tỉ lệ biên độ với rep trước p90 1,24.
- **Lưới** (`evidence.ts`, xếp an toàn trước): θ ∈ {2; 1,75; 1,5} × k ∈ {1; 0} × trọng số {1111; 2111; 1211; 1121;
  1112} (đều nhau hoặc gấp đôi một thành phần, thứ tự độ sâu, độ rõ, thời lượng, nhịp) × `clarityUnknown` ∈ {0,5; 1}:
  60 ứng viên.
- **Dữ liệu:** clip dev (không holdout), mọi bài đếm rep, hai bộ nhận dạng `mp-full` và `mediapipe` (Python, tham
  chiếu) cộng lại; tốc độ gốc với σ 0, σ 0,003 và σ 0,005 (nhiễu trắng, seed 1–10). Không dùng ô G2/G5 (15 và 10
  khung/s; σ 0,002 và 0,004), không dùng G6.
- **Luật:** ít rep ảo nhất trên mọi clip âm (đúng và sai setup, mọi lượt); rồi nhiều lượt bài lõi (squat, push-up, đúng
  setup) đếm đúng nhất; rồi nhiều lượt mọi bài đếm đúng nhất; hoà thì lấy ứng viên đứng trước (an toàn hơn).
- **Leave-one-subject-out:** áp luật trên mọi người trừ một, chấm người bị bỏ ra.

## Kết quả LOSO

Lệnh: `yarn tsx tools/fixtures/evidence.ts --detector <bộ> --part i/4 --out …` (8 phần, mỗi bộ nhận dạng 4 phần ứng
viên), rồi `--merge`. Tổng trên `mp-full` + `mediapipe`, 21 lượt mỗi bộ (σ 0; σ 0,003 và 0,005 × seed 1–10), tốc độ gốc.
"lõi" = lượt squat/push-up đúng setup đếm đúng; "tất cả" = lượt mọi bài đếm rep đúng setup đếm đúng; "rep ảo" = tổng rep
trên mọi clip âm.

| bỏ ra | chọn trên phần còn lại | phần còn lại | người bỏ ra |
|---|---|---|---|
| mendeley-s001 | θ2-k1-w1211-u0.5 | 1746/1848 lõi, 2669/2814 tất cả, 37 rep ảo | 168/168 lõi, 168/168 tất cả, 0 rep ảo |
| mendeley-s002 | θ2-k1-w1211-u0.5 | 1667/1764 lõi, 2590/2730 tất cả, 37 rep ảo | 247/252 lõi, 247/252 tất cả, 0 rep ảo |
| mendeley-s003 | θ2-k1-w1211-u0.5 | 1872/1932 lõi, 2795/2898 tất cả, 37 rep ảo | 42/84 lõi, 42/84 tất cả, 0 rep ảo |
| mendeley-s004 | θ2-k1-w1211-u0.5 | 1746/1848 lõi, 2669/2814 tất cả, 37 rep ảo | 168/168 lõi, 168/168 tất cả, 0 rep ảo |
| mendeley-s007 | θ2-k1-w1211-u0.5 | 1830/1932 lõi, 2753/2898 tất cả, 37 rep ảo | 84/84 lõi, 84/84 tất cả, 0 rep ảo |
| mendeley-s010 | θ2-k1-w1211-u0.5 | 1746/1848 lõi, 2669/2814 tất cả, 37 rep ảo | 168/168 lõi, 168/168 tất cả, 0 rep ảo |
| mendeley-s013 | θ2-k1-w1211-u0.5 | 1789/1890 lõi, 2712/2856 tất cả, 37 rep ảo | 125/126 lõi, 125/126 tất cả, 0 rep ảo |
| mendeley-s016 | θ2-k1-w1211-u0.5 | 1800/1848 lõi, 2723/2814 tất cả, 37 rep ảo | 114/168 lõi, 114/168 tất cả, 0 rep ảo |
| mmfit-w05 | θ2-k1-w1211-u0.5 | 1788/1890 lõi, 2586/2730 tất cả, 37 rep ảo | 126/126 lõi, 251/252 tất cả, 0 rep ảo |
| mmfit-w16 | θ2-k1-w1211-u0.5 | 1620/1722 lõi, 2123/2268 tất cả, 37 rep ảo | 294/294 lõi, 714/714 tất cả, 0 rep ảo |
| mmfit-w19 | θ2-k1-w1211-u0.5 | 1662/1764 lõi, 2333/2436 tất cả, 37 rep ảo | 252/252 lõi, 504/546 tất cả, 0 rep ảo |
| mmfit-w20 | θ2-k1-w1111-u0.5 | 1788/1890 lõi, 2585/2730 tất cả, 0 rep ảo | 126/126 lõi, 252/252 tất cả, 54 rep ảo |
| wmc-fitnessscape | θ2-k1-w1211-u0.5 | 1914/2016 lõi, 2837/2982 tất cả, 37 rep ảo | 0/0 lõi, 0/0 tất cả, 0 rep ảo |
| wmc-nesnad | θ2-k1-w1211-u0.5 | 1914/2016 lõi, 2837/2982 tất cả, 37 rep ảo | 0/0 lõi, 0/0 tất cả, 0 rep ảo |

- **Chọn trên mọi người tập: θ = 2, k = 1, trọng số 1211 (độ rõ gấp đôi), `clarityUnknown` = 0,5** (1914/2016 lõi,
  2837/2982 tất cả, 37 rep ảo). 13/14 lần bỏ một người chọn đúng bộ này; lần bỏ `mmfit-w20` chọn θ2-k1-w1111-u0.5.
  Tổng trên người bị bỏ ra: 1914/2016 lõi, 2837/2982 tất cả, 54 rep ảo (cả 54 ở `mmfit-w20`).
- **Không ứng viên nào có 0 rep ảo.** Ít nhất là 37 (bộ đã chọn); các ứng viên θ = 2 khác: 49–73; θ = 1,75: 58–149;
  θ = 1,5: 120–284. Luật đã chốt (ít rep ảo nhất trước) vẫn chọn được một bộ.
- **Cả 37 rep ảo nằm trên một clip, một mức nhiễu:** `neg-mmfit-w20-down-supine`, bài push-up, σ 0,005 (mp-full seed
  1, 3, 8: 10, 11, 5 rep; mediapipe seed 2: 11 rep). σ 0 và σ 0,003: 0 rep ảo trên mọi clip âm, cả hai bộ nhận dạng.
  Vết chu kỳ (mp-full, σ 0,005, seed 1): người nằm ngửa, co gối; nhiễu trong phiên **không đo được** suốt clip (`jitter`
  NaN), nên độ rõ lấy `clarityUnknown`. Ba chu kỳ 0,47–0,75 khoảng 0,5 (1,4–1,5 khoảng ROM, 0,4–0,8 s) liên tiếp đủ
  giống, bằng chứng 1,29 rồi 2,09 ≥ 2: hiệp mở ở 13,6 s, đếm lùi 4 rep, rồi 6 chu kỳ nữa sau khi mở (có chu kỳ 8,6 và
  4,4 khoảng ROM, vì sau khi mở chỉ cần qua `minAmplitude`). Đây là kết quả đo, không chỉnh tham số theo clip này.
- **k = 1 và k = 0 cho số giống hệt nhau ở mọi ô** (cùng trọng số, θ, `clarityUnknown`): trên các clip dev ở tốc độ gốc
  với σ ≤ 0,005, việc nâng ngưỡng lên k × nhiễu không đổi kết quả lượt nào (giá trị content đặt bằng 3 × p99 nhiễu, R06).
  Hoà thì lấy ứng viên đứng trước: **k giữ 1** (`NOISE_K` không đổi).
- **Số lượt đếm đúng không phụ thuộc ứng viên** (1914/2016 lõi, 2837/2982 tất cả ở cả 60 ứng viên): khi hiệp mở, tính
  lùi (rule f) đếm cả chuỗi, nên mở sớm hay muộn một chu kỳ không đổi tổng rep trên clip dương. 102 lượt lõi sai (bộ đã
  chọn) nằm trên 5 clip: `squat-mendeley-s003-bad-side` (42 lượt, −1), `pushup-mendeley-s016-good-side` (37, −1),
  `pushup-mendeley-s016-bad-side` (17, −1 hoặc −2), `squat-mendeley-s002-good-side` (5, −1, mp-full σ 0,005),
  `squat-mendeley-s013-bad-side` (1, +1); ngoài lõi: `lateral-raise-mmfit-w19-s1` (42, −1), `situp-mmfit-w05-s1` (1, +1).
  Luật vì vậy được quyết định hoàn toàn bởi số rep ảo.
- Bảng đủ 60 ứng viên: kết quả `--merge`, chép vào round log R10.

## Hệ quả

- Với nhiễu chưa đo, mỗi chu kỳ sâu đủ mọi điều kiện cho (1 + 2 × 0,5 + 1 + 1) / 5 = 0,8: hiệp mở ở chu kỳ thứ 3, đếm
  cả 3 (rule f). Khi nhiễu đã đo và chu kỳ rõ, mở ở chu kỳ thứ 2 như R09.
- Rep ảo còn lại (người nằm ngửa ở σ 0,005) cho thấy hai lỗ hổng chưa sửa ở R10: cổng tư thế push-up nhận người nằm
  ngửa, và nhiễu không đo được thì bằng chứng chỉ dựa vào độ sâu, thời lượng, nhịp. Đề xuất cho round sau (cần dữ liệu
  và quét mới, không sửa sau khi thấy G5/G6): phân biệt nằm sấp/nằm ngửa trong cổng tư thế, và/hoặc `clarityUnknown` thấp
  hơn khi chưa có cửa sổ nghỉ nào.

- G5 và G6 chạy sau commit tham số; không chỉnh lại sau khi thấy kết quả. Trượt thì báo trượt và đề xuất.
- Rep đầu hiện muộn hơn khi tín hiệu nông hoặc nhiễu: báo cáo "số rep đã tập trước khi số đầu tiên hiện"
  (`tools/fixtures/firstCount.ts`) đi kèm mỗi lần đo.
- Trình tập M2 dùng `arm()` (ADR-0009): chu kỳ trước hiệu lệnh không vào chuỗi.
