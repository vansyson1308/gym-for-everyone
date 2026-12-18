# ADR-0021: Hiệp chỉ mở từ tư thế bắt đầu (rep ảo khi người cúi gập, landmark tối hoặc nhiễu)

- Trạng thái: **Chấp nhận: ứng viên B** (R15-engine, theo QC-R14 gói E). Các mục trước "Kết quả" viết **trước khi sửa
  engine** (commit `ca2e45f`); "Kết quả", "Quyết định" và "Hệ quả" điền sau khi đo trên dev. B được chọn theo luật đã viết,
  với hai giới hạn ghi rõ ở "Quyết định": nó chỉ chặn người cúi từ khoảng 57° trở lên, và nó dùng đơn vị thân của ADR-0011.
- Liên quan: ADR-0004 §4 và §8 (cửa hiệp, cổng tư thế), ADR-0009 (sẵn sàng), ADR-0010 (bằng chứng mở hiệp), ADR-0011 (tư
  thế bắt đầu theo đơn vị cơ thể; phần B đã dừng), ADR-0017 (dải màu), `docs/MVP_CHECKLIST.md` (B2, B3, C1, A1).
- Code: `packages/core/src/posture.ts` (`trunkRise`, `startMinRise`, `POSTURE_V2.standingStartMinRise`), `counter.ts`
  (`setTrunkRise`, `startMinRise`, `topRise`, `startOk`), `engine.ts`; công cụ `tools/fixtures/startStudy.ts`; test
  `packages/core/src/__tests__/startRise.test.ts`.

## Bối cảnh

Sau khi sửa dải màu (ADR-0017), khung tối không còn bị kẹp đen, và engine đếm 3 rep squat ảo trên clip âm
`neg-mmfit-w20-chair-bends`:

- **B2 / G7**, hồ sơ `dark` (landmark do app Android phát lại, Device run 50208014469);
- **B3 / G5**, ô cổng σ 0,004 · 15 khung/s · camera 15, L 59 ms, seed 3 (1/10 seed).

Nhãn clip (gắn bằng mắt ở R10): người **đứng**, cúi gập ở hông nhiều lần để thao tác trên ghế, hông luôn cao hơn gối; sau đó
đứng thẳng và dời ghế. Không có chu kỳ squat nào.

## Nguyên nhân đo được (từng khung)

Công cụ: `tools/fixtures/diagnose.ts` và vết chu kỳ của bộ đếm (`onCycle`), cộng độ nghiêng thân (trung điểm hông → trung
điểm vai so với phương đứng) từng khung. Dev, bộ nhận dạng `mp-full`.

1. **Cổng nào cho qua.** Cổng tư thế `standingUpright` chấp nhận thân nghiêng tới 60° so với phương đứng
   (`standingMaxTorsoDeg`). Ngưỡng rộng là có chủ ý: cổng phải giữ được suốt động tác, kể cả đáy squat đổ người. Nhưng nó
   cũng là thứ duy nhất nói "người này đang ở tư thế của bài", nên một người đứng cúi 45–60° qua cổng như người đang squat.
2. **Bản sạch (0 rep).** Lúc cúi, thân nghiêng 65–76° → cổng trượt 21,3–24,7 s (hơn 3 s) → chu kỳ đang dở bị bỏ.
3. **Bản `dark` (3 rep ảo).** Landmark tối cho độ nghiêng thấp hơn vài độ và mất người từng đoạn ngắn, nên cổng chỉ trượt
   0,6–1,5 s (chưa tới 3 s) rồi mở lại ở 23,0 s và 24,7 s. Góc gối của người cúi gập (chân bị ghế che, visibility 0,1–0,4)
   dao động 134–179° và tạo ba chu kỳ:

   | Chu kỳ | Biên độ gối | Thân nghiêng lúc rời đỉnh | Hông hạ ÷ chân | Bằng chứng chuỗi |
   |---|---|---|---|---|
   | 20,47–22,70 s | 73° | 63° | 0,29 (khung rác khi mất người) | chuỗi 1 |
   | 23,00–25,17 s | 46° | 58° | 0,00 | chuỗi 2: 1,71 |
   | 27,17–28,33 s | 25° | 64° | 0,00 | ≥ 2 → **mở hiệp**, đếm lùi cả 3 (rule f) |

