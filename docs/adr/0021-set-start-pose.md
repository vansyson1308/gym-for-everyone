# ADR-0021: Hiệp chỉ mở từ tư thế bắt đầu (rep ảo khi người cúi gập, landmark tối hoặc nhiễu)

- Trạng thái: **Đề xuất** (R15-engine, theo QC-R14 gói E). Các mục trước "Kết quả" viết **trước khi sửa engine**; "Kết quả"
  và "Quyết định" điền sau khi đo trên dev.
- Liên quan: ADR-0004 §4 và §8 (cửa hiệp, cổng tư thế), ADR-0009 (sẵn sàng), ADR-0010 (bằng chứng mở hiệp), ADR-0011 (tư
  thế bắt đầu theo đơn vị cơ thể; phần B đã dừng), ADR-0017 (dải màu), `docs/MVP_CHECKLIST.md` (B2, B3, C1, A1).
- Code sẽ đổi: `packages/core/src/posture.ts`, `counter.ts`, `engine.ts`; công cụ `tools/fixtures/startStudy.ts`.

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

_(điền sau khi đo)_

## Quyết định

_(điền sau khi đo)_
