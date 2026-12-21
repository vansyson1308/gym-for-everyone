# ADR-0026: Cửa sổ chuyển động không tính vào mức nhiễu, và rep đầu được giữ qua khoảng nghỉ trước hiệp

- Trạng thái: **Chấp nhận một phần** (R17, gói engine; số của builder, PM đo lại). Mọi mục trước "Kết quả" viết **sau chẩn
  đoán trên engine hiện tại (`main` @ `9564da0`) và trước khi đo bất kỳ ứng viên nào**, commit riêng `df61b27`. Đo ở commit
  nghiên cứu `638155a` (hai cơ chế sau tuỳ chọn chỉ để đo). Theo luật: **cơ chế 1 vào engine** (Q = 0,25); **cơ chế 2 không vào
  engine** (cả hai điểm lưới trượt R4; luật dừng).
- Liên quan: ADR-0024 (F2, cơ chế D không qua luật), ADR-0004 §2 (neo lại) và §4 (chuỗi), ADR-0009, ADR-0010 (bằng chứng mở
  hiệp), ADR-0011, ADR-0020 (số hiện trên màn hình), ADR-0021, `docs/rounds/R16-engine.md` mục 4, `docs/rounds/R17-engine.md`.

## Bối cảnh và chẩn đoán

Chỉ dữ liệu dev (`mp-full`, các bản bỏ khung `mp-full-g6-*`) và hai fixture demo bài gối. Công cụ
`tools/fixtures/r17Study.ts` (lệnh ghi ở từng mục). Số do builder chạy.

### F2 — mất cả hiệp khi bắt đầu sớm hoặc tập nhanh

Bộ P của ADR-0024 (48 lượt lõi × phần nghỉ trước rep 1 {nguyên, 1,5 s, 1 s, 0,7 s} × nhịp {×1, ×0,9, ×0,8} × sạch và σ 0,004
seed 1–5 = 3456 lượt; `r17Study.ts f2-floor`): engine hiện tại **3284** đúng, **36** lượt mất cả hiệp, cả 36 đều do chuyển hẹn
giờ (`SIGNAL_TOO_NOISY`), 2 người: `pushup-mendeley-s016-good` ×0,8 (24 lượt, mọi mức nghỉ, mọi seed), `squat-mmfit-w05-s1` ×1
nghỉ 1 s (6), `squat-mmfit-w05-s2` ×0,9 nghỉ 1 s (6). Khớp số R16.

Cơ chế (dump từng cửa sổ, `r17Study.ts f2-windows`): ở cả 36 lượt, mức nhiễu dựng từ **đúng một** cửa sổ 500 ms, đo sau khi
cổng tư thế ổn định giữa một rep (s016 ×0,8: cửa sổ 2266–2746 ms, giữa rep 2106–2853 ms; độ rung 0,341 > giới hạn 0,25). Cửa sổ
đó là một đoạn chuyển động trơn: sau khi bỏ đường thẳng còn phần cong của rep. Đo bằng **tỉ phần bậc hai** = khoảng dư sau khi bỏ
đường cong bậc hai bình phương tối thiểu ÷ khoảng dư sau khi bỏ đường thẳng (cái `detrendedRange` đang đo):

| Nhóm cửa sổ | Số cửa sổ | Tỉ phần bậc hai |
|---|---|---|
| 36 lượt mất cả hiệp (mọi cửa sổ của chúng) | 36 | p50 0,137, lớn nhất **0,199** |
| Lượt đếm được của bộ P, mọi cửa sổ | 14 400 | — |
| … trong đó cửa sổ có khoảng dư ≥ `minAmplitude` nội dung | 88 | p50 0,20, p90 0,42, lớn nhất 0,46 |
| Nhiễu thật đã biết: clip `mp-lite` của test chế độ hẹn giờ (bộ nhận dạng theo sai rep đầu, 51° ở 1,8 s) | cửa sổ quyết định | **0,58** |
| Nhiễu tổng hợp của `noiseAdaptive.test.ts` (đổi dấu mỗi khung) | — | ≈ 1 (theo cấu tạo) |