4. **Ô nhiễu σ 0,004 (3 rep ảo, seed 3).** Nhiễu làm cổng chập chờn quanh 60° theo cùng cách. Ba chu kỳ: 1,47–6,00 s (rời
   đỉnh khi thân nghiêng 18°: người đang đứng thẳng rồi cúi xuống; về "đỉnh" khi vẫn cúi 51°), 7,60–11,00 s (64°),
   11,33–13,07 s (57°).
5. **Bằng chứng khác squat thật ở đâu.** ADR-0010 chấm độ sâu, độ rõ, thời lượng, nhịp của **tín hiệu gối**; ADR-0011 chỉ
   kiểm tư thế bắt đầu cho tín hiệu `scale: rest`, và ghi rằng tín hiệu góc "tự mang tư thế". Điều đó chỉ đúng với khớp
   được đo: gối duỗi thẳng không nói gì về thân. Ở đỉnh một rep squat thật người tập **đứng thẳng**; ở "đỉnh" các chu kỳ
   ảo, thân vẫn gập 57–64°. Đo sơ bộ lúc chẩn đoán (chu kỳ được giữ trước khi mở hiệp, squat góc ngang, mọi điều kiện
   sạch/`dark`/`blur`/`lowres`/ô nhiễu G5): độ nghiêng thân nhỏ nhất quanh lúc rời đỉnh không quá 26° ở hiệp thật.
   - Đo tại đúng khung rời đỉnh thì không đủ: người squat kiểu gập hông trước (`squat-mendeley-s002-bad-side`, `dark`)
     đã nghiêng 51° khi gối bắt đầu gập, dù 0,7 s trước đó đứng thẳng 16°. Phải lấy tư thế **thẳng nhất trong lúc nghỉ ở
     đỉnh**, không lấy một khung.
6. **Hông hạ (ADR-0011 phần B) không phân biệt được:** ở ô nhiễu, hai chu kỳ đầu hạ hông 0,27–0,30 chiều dài chân, như
   squat nông. Không thử lại.

## Ứng viên (viết trước khi đo)

Cả ba chỉ quyết định việc **giữ một chu kỳ làm bằng chứng mở hiệp** (và rule a), đúng chỗ ADR-0011 đã đặt `startOk`. Hiệp
đã mở thì không kiểm tra (rep trong hiệp không đổi). Ngưỡng mở hiệp, `minAmplitude`, cổng tư thế không đổi. Số tạm
(`REP_PENDING` / `REP_CANCELLED`) giữ nguyên nghĩa: chu kỳ bị từ chối không thành số tạm, và làm chuỗi đang giữ bị huỷ.

"Lúc nghỉ ở đỉnh" của một chu kỳ = các khung bộ đếm đọc khi tín hiệu ở phía nghỉ, từ lúc chu kỳ trước kết thúc (hoặc bộ
đếm bắt đầu lại) tới lúc chu kỳ rời hẳn khỏi nghỉ, không lùi quá `PAIR_GAP_MS` (2 s, hằng số có sẵn: khoảng nghỉ dài nhất
giữa hai chu kỳ của một chuỗi).

- **A — đỉnh chu kỳ là tư thế bắt đầu của họ tư thế (góc).** Với họ `standingUpright`: trong lúc nghỉ ở đỉnh phải có ít
  nhất một khung thân nghiêng ≤ θ so với phương đứng (cùng phép đo hình học của cổng tư thế: trung điểm hông → trung điểm
  vai, đã chỉnh tỉ lệ khung). Không có thì chu kỳ không được giữ. Một hằng số θ ở mức **họ tư thế** (`POSTURE_V2`), không
  theo bài, không thêm trường nội dung. Họ khác: chưa khai báo tư thế bắt đầu chặt hơn, cho qua.
