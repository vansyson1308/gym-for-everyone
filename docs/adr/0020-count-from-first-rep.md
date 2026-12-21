# ADR-0020: Đếm từ rep đầu tiên (số hiện = số xác nhận + số đang giữ)

- Trạng thái: **Chấp nhận** (R15-web, gói W của QC-R14). Viết **trước** mã; mục "Kết quả đo" điền sau khi đo.
- Liên quan: ADR-0010 (mở hiệp bằng bằng chứng, **không đổi**), ADR-0012 (`packages/session`), ADR-0015 (gói giọng),
  ADR-0019 (chia sẻ, gợi ý cài), `docs/DESIGN.md` §6.14, `docs/qc/QC-R14.md` mục "Lỗi 0 nhảy lên 3",
  `docs/MVP_CHECKLIST.md` (A3–A6, E5, E9, E10).
- Code: `packages/session/src/session.ts` (`HELD_PATIENCE_MS`, `WITHDRAW_NOTE_MS`, `reps.shown`), `coach.ts`
  (`bareCountLine`), `apps/web-demo/src/components/WorkoutScreen.tsx`, `apps/web-demo/src/lib/pwa.ts`,
  `apps/web-demo/src/lib/share/reel.ts`.
- Đo: `apps/web-demo/scripts/scan-count-ux.ts` (`yarn scan-count-ux`), test `apps/web-demo/src/__tests__/countUx.test.ts`.

## Bối cảnh

- Engine mở hiệp theo bằng chứng (ADR-0010): 2–3 chu kỳ đầu được **giữ** (`REP_PENDING`), rồi xác nhận cả cụm
  (`REP_DONE` × 2–3 trong một khung), hoặc huỷ (`REP_CANCELLED`). Cơ chế này chặn rep ảo và **không đổi** ở ADR này
  (`packages/core` thuộc gói E).
- Đến R14, số lớn và giọng đếm chỉ dùng số đã xác nhận. Trên cả 48 clip dương lõi đúng góc của dev, người xem thấy `0`
  trong 2–3 rep đầu rồi `2` hoặc `3`; không ai đếm "một, hai". Anh Sơn đọc đó là "app không đếm" (QC-R14).
- Mọi chế độ hiện có đều do người dùng **chủ động vào hiệp** (bấm "Thử ngay", đếm ngược 3-2-1, chọn bộ xem thử, chọn
  video để chấm). Trong bối cảnh đó, chu kỳ đầu gần như chắc chắn là rep; hiện `0` là sai với trải nghiệm.

## Thuật ngữ

| Ký hiệu | Nghĩa | Nguồn |
|---|---|---|
| `n` | số rep engine đã xác nhận | số `REP_DONE` |
| `E` | số engine cho hiện tạm = `n` + số chu kỳ đang giữ | `REP_PENDING.shown`, `REP_CANCELLED.shown` |
| `D` | **số hiện**: số lớn trên màn và số HLV đọc | `reps.shown` |
| số đang giữ | `D − n` (≥ 0) | `reps.held` |

Ghi chú về công thức trong đề bài (`shown = confirmed + (provisional ?? 0)`): trường `reps.provisional` cũ đã là **tổng**
(`n` + số đang giữ), không phải riêng số đang giữ. ADR này bỏ `provisional`, thay bằng `shown` (tổng) và `held` (phần
chưa xác nhận); nghĩa của công thức giữ nguyên: `shown = confirmed + held`.

## Quyết định

1. **Số hiện tăng theo engine.** Khi một sự kiện trong khung làm `E` vượt `D` (`REP_PENDING` hoặc `REP_DONE`), `D = E`.
   `D` không bao giờ nhỏ hơn `n`.
2. **Đọc số ngay khi số hiện tăng**, đúng khung đó, tối đa một câu đếm mỗi khung:
   - `D` mới bằng `n` (mọi rep đang hiện đã xác nhận): câu theo ngữ cảnh như trước ("Ba. Còn hai.", "Năm. Xong hiệp!").
   - `D` mới lớn hơn `n` (rep còn đang giữ): **câu chỉ có số** ("Một.", "Hai."), là dòng `{n}.` đã có trong
     `content/coach/session/lines.json`; clip `num.1`, `num.2` đã có trong gói giọng. Không thêm câu, không thêm clip.
   - `D` tăng quá 1 trong một khung: chỉ đọc số mới nhất (như trước).
   - Câu an toàn vẫn thắng: khung có câu an toàn thì không đọc số (như trước).