Đọc: một khoảng dư lớn cỡ biên độ tối thiểu của bài mà một đường cong bậc hai giải thích gần hết trong 500 ms là **cơ thể đang
chuyển động**; nhiễu cỡ đó phải để lại phần dư sau đường cong. Cửa sổ nhỏ hơn biên độ tối thiểu nội dung không đổi được ngưỡng
nào (k = 1) nên không cần phân loại. R16 đòi đo lâu hơn (D) và làm mất việc nhận ra tín hiệu ồn thật; cách này không đổi độ dài
phép đo.

### F4 — rep đầu bị luật mở hiệp bỏ

**Demo step-down** (`fixtures/step-down`, nhãn PM 3; dò chu kỳ bằng `onCycle`): chu kỳ đầu 22,29–23,72 s được giữ (REP_PENDING),
bị huỷ ở 25,73 s vì rep sau rời nghỉ ở 27,09 s, quá `max(PAIR_GAP_MS 2000, 1,43 s)` (`expireChain`); hiệp mở bằng rep 2 và 3 →
đếm 2. Đúng như PM mô tả. **Chẩn đoán thêm một nguyên nhân thứ hai**: chu kỳ được giữ không phải cả rep 1. Ở đáy rep 1 tín hiệu
`hipHeight` nảy (0,144 → 0,1765 → 0,157), luật neo lại (ADR-0004 §2, R09) đóng chu kỳ ở điểm nảy vì lúc đó chưa có biên độ tham
chiếu (chỉ có `minAmplitude` 0,06), nên giá trị nghỉ của chu kỳ giữ là điểm nảy 0,1765 chứ không phải mức đứng 0,285. So với mức
nghỉ của rep 2 (0,2916) đó là 39% quãng đi xuống; luật (a) (QC-R07) chỉ cho 35% × 0,53 = 18,6%. Vì vậy **kể cả khi không có
khoảng nghỉ**, luật (a) vẫn từ chối rep 1. Một cơ chế khoảng nghỉ **không** cứu được rep 1 của demo; sửa neo lại ở rep đầu là cơ
chế thứ ba, ngoài hạn hai cơ chế của round. Dự đoán viết trước khi đo: với cơ chế 2 dưới đây, demo step-down **vẫn đếm 2**.

Minh bạch: khi dò nguyên nhân thứ hai, builder chạy **một lần** bản thử của cơ chế 2 (khoảng 4000 ms) trên hai fixture demo
(`r17Study.ts f4-demo`): single-leg squat 4, step-down 2. Lần chạy đó là gỡ lỗi, không dùng để chọn gì; lưới và luật dưới đây
không dựa vào nó.

**Mô phỏng trên dev** (`r17Study.ts f4-pause`): 71 lượt dương dev của mọi bài đếm rep, đúng góc máy (squat 30, push-up 18,
sit-up 13, lunge 6, lateral-raise 4); chèn một khoảng đứng yên (lặp khung tại thời điểm rep 2 rời nghỉ, theo nhịp khung của clip)
trước rep 2; sạch và σ 0,004 × seed 1–30 (31 lượt mỗi clip, 2201 lượt mỗi mức):

| Khoảng nghỉ chèn | Lượt đúng | Lượt thiếu đúng 1 rep |
|---|---|---|
| 0 (gốc) | 2109 | 61 |
| 2 s | 412 | 1727 |
| 3 s | 84 | 2055 |
| 4 s | 62 | 2077 |
| 5 s | 62 | 2076 |

Một khoảng nghỉ 3 s sau rep 1 làm mất rep 1 ở 96% lượt, mọi bài. Đây là F4 tổng quát.