- **B — đứng thẳng theo đơn vị cơ thể.** Như A, nhưng đại lượng là (vai cao hơn hông theo trục đứng) ÷ chiều dài thân của
  chính người tập (`BodyUnits`, `torso`) ≥ u. Dùng được cả khi người quay mặt về camera (cúi về phía máy làm thân ngắn lại
  trên ảnh). Chưa ước lượng được đơn vị thì cho qua, như ADR-0011.
- **C — tư thế bắt đầu giữ yên một khoảng.** Không thêm phép đo: một chuỗi chỉ được **bắt đầu** bằng chu kỳ rời từ trạng
  thái "đứng yên ở nghỉ" mà bộ đếm đã có (`atRestStill`: tín hiệu ở vùng nghỉ, dao động < 10% `minAmplitude` trong
  ≥ 0,5 s). Các chu kỳ sau của chuỗi không cần.

Thứ tự "đơn giản hơn" khi hoà: C (không phép đo, không ngưỡng mới) < A (một góc, một ngưỡng) < B (một tỉ lệ, một ngưỡng,
phụ thuộc ước lượng đơn vị cơ thể).

Không thử: thêm thành phần bằng chứng vào ADR-0010 (là chọn lại ADR-0010); hạ `standingMaxTorsoDeg` của cổng (làm mất cổng ở
đáy squat đổ người: thân nghiêng tới 55° ở đáy trên dev, `squat-mendeley-s002-good-side`); bỏ chu kỳ có lúc mất cổng (chu kỳ thứ ba ở bản `dark` không mất
cổng lần nào).

## Luật đặt ngưỡng (viết trước khi đo)

- **Dữ liệu:** dev; `mp-full`; hiệp dương/lỗi **đúng setup** của mọi bài đếm rep thuộc họ `standingUpright` có bộ đếm v2
  (squat, lunge, lateral-raise). Điều kiện: tốc độ gốc σ 0; σ 0,003 và σ 0,005 × seed 1–10 (bộ điều kiện thiết kế của
  ADR-0010/0011); ba hồ sơ `dark`, `blur`, `lowres` của Device run 50208014469. Không dùng ô G2/G5/G6 để đặt ngưỡng.
- **Phân bố D:** đại lượng của ứng viên trên mọi chu kỳ **được giữ rồi được đếm** (rep đầu hiệp, trước khi hiệp mở), đo
  khi ứng viên tắt.
- **A:** θ = 1,3 × p99(D), làm tròn **lên** bội số 5°. **B:** u = 0,7 × p1(D), làm tròn **xuống** bước 0,05 (đúng luật
  ADR-0011). Lề 30% về phía dễ dãi; làm tròn cũng về phía dễ dãi. **C:** không có ngưỡng mới.
- **Lề an toàn phải báo cáo:** khoảng cách từ ngưỡng tới giá trị xa nhất của D (phía hiệp thật) và tới giá trị gần nhất
  của các chu kỳ thuộc chuỗi ảo đã mở hiệp (phía rep ảo).

## Luật chọn (viết trước khi đo)

1. **Bỏ một người (LOSO).** Với mỗi người tập p: đặt ngưỡng từ những người còn lại, chạy engine với ngưỡng đó trên clip
   của p ở các điều kiện đặt ngưỡng. Lượt đếm đúng khi ứng viên tắt mà sai khi bật là **lượt mất**. Ứng viên có lượt mất ở
   bất kỳ lần bỏ nào thì **bị loại**.
2. **Ràng buộc trên dev** (ngưỡng đặt trên mọi người tập). Ứng viên vi phạm một điều thì bị loại:
   - G1 sạch: lõi ≥ 46/48, không clip nào đang đúng thành sai; 0 rep ảo trên clip âm sạch (B1);
   - G2: f_min ≤ 7,5; G3: precision lỗi push-up ≥ 80%; G4: cùng đầu vào cho cùng đầu ra;
   - hồ sơ suy giảm, số lượt lõi đếm đúng không thấp hơn hôm nay: `dark` 41, `blur` 40, `lowres` 43 (đã tái lập tại máy
     trước khi sửa: `yarn tsx tools/fixtures/degrade.ts <replay-fixtures run 50208014469> --g7`);
   - test luật nhiễu (`noise.test.ts`) qua theo luật sẵn có; không chỉnh tay `minAmplitude`.