3. **Không đọc hai lần.** Session nhớ số lớn nhất đã đọc trong hiệp. Khi engine xác nhận các chu kỳ đang giữ mà `D` không
   tăng thì không có câu nào. Khi `D` tăng cùng lúc engine xác nhận (trường hợp thường gặp: rep thứ 3 mở hiệp) thì chỉ
   đọc số mới (kèm ngữ cảnh), các số 1 và 2 đã đọc không lặp lại.
4. **Engine huỷ không làm số tụt ngay.** `REP_CANCELLED` hạ `E` nhưng `D` giữ nguyên. Nếu người tập làm tiếp, chuỗi mới
   của engine "đuổi" lên tới `D` trong im lặng (không tăng, không đọc), rồi `D` tăng tiếp. Người tập thấy "một rep chưa
   được tính" thay vì thấy số tụt về 0 rồi đếm lại.
5. **Rút số theo "độ kiên nhẫn" của màn hình.** Khi `D > n` (đang hiện rep chưa xác nhận) mà trong `HELD_PATIENCE_MS`
   = **2800 ms** không có **dấu hiệu đang tập** nào, `D = n`. Dấu hiệu đang tập, đều lấy từ sự kiện của engine:
   - một chu kỳ vừa được giữ hoặc xác nhận (`REP_PENDING`, `REP_DONE`);
   - người tập đã xuống tới pha giữa của chu kỳ kế (`PHASE` sang pha thứ hai của `repSequence`, vd. `down`).

   Khi rút: không giọng, không chê (sửa ở ADR-0028, R18: nếu số đó đã được đọc thì HLV nói "Chưa rõ nhịp, mình đếm lại nhé."). Màn hình hiện một dòng trung tính trong `WITHDRAW_NOTE_MS` = 3000 ms ("Chưa rõ
   nhịp, mình đếm lại nhé."); session chỉ đưa dữ liệu `reps.withdrawn = { t, from, to }`, chữ nằm ở i18n của giao diện.
   Số đã đọc lùi về `D` mới, nên khi đếm lại từ 1 thì "Một." được đọc lại (số cũ đã bị rút, không phải đọc hai lần).
6. **Sau khi rút,** `D` lại tăng theo luật 1 ở sự kiện kế tiếp của engine. Nếu engine vẫn còn giữ chuỗi cũ (người tập rất
   chậm: hơn 2,8 s không tới pha giữa), bước tăng có thể lớn hơn 1. Đây là cái giá đã biết; A3 đo trên dev.
7. **Tổng kết chỉ dùng số xác nhận.** `finish()` đặt `D = n`. `summary.confirmedReps` không đổi nghĩa;
   `summary.unconfirmedReps` = số rep đang hiện mà chưa xác nhận lúc kết hiệp, để màn tổng kết nói rõ "chưa tính" thay vì
   im lặng. Mục tiêu hiệp (`reps.left`, tự kết hiệp) vẫn theo `n`.
8. **Chi tiết từng rep** (điểm, nhịp, độ sâu, danh sách kiểm, lời sửa ROM/nhịp) chỉ có khi engine đưa `REP_DONE`. Rep
   đang giữ chỉ có con số. Đường tín hiệu: rep đang giữ có vạch nét đứt và số của nó.
9. **Tuỳ chọn `showHeld`** của `SetSession` (mặc định `true`). Chế độ không có hành động vào hiệp rõ ràng (chưa có) đặt
   `false`: `D = n` như trước R15.
10. **Clip phát lại và thẻ kết quả** dựng từ rep đã xác nhận, mỗi rep ở thời điểm đếm của chính nó (`countT`), nên clip
    cũng đếm 1, 2, 3 đúng lúc từng rep xong.

### Vì sao 2800 ms

- Đo trên 48 clip dương lõi đúng góc của dev (`mp-full`, tốc độ gốc), giai đoạn mở hiệp: từ lúc số hiện tăng tới lúc
  người tập xuống tới pha giữa của chu kỳ kế: tối đa **2200 ms**; từ pha giữa tới lúc chu kỳ kế được giữ hoặc xác nhận:
  tối đa **1867 ms**. Khoảng giữa hai lần số tăng tối đa 3667 ms, nên một hạn cố định ≤ 3 s tính từ lần tăng số sẽ rút
  nhầm trên rep chậm; vì vậy cần dấu hiệu "đã xuống tới pha giữa".
- A6 đòi rút trong ≤ 3 s. Màn hình chỉ rút ở một khung, nên hạn + khoảng cách khung phải ≤ 3000 ms: ở nhịp khung thấp
  nhất được đếm (7,5 khung/s, 133 ms) 2800 + 133 = 2933 ms.
- 2800 ms chốt từ số đo của clip **dương**, trước khi đo clip âm; không chỉnh lại sau khi thấy số của clip âm.

### Cách đo (`scan-count-ux`)

- **A3:** trên mỗi clip dương, số lần `D` tăng hơn 1 giữa hai khung liên tiếp. Ngưỡng: 0 clip có bước > 1.
- **A4:** ở khung `D` lên 1 và khung `D` lên 2 có một dòng trong `transcript` với `rep` bằng đúng số đó và `t` bằng thời
  gian khung. Ngưỡng: 100% clip.
- **A5:** số lần `D` giảm trên clip dương (không tính `finish()` cuối clip). Ngưỡng: 0.
- **A6:** trên mỗi clip âm × bài (squat, push-up): số lớn nhất từng hiện; với mỗi lần hiện, hai số đo: (a) từ **lần
  tăng cuối** tới lúc về 0, (b) từ **lần hiện đầu** tới lúc về 0 (cả đợt). Ngưỡng ≤ 3 s áp cho (a) theo thiết kế (luật
  5); (b) được báo cáo nguyên trạng, vì người tập vẫn cử động như đang tập thì luật 5 gia hạn (tối đa một lần mỗi chu
  kỳ). Số còn hiện khi clip kết thúc được ghi riêng ("hết clip"). Tổng kết phải luôn 0.

## Phương án đã cân nhắc

| Phương án | Vì sao không chọn |
|---|---|
| Giữ nguyên: số lớn = `n`, số tạm chữ nhỏ bên cạnh | Chính là lỗi anh Sơn báo |
| `D = E` đúng theo engine, rút đúng lúc engine huỷ | Đo trên clip âm dev: engine huỷ sau 1,2–7,5 s, 4 lần không huỷ trước khi hết clip (A6 trượt); một clip dương (`pushup-mendeley-s016-bad-side`) có số tụt 1 → 0 rồi đếm lại (A5 trượt) |
| Sửa engine cho mở hiệp sớm hơn | Ngoài phạm vi gói W; ADR-0010 chọn ngưỡng theo rep ảo |
| Hạn cố định 3 s tính từ lần tăng số, không xét cử động | Rút nhầm trên rep chậm (khoảng giữa hai số tới 3,7 s trên dev) |
| Dùng góc khớp (`rom.angle`) để biết người tập đang xuống | Thử trên dev: tín hiệu đếm của engine khác góc hiển thị (squat chính diện dùng chiều cao hông, push-up dùng độ nâng vai), 19 lần không bắt được; `PHASE` của engine bắt đủ |

## Quyết định nhỏ đi kèm

### Gợi ý cài trên iPhone/iPad (E10)

- Safari trên iOS/iPadOS không có `beforeinstallprompt`. Sau buổi tập đầu tiên đã hoàn tất, một lần, trang hiện một gợi ý
  bằng chữ, bỏ được: "Chia sẻ → Thêm vào Màn hình chính".
- **Nhận biết bằng user-agent** (không có API nào khác): `iPhone|iPad|iPod` trong UA, hoặc UA `Macintosh` kèm
  `navigator.maxTouchPoints > 1` (iPadOS khai là máy Mac); và là Safari: UA không có `CriOS|FxiOS|EdgiOS|OPiOS` hay
  trình duyệt trong app (`FBAN|FBAV|Instagram|Line/|Zalo`). Đã cài thì không hiện: `display-mode: standalone` hoặc
  `navigator.standalone === true`.
- UA có thể sai hoặc bị đổi. Hệ quả tệ nhất: gợi ý không hiện, hoặc hiện ở nơi không có nút Chia sẻ; chỉ là một dòng chữ
  bỏ được, không ảnh hưởng việc tập. Vẫn chỉ lưu một cờ `gfe.install.v1` khi người dùng bấm.
- Test: WebKit (Playwright, thiết bị iPhone 13) trong `tests/cross.spec.ts`; WebKit trên Linux chỉ gần đúng Safari thật.

### Tư thế trên thẻ kết quả

- Thẻ R14 đóng băng avatar ở đáy rep tốt nhất; với squat trông co ro (QC-R14: "chọn khung đẹp hơn: đang đứng dậy, gần
  đỉnh"). Nay chọn khung **gần đỉnh, trên đường lên** của rep tốt nhất: khung đầu tiên sau đáy mà vai đã lấy lại
  `CARD_RISE` = 80% quãng từ đáy lên điểm cao nhất (vai đo trên toạ độ khớp đã ghi, làm mượt 3 khung). Squat: gần đứng
  thẳng, gối còn hơi gập; push-up: tay gần duỗi hết.
- Đã thử khung đứng thẳng hẳn (vai cao nhất): với squat quay nghiêng, hình thành một người đứng im, không còn ra động tác;
  vì vậy lấy 80% thay vì 100%. Vai không thấy hoặc không di chuyển (< 1% chiều cao hình) thì lấy khung cuối rep.
- Chỉ dùng toạ độ khớp đã ghi; không thêm dữ liệu nào.

## Hệ quả

- Người tập thấy và nghe "Một." ngay khi xong rep đầu. Số đang giữ có nhãn nhỏ "đang xác nhận" cạnh số lớn.
- Trên cử động không phải rep (clip âm), một số có thể hiện rồi rút trong ≤ 2,8 s kể từ dấu hiệu đang tập cuối cùng; tổng
  kết luôn 0. Trước R15 trường hợp này hiện số tạm chữ nhỏ; nay là số lớn và có thể có tiếng "Một.". Đây là đánh đổi có
  chủ ý của QC-R14 (A6).
- Người tập rất chậm (hơn 2,8 s chưa xuống tới pha giữa) có thể thấy số bị rút rồi hiện lại khi hiệp mở.
- Hiệp kết thúc khi còn rep đang giữ: các rep đó không vào tổng kết; màn tổng kết nói rõ số rep chưa tính.
- App mobile M2 dùng cùng `packages/session`, cần chuỗi i18n riêng cho dòng "đếm lại".
- `reps.provisional` bị bỏ khỏi `SessionState` (thay bằng `shown`, `held`, `withdrawn`).

## Kết quả đo

Lệnh: `yarn workspace @gfe/web-demo scan-count-ux --json` (bảng từng clip: `docs/rounds/R15-web.md` mục 4.1). Dev,
`mp-full`, tốc độ gốc; 48 clip dương lõi đúng góc; 24 clip âm × 2 bài = 48 lượt.

| Mục | Kết quả | Ngưỡng |
|---|---|---|
| A3 bước > 1 | **0/48 clip** | 0 |
| A4 câu đếm ở đúng khung số lên lần 1 và lần 2 | **48/48 clip (100%)**; mọi lần tăng sau đó cũng có câu | 100% |
| A5 số giảm trên clip dương | **0** | 0 |
| A6 tổng kết trên clip âm | **0 ở cả 48 lượt** | luôn 0 |
| A6 lượt từng hiện số > 0 | 10/48 lượt, 14 lần hiện, số lớn nhất 2 | báo cáo |
| A6 thời gian tới lúc rút, tính từ **lần tăng cuối** | 7 lần: 2,80 s; **4 lần: 5,20 / 5,47 / 5,80 / 6,10 s**; 3 lần còn hiện khi clip hết | mỗi lần ≤ 3 s: **chưa đạt ở 4/11 lần** |

- **A6 chưa đạt trọn.** Bốn lần rút chậm là bốn đoạn người trong clip vẫn cử động như đang tập sau khi số hiện: xuống tới
  pha giữa của một chu kỳ nữa (`neg-mmfit-w16-rest1` push-up, `neg-mmfit-w19-exit-stretch` push-up), hoặc làm trọn thêm một
  chu kỳ mà engine giữ thay cho chu kỳ cũ (`neg-mmfit-w19-enter-floor` squat, `neg-mmfit-w20-chair-bends` squat). Luật 5 gia
  hạn đúng như thiết kế: mỗi lần rút đến 2,80 s sau **dấu hiệu đang tập cuối cùng** (bốn mốc rút trừ 2,80 s trùng đúng
  thời điểm của một `PHASE` hoặc một `REP_PENDING` thay chuỗi trong vết sự kiện của engine).
- **Vì sao không ép về ≤ 3 s tính từ lần tăng cuối:** trên clip dương, số đang giữ chờ lần tăng kế lâu nhất 4,27 s; một hạn
  cứng 2,8 s (không xét cử động) sẽ rút nhầm số trên **8/48 clip dương** (A5 và A3 trượt). Ở mốc 2,8 s sau khi số hiện,
  `neg-mmfit-w19-enter-floor` (vừa xong thêm một chu kỳ) và `squat-mendeley-s013-bad-side` (vừa xong rep 2, engine thay
  chuỗi) cho session cùng một chuỗi sự kiện; không luật nào ở tầng session tách được hai trường hợp này.
- So với phương án "theo đúng engine" (chưa có luật 5), cùng các clip âm: rút sau 1,2–7,5 s, 4 lần không rút trước khi
  hết clip.
- Đề nghị PM chọn một trong hai: (a) chấp nhận A6 theo nghĩa "≤ 3 s kể từ dấu hiệu đang tập cuối cùng" (đúng theo thiết kế:
  2,80 s cộng một khung; test `takes an unconfirmed number back after the patience` và `waits longer while the person is
  in the next cycle`), hoặc (b) giao gói E rút ngắn thời gian engine giữ chuỗi trên
  các clip âm này; tầng session không làm được hơn mà không làm hỏng A3/A5.