**Nhịp chậm** (`r17Study.ts f4-slow`, kéo giãn thời gian tốc độ ×0,7 / ×0,6 / ×0,5, cùng 71 lượt × 31): lượt đúng 2109 → 1978 /
1924 / 1924; thiếu đúng 1 rep 61 → 109 / 137 / 132; thừa 2 → 30 / 30 / 43. Lỗi lẫn cả thừa lẫn thiếu, nhiều clip (như ADR-0024:
kéo giãn cũng kéo giãn lỗi một khung của bộ nhận dạng). Chỉ báo cáo và dùng làm ràng buộc "không xấu hơn".

## Hai cơ chế (hạn của round)

### Cơ chế 1 (F2) — cửa sổ chuyển động không phải độ rung

Trong phép đo tư thế bắt đầu (`noise.ts`, như hiện nay), một cửa sổ 500 ms là **chuyển động** khi cả hai:

1. khoảng dư sau khi bỏ đường thẳng (đơn vị của mức nhiễu: chia mức nghỉ với `scale: rest`) **≥ `minAmplitude` nội dung** của
   tín hiệu; và
2. khoảng dư sau khi bỏ đường cong bậc hai ≤ **Q** × khoảng dư sau khi bỏ đường thẳng.

Cửa sổ chuyển động không vào mức nhiễu và **kết thúc phép đo** (như khi hiệp bắt đầu). Mọi cửa sổ khác giữ nguyên như hiện nay.
`NoiseFloor` chỉ phân loại khi bộ đếm truyền đặc tả (giá trị nội dung, Q); test riêng của `NoiseFloor` không đổi.

Lưới Q ∈ {0,25; 0,35; 0,5}. Từ chẩn đoán: cửa sổ mất hiệp ≤ 0,199; nhiễu thật đã biết ≥ 0,58. Không thử trên 0,5.

### Cơ chế 2 (F4) — rep đầu được giữ qua khoảng nghỉ trước hiệp

- Khi chuỗi giữ hết hạn (`expireChain`, như hiện nay: màn hình nhận REP_CANCELLED ở cùng thời điểm), chu kỳ cuối của chuỗi vẫn
  là **ứng viên rep đầu** của luật (a), như chu kỳ bị một chu kỳ không giống phá chuỗi hiện nay.
- Luật (a) đếm ứng viên khi hiệp mở nếu nó dừng trước chu kỳ đầu của hiệp không quá **G(h)**, thay cho `max(PAIR_GAP_MS,
  thời lượng)`. Mọi điều kiện khác của luật (a) giữ nguyên: rời từ mức nghỉ của hiệp, đạt biên độ tối thiểu, cùng tín hiệu, tư thế
  bắt đầu (ADR-0011, ADR-0021). Cặp của chuỗi (giống nhau, ADR-0004 §4) vẫn dùng `PAIR_GAP_MS`; luật mở hiệp (bằng chứng ≥ 2,
  ADR-0010) không đổi.
- Cơ chế chỉ thêm một rep **khi một hiệp đã mở**; nó không mở hiệp nào.

Lưới G ∈ {3000 ms (ít nhất thời lượng chu kỳ); `idle` = max(`IDLE_MS` 4000, `IDLE_FACTOR` 2,5 × thời lượng)}. `idle` là khoảng
nghỉ một hiệp đang mở chịu được giữa hai rep; rep đầu được hưởng đúng khoảng đó. Không thử lớn hơn.

## Test

Viết trước khi đo:

- `packages/core/src/__tests__/counter.test.ts` › "counts the same reps as without the expiry": nghỉ 2,6 s sau rep 1 rồi 3 rep,
  mong **3**. Kỳ vọng này **mã hoá chính F4** (rep 1 mất sau khoảng nghỉ 2,6 s; chú thích của test: "the first is cancelled at the
  gap and the second alone never opens a set"). Với cơ chế 2 ở cả hai điểm lưới (2,6 s ≤ 3 s ≤ 4 s) kỳ vọng đúng là **4**. Tính chất
  mà tên test nói (hết hạn chuỗi không đổi số đếm so với không hết hạn) vẫn giữ: không hết hạn thì rep 2 phá chuỗi, rep 1 thành
  ứng viên luật (a) và cũng được đếm. Nếu cơ chế 2 được chọn, đổi kỳ vọng thành 4 và sửa chú thích; PM kiểm tra lập luận này.
- Không test nào khác được lập luận là mã hoá lỗi. Mọi test khác phải qua **không sửa**, gồm 5 test `noiseAdaptive.test.ts` và
  test chế độ hẹn giờ của `tools/fixtures` mà D của R16 làm trượt, và "does not count a stray movement long before the set" (nghỉ
  5 s, lớn hơn cả hai điểm G).

## Luật chọn (viết trước khi đo)

### Ràng buộc (mỗi ứng viên, đo một mình)

- **R1 rep ảo:** 0 rep ảo trên 24 clip âm dev × squat, push-up, lunge, sit-up × mọi điều kiện F3 của ADR-0024 (sạch;
  σ 0,002/0,004/0,006 × seed 1–30; g6 15/10/7,5; 6 ô G5 × 30 seed) — 26 304 lượt (`r17Study.ts phantom`).
- **R2 test:** mọi test qua (`bun test … packages/core packages/session tools content fixtures`), chỉ trừ thay đổi đã lập luận ở
  mục Test.
- **R3 cổng:** G1 lõi ≥ 44/48, 0 rep ảo, không clip lõi nào đúng trên `main` thành sai; G2 f_min không cao hơn `main`; G3 không
  thấp hơn `main`; G5 đạt; G6 10 khung/s ≥ 44/48, 0 rep ảo, không thấp hơn `main`; `scan-count-ux` A3 0 clip, A4 48/48, A5 0, A6
  không xấu hơn `main` (số lượt từng hiện số, số lần hiện, thời gian rút; tổng kết 0; ngưỡng A6 không đổi); demo single-leg squat
  4/4.
- **R4 lượt dương:** mọi lượt dương dev (71) × mọi điều kiện của R1 (`r17Study.ts positives`): số lượt đúng không thấp hơn
  `main`, số lượt đếm thừa không cao hơn `main`.
- **R5 (cơ chế 2):** bộ nhịp chậm không ít lượt đúng hơn `main`.

### Chọn

- **Cơ chế 1:** Q có **nhiều lượt đúng nhất trên bộ P** trong các Q qua R1–R4; hoà → Q nhỏ hơn (ít cửa sổ bị gọi là chuyển động
  hơn). Phải hơn 3284 của `main`.
- **Cơ chế 2:** G có **nhiều lượt đúng nhất trên bộ khoảng nghỉ** (2/3/4/5 s, 8804 lượt) trong các G qua R1–R5; hoà → 3000 ms.
  Phải hơn `main`.
- Thứ tự đo (để tiết kiệm): tính mục tiêu (P, bộ khoảng nghỉ) cho mọi ứng viên, rồi kiểm ràng buộc theo thứ tự mục tiêu giảm dần;
  ứng viên đầu tiên qua là ứng viên được chọn (tương đương luật trên).

### Cùng nhau

Đo hai ứng viên được chọn cùng nhau trên R1–R5, bộ P và bộ khoảng nghỉ. Cùng nhau mà trượt một ràng buộc thì bỏ cơ chế cứu ít
lượt hơn (so với `main` trên bộ của nó) rồi kiểm lại.

### Luật dừng

Cơ chế nào không có ứng viên qua ràng buộc mà hơn `main` thì không vào engine. Không cơ chế nào qua: không đổi engine, ghi số.
Không id clip, id người, tên bộ dữ liệu trong `packages/` hoặc `content/`. Ứng viên thua không ở lại trong `packages/core`. Không
sửa ngưỡng cổng, không bỏ test, A6 giữ ngưỡng.

## Rủi ro đã biết trước khi đo

- Demo step-down vẫn đếm 2 (nguyên nhân thứ hai: neo lại ở đáy rep đầu). Việc của round sau, ADR riêng.
- Cơ chế 2 có thể đếm một chuyển động không phải rep ngay trước hiệp (đủ biên độ, rời từ mức nghỉ, đúng tư thế bắt đầu) khi nó
  cách hiệp ≤ G. R4 đo điều này trên dev; holdout có thể khác.
- Cơ chế 1 làm một số lượt không có mức nhiễu (dùng giá trị nội dung, bằng chứng mở hiệp dùng độ rõ "chưa biết" 0,5) thay cho mức
  nhiễu đo trên chuyển động.

## Kết quả

Lệnh ở `638155a`: `bun tools/fixtures/r17Study.ts <lệnh> --opts '<JSON>' [--shard i/3]` (mỗi lệnh chạy ba phần, cộng lại);
cổng, test, `scan-count-ux`, demo gối chạy trên cây có giá trị mặc định là ứng viên (Q = 0,25). Số của builder.

### Cơ chế 1: Q

Mục tiêu (bộ P, 3456 lượt, `f2-floor --opts '{"noiseMoveShare":Q}'`):

| Q | Lượt đúng | Lượt mất cả hiệp | Lượt chuyển hẹn giờ |
|---|---|---|---|
| `main` | 3284 | 36 | 36 |
| **0,25** | **3296** | **0** | **0** |
| 0,35 | 3296 | 0 | 0 |
| 0,5 | 3296 | 0 | 0 |

Hoà → **Q = 0,25** (nhỏ nhất), kiểm ràng buộc trước:

- R1: `phantom --opts '{"noiseMoveShare":0.25}'`: **26 304 lượt, 0 rep ảo**.
- R2: `bun test --timeout 300000 --preload <jest-globals> packages/core packages/session tools content fixtures`: 1267 đạt,
  2 lỗi nạp tệp do môi trường (`ajv`, `typescript` không có trong sandbox; cùng hai lỗi trên `main`). Không test nào sửa; 5 test
  `noiseAdaptive.test.ts` và test chế độ hẹn giờ của `tools/fixtures` qua.
- R3: `eval.ts --detector mp-full --gates`, `--g6` và `scan-count-ux` in ra **giống hệt `main`** (`diff` rỗng): G1 lõi 46/48,
  0 rep ảo; G2 f_min 7,5; G3 100% / 100%; G5 đạt; G6 10 khung/s 44/48, 0 rep ảo; A3 0 clip, A4 48/48, A5 0, A6 10/48 lượt (12 lần),
  rút chậm nhất 6,10 s (như `main`). Demo: single-leg squat 4/4, step-down 2/3 (như `main`).
- R4: `positives --opts '{"noiseMoveShare":0.25}'` (71 lượt dương × mọi điều kiện của R1, 19 385 lượt): đúng 18 417 = `main`,
  đếm thừa 79 = `main`, **0 lượt đổi số**.

Q = 0,25 qua mọi ràng buộc → **chọn**.

### Cơ chế 2: G

Mục tiêu (bộ khoảng nghỉ 2/3/4/5 s, 8804 lượt, `f4-pause --opts '{"firstGap":G}'`):

| G | 2 s | 3 s | 4 s | 5 s | Tổng đúng | Khoảng nghỉ 0 (gốc, 2201 lượt) |
|---|---|---|---|---|---|---|
| `main` | 412 | 84 | 62 | 62 | 620 | 2109 đúng, 2 thừa |
| 3000 ms | 670 | 141 | 71 | 62 | 944 | **2080** đúng, **31** thừa |
| `idle` | 738 | 463 | 252 | 142 | 1595 | **2080** đúng, **31** thừa |

Kiểm ràng buộc theo thứ tự mục tiêu (`idle`, rồi 3000): cả hai **trượt R4** ngay trên clip dev gốc. `situp-mmfit-w05-s1` (nhãn
10) thành **11** ở mọi seed: một chu kỳ nhỏ 300–1000 ms (21°, biên độ tối thiểu 18°, rời từ mức nghỉ của hiệp, đúng tư thế bắt đầu)
cách hiệp 2,17 s, `main` bỏ nhờ khoảng cặp 2 s, cơ chế 2 đếm nó là rep đầu. (Cùng lúc `pushup-mendeley-s016-bad` 15 → 16, nhãn 17:
vẫn sai.) Lượt đúng thấp hơn và lượt đếm thừa cao hơn `main` → **luật dừng** cho cơ chế 2. `positives --opts
'{"firstGap":"idle"}'` đầy đủ (19 385 lượt): đúng 18 417 → **18 213**, đếm thừa 79 → **283** (244 lượt gần nhãn hơn, 204 xa hơn).

Thêm (ghi lại, không dùng để chọn): bộ khoảng nghỉ đặt khung đứng yên tại thời điểm rep 2 rời nghỉ; vì bộ lọc One Euro trễ, khung
thô ở đó đã bắt đầu đi xuống, nên một phần khoảng nghỉ rơi vào rep 2 (`squat-mendeley-s001-good`, nghỉ 2 s: rep 2 thành 3 s). Điều
này làm bộ mô phỏng khắt khe hơn với mọi ứng viên như nhau; không đổi kết luận (cả hai G trượt R4 ở khoảng nghỉ 0, nơi không có
khung chèn).

### Cùng nhau

Chỉ cơ chế 1 được chọn; số của commit cuối (cài đặt không còn tuỳ chọn) ở round log mục 4: bộ P 3296 / 0 / 0, cổng và
`scan-count-ux` giống hệt `main`, rep ảo 0.

## Quyết định

1. `noise.ts`: `MOVEMENT_QUAD_SHARE = 0,25`, `quadraticRange`; `NoiseFloor` nhận biên độ tối thiểu nội dung, cửa sổ ≥ giá trị đó
   mà phần dư bậc hai ≤ 0,25 × phần dư tuyến tính là chuyển động (`sawMovement`), không vào mức nhiễu. `counter.ts`: tạo mức nhiễu
   với `minAmplitude` của tín hiệu; thấy chuyển động thì kết thúc phép đo (như hiệp bắt đầu).
2. Cơ chế 2 không vào engine (luật dừng). F4 còn mở.
3. Tuỳ chọn đo của hai cơ chế đã gỡ khỏi `packages/core` và `evalLib.ts`; tái lập ở `638155a`.

## Hệ quả

- Trên bộ P không còn lượt mất cả hiệp (36 → 0, hai người); dev ở tốc độ gốc và mọi cổng không đổi một con số.
- Một tín hiệu ồn thật mà đường cong bậc hai giải thích ≥ 75% phần dư trong 500 ms (ví dụ bộ nhận dạng theo sai một chuyển động trơn
  lớn hơn biên độ tối thiểu) không còn chuyển hẹn giờ ở cửa sổ đó; engine dùng giá trị nội dung. Trường hợp đã biết (`mp-lite`,
  0,58) vẫn chuyển.
- F4 còn nguyên. Hai nguyên nhân cho round sau: (1) khoảng nghỉ trước hiệp: nới khoảng của luật (a) bắt cả chuyển động nhỏ trước
  hiệp, nên cần thêm điều kiện cho rep đầu cách xa (ví dụ biên độ giống chu kỳ đầu của hiệp, tỉ số ≤ 2, khi cách hơn
  `PAIR_GAP_MS`); (2) neo lại ở đáy rep đầu khi chưa có biên độ tham chiếu (demo step-down). Mỗi cái là một cơ chế, ADR riêng.