3. **Chọn** ứng viên còn lại có **0 rep ảo trên mọi clip âm** ở: sạch + `dark` + `blur` + `lowres` + sáu ô cổng G5
   (σ 0,002 và 0,004 × ba cặp camera/L của mức 15 và 10 khung/s × seed 1–10). Hoà thì lấy ứng viên đơn giản hơn.
4. **Luật dừng.** Không ứng viên nào đạt: ghi kết quả, dừng, giữ code cũ, không chồng thêm luật, không ghép hai ứng viên.
5. Tối đa hai cơ chế mới cho cả round. Không có id clip, id người hay tên bộ dữ liệu trong engine hoặc nội dung.

Ứng viên thua không ở lại trong `packages/core`: commit nghiên cứu mang cả ba (tuỳ chọn chỉ dùng để đo), commit kết quả gỡ
hai ứng viên thua và tuỳ chọn đo. Bảng so sánh tái lập được ở commit nghiên cứu (ghi hash ở "Kết quả").

## Kết quả

Dữ liệu: fixture dev `mp-full` đã commit; ba hồ sơ suy giảm và landmark của trang web lấy từ artifact `replay-fixtures` và
`web-detector` của Device run 50208014469. Commit nghiên cứu mang cả ba ứng viên sau một tuỳ chọn đo: `c2f91a1`, và
`269d0ec` (thêm chế độ quét). Lệnh, chạy ở `269d0ec`:

- `yarn tsx tools/fixtures/startStudy.ts <replay-fixtures>` (10 phút): phân bố, ngưỡng, LOSO, điều kiện chọn;
- `yarn tsx tools/fixtures/startStudy.ts gates <replay-fixtures> B 0.55` và `… A 30` (10 phút mỗi lệnh): mọi cổng dev;
- `yarn tsx tools/fixtures/startStudy.ts sweep <replay-fixtures> 30,35,40,45 0.55 <web-detector>`: bảng tham khảo.

Ở commit cuối, `yarn tsx tools/fixtures/startStudy.ts <replay-fixtures> --web <web-detector>` (5 phút) in lại các bảng của
ứng viên được chọn.

**Phân bố D** (40 hiệp dương đúng setup của squat, lunge, lateral-raise × 24 điều kiện đặt ngưỡng; 2628 chu kỳ được giữ rồi
được đếm; không chu kỳ nào thiếu số đo):

| Đại lượng | Nhóm | n | min / p1 / p50 / p99 / max |
|---|---|---|---|
| A: thân nghiêng ở đỉnh (°) | mọi điều kiện | 2628 | 0,0 / 0,0 / 0,4 / 21,6 / 24,0 |
| A | sạch · σ 0,003–0,005 · dark · blur · lowres (max) | | 22,4 · 22,8 · 22,2 · 23,3 · 24,0 |
| A | squat · lunge · lateral-raise (max) | | 24,0 · 1,6 · 2,6 |
| B: vai cao hơn hông ÷ thân | mọi điều kiện | 2628 | 0,68 / 0,83 / 0,99 / 1,03 / 1,06 |
| B | sạch · σ 0,003–0,005 · dark · blur · lowres (min) | | 0,82 · 0,68 · 0,83 · 0,72 · 0,90 |
| B | squat · lunge · lateral-raise (p1) | | 0,91 · 0,95 · 0,80 |

C: chỉ 43/1895 chu kỳ đầu chuỗi rời từ "đứng yên ở nghỉ".

Theo người tập, A (p50 / max): `mendeley-s003` 19,6° / 24,0°; mười một người còn lại p50 0,0–6,3°, max 0,3–20,4°. Một người
đứng nghiêng khoảng 20° ở đỉnh mọi rep; đây là người quyết định đuôi của D.

**Ngưỡng theo luật, trên mọi người tập:** A θ = 30° (1,3 × p99 = 28,1°) · B u = 0,55 (0,7 × p1 = 0,58) · C không có.

**LOSO** (ngưỡng từ những người còn lại; lượt = hiệp × điều kiện của người bỏ ra; tổng 930 lượt, 894 đúng khi tắt):

| Ứng viên | Ngưỡng ở từng lần bỏ | Lượt mất | Ghi chú |
|---|---|---|---|
| A | 30° ở 11 lần; **20° khi bỏ `mendeley-s003`** | **45** | cả 45 ở `mendeley-s003`: đỉnh rep của người này nghiêng 20–24° > 20° |
| B | 0,55 ở 11 lần; 0,60 khi bỏ `mmfit-w16` | **0** | |
| C | — | **864** | hầu hết hiệp về 0 rep |

**Điều kiện chọn** (ngưỡng trên mọi người tập):

| Ứng viên | Rep ảo: sạch | dark | blur | lowres | G5 (6 ô cổng × 10 seed) | Lõi đúng: sạch | dark | blur | lowres |
|---|---|---|---|---|---|---|---|---|---|
| tắt | 0 | `chair-bends` 3 | 0 | 0 | `chair-bends` 3 | 46/48 | 41/48 | 40/48 | 43/48 |
| C | 0 | 0 | 0 | 0 | 0 | 2/48 | 3/48 | 2/48 | 3/48 |
| A (θ 30°) | 0 | 0 | 0 | 0 | 0 | 46/48 | 41/48 | 40/48 | 43/48 |
| B (u 0,55) | 0 | 0 | 0 | 0 | 0 | 46/48 | 41/48 | 40/48 | 43/48 |

Các lượt lõi sai của A và B trùng từng clip với khi tắt.

**Mọi cổng dev với ứng viên bật** (`gates`): A (30°) và B (0,55) cho cùng kết quả: G1 lõi 46/48, 0 rep ảo; G2 f_min 7,5;
G3 94% (10 khung/s: 95%); G5 đạt, 0 rep ảo ở cả 12 ô (6 ô cổng và 6 ô chỉ báo cáo); G6 44/48 ở 10 khung/s (không đổi); G7
đạt; hồ sơ suy giảm 41 / 40 / 43.

**Chuỗi ảo khi tắt, từng chu kỳ được đếm** (lúc rời đỉnh: A · B):

| Điều kiện | Chu kỳ |
|---|---|
| `dark` | 20,47 s: 10,2° · 1,36 (khung rác lúc vừa tìm lại người); 23,00 s: 49,6° · 0,54; 27,17 s: 52,7° · 0,53 |
| G5 σ 0,004 · cam 15, L 59 · seed 3 | 1,47 s: 47,3° · 0,47; 7,60 s: 58,0° · 0,46; 11,33 s: 54,6° · 0,56 |

**Lề an toàn:**

| Ứng viên | Phía hiệp thật | Phía rep ảo |
|---|---|---|
| A (θ 30°) | max(D) 24,0° → lề 6,0° (20% của ngưỡng) | chu kỳ ảo gần nhất bị từ chối 47,3° → lề 17,3° |
| B (u 0,55) | min(D) 0,68 → lề 0,13 (24% của ngưỡng) | `dark`: 0,54 và 0,53 → lề **0,01–0,02**; ô nhiễu: 0,47 và 0,46 → lề 0,08 (chu kỳ thứ ba 0,56 qua ngưỡng, một mình không mở được hiệp) |

**Tham khảo, không dùng để chọn** (`sweep`; lượt dương mất/thêm trên 24 điều kiện đặt ngưỡng, rep ảo trên 64 điều kiện chọn,
và landmark của trang web cho cùng các clip, là bộ landmark không dùng để đặt ngưỡng nào):

| | Lượt mất / thêm | Rep ảo | Web: rep ảo sạch · dark | Web: squat đúng, sạch · dark |
|---|---|---|---|---|
| tắt | — | `dark` 3; G5 3 | 0 · 0 | 30/30 · 29/30 |
| A θ 30° / 35° / 40° / 45° | 0 / 0 ở cả bốn | 0 ở cả bốn | 0 · 0 | 30/30 · 29/30 |
| B u 0,55 | 0 / 0 | 0 | 0 · 0 | 30/30 · 29/30 |

Landmark của trang web không tạo chuỗi ảo trên clip này, kể cả khi tắt.

**Thử tổng hợp sau khi đo** (thân mô phỏng của `packages/core/src/synth.ts`, nhiễu 0,002, 30 khung/s; kịch bản 58° là test
trong `startRise.test.ts`): người đứng thẳng 3 s rồi cúi cố định ở hông, gối nhún 6 lần (178° → 135°).

| Thân nghiêng khi cúi | 45° | 50° | 55° | 58° |
|---|---|---|---|---|
| tắt | 6 rep ảo | 6 | 6 | 6 |
| B (u 0,55) | **6** | **6** | **6** | 0 |
| A (θ 30°), đo ở commit nghiên cứu | 0 | 0 | 0 | 0 |
| A (θ 45°), đo ở commit nghiên cứu, chỉ tham khảo | 6 | 0 | 0 | 0 |

## Quyết định

Áp luật chọn đã viết:

1. **C bị loại:** LOSO mất 864 lượt và G1 còn 2/48. Người tập thật hiếm khi đứng yên 0,5 s trước rep đầu trong clip.
2. **A bị loại theo luật 1 (LOSO):** khi bỏ `mendeley-s003`, luật 1,3 × p99 cho 20°, thấp hơn đỉnh rep của chính người đó, và
   45 lượt của họ về 0 rep. Ở ngưỡng trên mọi người tập (30°) A không mất lượt nào trên dev. Luật loại vẫn áp: nó đo đúng
   điều cần biết, là ngưỡng suy từ 11 người có an toàn cho người thứ 12 không, và câu trả lời là không. Lề phía hiệp thật
   của A chỉ 6°, trong khi hậu quả khi sai là hiệp không bao giờ mở.
3. **B là ứng viên duy nhất còn lại**, 0 rep ảo ở mọi điều kiện chọn, mọi ràng buộc đạt → **chọn B**, u = 0,55, hằng số họ tư
   thế `POSTURE_V2.standingStartMinRise`. Không ghép ứng viên, không thêm luật.

**Hai giới hạn của B, đo được, phải đọc cùng quyết định này:**

- **B chỉ chặn người cúi từ khoảng 57° trở lên.** 0,55 lần chiều dài thân ứng với thân nghiêng khoảng 57°, sát ngưỡng 60° của
  cổng tư thế. Trên clip dev, đỉnh các chu kỳ ảo nằm ở 0,46–0,54 nên bị chặn, nhưng với lề 0,01–0,02 ở bản `dark`. Thử tổng hợp
  cho thấy người cúi 45–55° vẫn bị đếm. B đóng B2 và B3 trên dev; nó **không** phải lời giải chung cho người cúi gập trong
  dải 45–57°. Một bản mã hoá khác của cùng clip có thể cho số khác.
- **B dùng đơn vị thân của ADR-0011** (p90 trong cửa sổ 10 s). Người đứng gần máy hơn 1,8 lần trong ít nhất 1 s, lùi ra
  và tập ngay thì các rep hoàn tất trong khoảng 9 s sau đó bị từ chối. Thử tổng hợp: gần ×1,3 trong 4 s rồi xa ×0,65, 6
  squat → đếm 3, số đầu hiện trễ 7,8 s. Đi lùi liên tục từ ×2,5 về chỗ tập trong 2 s rồi tập sau 1 s: 8/8, không trễ (có
  test). Kiểm tra tư thế bắt đầu sẵn có của ADR-0011 (squat góc trước, push-up, ngưỡng 0,60) có cùng giới hạn và nặng hơn:
  cùng kịch bản gần ×1,3 → xa ×0,65, squat góc trước đếm 2/6 trên code trước round này. Đây là giới hạn của `BodyUnits`, cần
  một quyết định riêng. Đã sửa ở ADR-0011, phụ lục R15-A8 (đơn vị bắt đầu lại khi cả người thu nhỏ).

**Thông tin cho PM, không phải lựa chọn của ADR này.** Cơ chế A tách hai nhóm rõ hơn trên dev (hiệp thật ≤ 24°, chu kỳ ảo
≥ 47°) và chặn cả dải 45–58° trong thử tổng hợp. Nó bị loại vì luật đặt ngưỡng theo p99 không đứng vững khi bỏ một người,
không phải vì phép đo. Với ngưỡng 30°, 35°, 40° hay 45°, A không mất lượt nào và không có rep ảo trên dev. Nếu muốn chặn cả dải
45–60°, hướng đi là **thay** B bằng A với một ngưỡng định nghĩa không suy từ p99 (ví dụ 45°: gần phương đứng hơn phương
ngang; lề 21° tới người nghiêng nhất của dev, 2,3° tới chu kỳ ảo gần nhất). Ngưỡng như vậy được chọn sau khi đã thấy số, nên
cần PM quyết định và kiểm trên holdout; round này không làm.

## Hệ quả

- Áp cho mọi bài họ `standingUpright` có bộ đếm v2 (squat, lunge, lateral-raise), cả góc ngang lẫn góc trước. Họ khác chưa
  khai báo tư thế bắt đầu: `startMinRise` trả `null`, không kiểm tra.
- Chu kỳ có đỉnh không đạt: không được giữ, không thành số tạm, chuỗi đang giữ bị huỷ (`REP_CANCELLED`), không được làm rep
  đầu theo rule a. Hiệp đã mở: không kiểm tra. Chưa đo được (chưa ước lượng được chiều dài thân, hoặc không thấy vai/hông):
  cho qua.
- "Đỉnh" lấy khung thẳng nhất của lúc nghỉ, nên squat gập hông trước khi gập gối vẫn đếm từ rep 1 (có test).
- Engine nhận tuỳ chọn `startMinRise` (số, hoặc `null` để tắt) chỉ cho công cụ đo.
- G6 ở 10 khung/s vẫn 44/48: hai clip squat sai ở đó thuộc họ nguyên nhân khác (gai một khung của tín hiệu đếm), xem
  round log R15-engine.

## Phụ lục R15-PM: so lại B, A và A+B dưới nhiễu (luật viết trước khi đo)

Viết ngày 18/12/2026, trước khi chạy phép đo nào của phụ lục này. Lý do: lề phía rep ảo của B chỉ 0,01–0,02 ở bản `dark`, và
B không chặn người cúi 45–57°. PM yêu cầu so B với A ở ngưỡng định nghĩa (không suy từ p99) và với A+B, dưới nhiễu mạnh hơn
bộ điều kiện chọn cũ.

**Ứng viên.** `off` (không kiểm tư thế bắt đầu) · **B** u = 0,55 · **A** θ = 30°, 35°, 40° · **A+B** (B 0,55 và A θ, cả ba
θ). θ là ngưỡng định nghĩa chọn trước, không suy từ phân bố dev; vì vậy luật LOSO của "Luật chọn" không áp cho phụ lục này.
Mã đo: tuỳ chọn `startStudy` của commit nghiên cứu `269d0ec` (`leanMax`, `riseMin`, đặt cả hai là A+B).

**Điều kiện.** Dev, `mp-full`, tốc độ gốc. σ = 0 (một lần) và σ = 0,002 / 0,004 / 0,006 × seed 1–30, nhiễu Gauss độc lập
từng khung như G5 (`transformFrames`, `noise: { sigma }`). Thêm ô G5 cổng σ 0,004 · 10 khung/s · camera/L của mức 10 × seed
1–30. Ba hồ sơ `dark`, `blur`, `lowres` cộng nhiễu: **không đo được trong phiên này** (landmark suy giảm chỉ có trong artifact
Device, phiên này không tải được artifact); ba hồ sơ ở σ 0 được kiểm bằng G7 của Device sau khi đẩy.

**Số đo.**
- *Rep ảo:* tổng rep đếm được trên mọi clip âm dev (mọi bài, đúng hoặc sai setup), theo từng σ; và số lượt (clip × seed) có
  ít nhất một rep ảo.
- *Mất hiệp thật:* trên hiệp dương và lỗi đúng setup của bài họ `standingUpright` có bộ đếm v2, một lượt (clip × điều kiện)
  là **mất** khi `off` đếm đúng mà ứng viên đếm sai. Tỉ lệ = lượt mất ÷ lượt `off` đúng, theo từng σ.
- *Lõi G1 sạch:* số clip lõi đếm đúng ở σ 0.

**Luật chọn.**
1. *Loại* ứng viên nếu: G1 sạch khác 46/48 hoặc có clip đang đúng thành sai; có rep ảo ở σ 0; có rep ảo ở σ 0,002 hoặc ở ô
   G5 cổng; tỉ lệ mất hiệp thật > 1% ở bất kỳ σ nào ≤ 0,004.
2. Trong các ứng viên còn lại, *chọn* ứng viên có ít rep ảo nhất ở σ 0,004 + σ 0,006 cộng lại.
3. Hoà (chênh ≤ 10% số rep ảo của ứng viên tốt nhất, hoặc cùng 0): ít lượt mất hiệp thật nhất ở σ 0,006; vẫn hoà: một cơ
   chế hơn hai cơ chế ghép; vẫn hoà: B (đã có trong engine, không thêm code); giữa các θ: θ lớn hơn (lề rộng hơn phía hiệp thật).
4. Không ứng viên nào qua luật 1: giữ B, ghi kết quả, không chỉnh ngưỡng theo số đo.
5. Ứng viên A hoặc A+B được chọn thì đưa cơ chế A vào engine như một hằng số họ tư thế, gỡ tuỳ chọn đo; đây vẫn là cùng một cơ
   chế "tư thế bắt đầu" của ADR này (cơ chế mới thứ nhất của R15). Sau đó mọi cổng G1–G7 phải không lùi.

Người đo: một sub-agent soát độc lập (không commit), và PM chạy lại bằng công cụ của mình trước khi nhận số.

### Kết quả phụ lục R15-PM

Đo hai lần, độc lập: sub-agent soát (8 ứng viên, 121 điều kiện, 4 nhân, 20 phút) và PM (`off`, B, A 40°, A+B 40°; σ 0,
σ 0,006 × 30 seed, ô G5 mức 15 khung/s σ 0,004 × 30 seed; 7 phút). Commit `269d0ec`, `bun`, fixture dev `mp-full`.

| Ứng viên | Rep ảo σ 0 · 0,002 · 0,004 · 0,006 · ô G5 10 khung/s (×30 seed) | Mất hiệp thật (mọi σ) | G1 sạch |
|---|---|---|---|
| `off` | 0 · 0 · 0 · 0 · 0 | — | 46/48 |
| B 0,55 · A 30°/35°/40° · A+B (cả ba θ) | 0 · 0 · 0 · 0 · 0 | 0 (σ 0,006: 0/1164) | 46/48, cùng hai clip sai |

Ngoài bộ điều kiện của luật (PM đo thêm, chỉ tham khảo): ô G5 mức 15 khung/s, camera 15, L 59, σ 0,004 × 30 seed: `off` 3 rep
ảo (1/30 seed, cùng clip ghế), B, A 40°, A+B 40° đều 0; hiệp thật đúng 1148 lượt như nhau.

Lề dưới nhiễu (vết chu kỳ, sub-agent): phía hiệp thật, rise nhỏ nhất 0,672 (lề B 0,12), nghiêng lớn nhất 23,8° (lề A 30° là
6,2°). Phía âm: chu kỳ trên clip âm bị từ chối có rise lớn nhất 0,550 ở σ 0,006 (sát ngưỡng B), nghiêng nhỏ nhất 31,0° (A 30°),
35,2° (A 35°), 44,0° (A 40°). Các chu kỳ này không tạo hiệp ảo khi `off`.

**Quyết định theo luật:** luật 1 không loại ai; luật 2 hoà (0 rep ảo); luật 3 hoà về hiệp mất, một cơ chế hơn hai, rồi B →
**giữ B, u = 0,55, không đổi code**. Ghi rõ: bộ điều kiện của phụ lục không phân biệt được các ứng viên; lề phía âm của B dưới
nhiễu bằng 0, của A 40° là 4°. Ba hồ sơ suy giảm cộng nhiễu chưa đo (không tải được artifact). Không chỉnh ngưỡng theo số này.
