# Round R15-engine — M1, gói E của QC-R14 (rep ảo và ca khó của engine) — 18/12/2026

Người làm: sub-agent builder gói E. Nhánh `m1-mvp-engine` từ `m1-mvp` @ `fb29d68`. PM/QC đo lại; builder không tự chấm.

## 1. Mục tiêu round

Theo QC-R14 (gói E) và `docs/MVP_CHECKLIST.md`:

1. B2 + B3: rep squat ảo trên người đứng cúi gập khi landmark tối hoặc nhiễu. Chẩn đoán từng khung, ADR viết trước khi
   sửa engine, ít nhất hai ứng viên, luật chọn và luật dừng viết trước.
2. C1: 10 khung/s đạt ≥ 45/48 nếu cùng họ cơ chế giải thích hai clip squat sai; không thì báo chẩn đoán và dừng.
3. A1 (mở rộng): chỉ sửa việc huỷ mở hiệp khi có luật chung; không thì báo chẩn đoán.
4. Gỡ đường mã `sym`/`pool` khỏi `packages/core` (quyết định PM 3).

Phạm vi được sửa: `packages/core`, `content/exercises`, `tools/fixtures`, `docs/adr`, `docs/rounds`, `docs/TESTING.md`.

## 2. Đã làm

| Commit | Nội dung |
|---|---|
| `ca2e45f` | ADR-0021, phần viết trước khi sửa engine: nguyên nhân đo được, ba ứng viên, luật đặt ngưỡng, luật chọn, luật dừng |
| `68fcefe` | Gỡ `side: "sym"` / `pool` (`measures.ts`, `exercise.ts`, `checkExercise.ts`), test của nó và `tools/fixtures/symStudy.ts`; `checkExerciseDef` từ chối nội dung còn khai báo hai trường này; test lỗi form một bên giữ lại (`sideFaults.test.ts`); ADR-0018 ghi chú |
| `c2f91a1`, `269d0ec` | Commit nghiên cứu: ba ứng viên sau một tuỳ chọn chỉ để đo, công cụ `startStudy.ts` (phân bố, LOSO, điều kiện chọn, mọi cổng, bảng quét) |
| `e5887e1` | Ứng viên B vào engine; hai ứng viên thua và tuỳ chọn đo rời `packages/core`; 18 test mới (`startRise.test.ts`) |
| `15fc7a1` | ADR-0021: kết quả, quyết định, hai giới hạn; `docs/TESTING.md` |

Thay đổi hành vi duy nhất của engine: với họ `standingUpright` (squat, lunge, lateral-raise), một chu kỳ chỉ được giữ làm
bằng chứng mở hiệp nếu trong lúc nghỉ ở đỉnh, vai cao hơn hông ít nhất 0,55 lần chiều dài thân của người tập
(`POSTURE_V2.standingStartMinRise`). Hiệp đã mở thì không kiểm tra. `REP_PENDING` / `REP_CANCELLED` và số tạm giữ nguyên
nghĩa. Không sửa `content/exercises`, không sửa fixture, không sửa gì ngoài phạm vi.

## 3. Trạng thái tiêu chí (builder tự báo, PM đo lại)

| ID | Tiêu chí | Trước | Sau | Lệnh hoặc nguồn |
|---|---|---|---|---|
| B2 | Clip âm khi tối, mờ, phân giải thấp: 0 rep ảo | `dark` 3 | **0 / 0 / 0** (tại máy, landmark của Device run 50208014469); lần chạy Device của commit cuối: xem PR | `yarn tsx tools/fixtures/degrade.ts <replay-fixtures> --g7` |
| B3 | Ô cổng G5: 0 rep ảo | 3 ở một ô | **0 ở cả 6 ô cổng** (và 6 ô chỉ báo cáo) | `yarn eval:fixtures --detector mp-full --gates` |
| C1 | G6 10 khung/s ≥ 45/48 | 44/48 | **44/48, không đổi** (khác họ nguyên nhân, mục 4.4) | `yarn eval:fixtures --g6` |
| A1 | G1 lõi | 46/48 | 46/48, cùng hai clip sai | `--gates` |
| B1 | Clip âm sạch | 0 | 0 | `--gates` |
| C3 | G2 f_min ≤ 7,5 | 7,5 | 7,5 | `--gates` |
| D1 | Precision lỗi push-up ≥ 80% | 94% | 94% (10 khung/s: 95%) | `--gates` |
| — | Lõi đúng ở `dark` / `blur` / `lowres` | 41 / 40 / 43 | 41 / 40 / 43 | `degrade.ts` |
| — | G4 tất định | — | hai lần chạy cùng đầu vào cho cùng sự kiện (test); bảng của B in ở commit nghiên cứu và ở commit cuối trùng nhau | `startRise.test.ts`, `startStudy.ts` |

## 4. Số liệu đo được

Dữ liệu: fixture dev đã commit; `replay-fixtures`, `device-replay`, `web-detector` của Device run 50208014469 (để trong
`.cache/`, không commit). Số "trước" tái lập tại máy trước khi sửa: `dark` 41, `blur` 40, `lowres` 43, G1 46/48, G6 44/48,
trùng báo cáo của run.

### 4.1 Nguyên nhân B2 và B3

`neg-mmfit-w20-chair-bends`: người **đứng**, cúi gập ở hông thao tác trên ghế.

- Cổng tư thế `standingUpright` chấp nhận thân nghiêng tới 60°. Bản sạch: lúc cúi thân nghiêng 65–76°, cổng trượt hơn 3 s
  (21,3–24,7 s), chu kỳ đang dở bị bỏ.
- Bản `dark`: độ nghiêng đo được thấp hơn vài độ và mất người từng đoạn ngắn, cổng chỉ trượt 0,6–1,5 s rồi mở lại (23,0 s,
  24,7 s). Góc gối của chân bị ghế che dao động 134–179° thành ba chu kỳ (20,47–22,70 s biên độ 73°; 23,00–25,17 s 46°;
  27,17–28,33 s 25°), bằng chứng 1,71 sau hai chu kỳ rồi ≥ 2: hiệp mở, đếm lùi 3 rep.
- Ô nhiễu σ 0,004 · camera 15, L 59 · seed 3: cùng cơ chế, ba chu kỳ 1,47–6,00 s, 7,60–11,00 s, 11,33–13,07 s.
- Khác squat thật: ở "đỉnh" các chu kỳ này thân vẫn gập 47–58°; ở đỉnh rep đầu hiệp thật trên dev, thân nghiêng tối đa 24°.

### 4.2 Ba ứng viên, luật chọn, kết quả (chi tiết: ADR-0021)

| Ứng viên | Ngưỡng theo luật | LOSO: lượt mất | Rep ảo (sạch, 3 hồ sơ, 6 ô G5 × 10 seed) | Lõi sạch / dark / blur / lowres | Kết luận |
|---|---|---|---|---|---|
| tắt | — | — | `dark` 3; G5 3 | 46 / 41 / 40 / 43 | |
| C: rời từ đứng yên 0,5 s | — | 864 | 0 | 2 / 3 / 2 / 3 | loại |
| A: thân nghiêng ở đỉnh ≤ θ | 30° | **45** (bỏ `mendeley-s003`: θ = 20°) | 0 | 46 / 41 / 40 / 43 | loại theo luật LOSO |
| B: vai cao hơn hông ≥ u thân | 0,55 | **0** | 0 | 46 / 41 / 40 / 43 | **chọn** |

- LOSO: 12 người, 930 lượt (894 đúng khi tắt). B: ngưỡng 0,55 ở 11 lần bỏ, 0,60 ở một lần; 0 lượt mất, 0 lượt thêm.
- Lề của B: phía hiệp thật min(D) 0,68 → 0,13; phía rep ảo `dark` 0,54 và 0,53 → **0,01–0,02**; ô nhiễu 0,47 và 0,46 → 0,08.
- Lề của A ở 30°: phía hiệp thật 24,0° → 6,0°; phía rep ảo 47,3° → 17,3°.
- A và B bật: mọi cổng dev giống nhau (G1 46/48, f_min 7,5, G3 94%, G5 đạt 12/12 ô, G6 44/48, G7 đạt).

### 4.3 Hai giới hạn của B (đo được)

1. **Chỉ chặn người cúi từ khoảng 57°.** Thân mô phỏng, đứng thẳng 3 s rồi cúi cố định, gối nhún 6 lần:

   | Thân nghiêng | 45° | 50° | 55° | 58° |
   |---|---|---|---|---|
   | tắt | 6 | 6 | 6 | 6 |
   | B (0,55) | 6 | 6 | 6 | 0 |
   | A (30°), commit nghiên cứu | 0 | 0 | 0 | 0 |
   | A (45°), commit nghiên cứu, tham khảo | 6 | 0 | 0 | 0 |

   B đóng B2/B3 trên dev với lề mỏng. Nó không phải lời giải chung cho dải 45–57°.
2. **Dùng đơn vị thân của ADR-0011 (cửa sổ 10 s).** Đứng gần ×1,3 trong 4 s rồi xa ×0,65 và squat ngay: 6 rep → đếm 3, số
   đầu trễ 7,8 s. Đi lùi liên tục từ ×2,5 trong 2 s, chờ 1 s rồi squat: 8/8, không trễ (test).

### 4.4 C1: hai clip squat sai ở 10 khung/s — khác họ, dừng theo đề bài

Fixture `mp-full-g6-10`. Cả hai do **gai một khung của tín hiệu đếm**; ở 10 khung/s bộ làm mượt One Euro không hạ được gai
(ở 30 khung/s cùng gai chỉ còn 118°).

- `squat-mendeley-s001-good-side` 18 → 19: ở 25,33 s, đáy rep 15, cổ chân nhảy một khung (y 0,72 thay vì 0,79); gối đọc 180°
  giữa hai khung 75° và 143°. Bộ đếm coi là đã về đỉnh: chu kỳ kết thúc sớm (24,60–25,33 s), chu kỳ mới 25,33–26,33 s →
  thừa 1 rep.
- `squat-mendeley-s002-good-side` 14 → 12: ở 11,73 s một khung gối 171° (đỉnh thật khoảng 159°), mức nghỉ chốt ở 171°. Rep 6
  đo nông (131°, lúc bộ nhận dạng đổi bên) nên không về đủ 65% quãng đường (cần khoảng 157°, tín hiệu dừng sát mức đó,
  hụt dưới 1°). Rep 7 nối vào cùng chu kỳ, kết thúc ở
  15,20 s với hông lệch 0,52 thân > `maxHipDrift` 0,5 → bị coi là bước chân, bỏ; hiệp nghỉ quá 4 s nên đóng, mở lại sau.
- Hai clip còn lại là push-up s016 (mục 4.5). Cơ chế tư thế bắt đầu không chạm tới bốn clip này: G6 giữ 44/48.

### 4.5 A1: huỷ mở hiệp ở rep đầu nông — không có luật chung, không sửa

- `pushup-mendeley-s016-bad-side` 17 → 15: rep 2 có biên độ 0,11 (vai 0,469 → 0,417), dưới `minAmplitude` 0,13 nên không
  thành chu kỳ. Rep 1 (0,17) được giữ một mình, hết hạn sau 2 s (`REP_CANCELLED` ở 3,33 s). Muốn đúng phải hạ
  `minAmplitude`, mà giá trị đó do luật nhiễu quyết định.
- `pushup-mendeley-s016-good-side` 16 → 15: rep 1 rời từ mức nghỉ 0,37 trong khi các rep sau nghỉ ở 0,46–0,48 (tay chưa
  duỗi hết khi clip bắt đầu). Theo luật R09 "chu kỳ bắt đầu giữa chừng không tính", nó không nối được chuỗi.
- `pushup-mendeley-s004-bad-side` `dark` 7 → 0: nhiễu đo trong phiên 0,04 (sạch 0,01) làm độ rõ thấp; rep chậm 2–3 s, nghỉ
  2 s. Chuỗi 3 chu kỳ đạt bằng chứng 1,89 < 2 rồi hết hạn ở 13,57 s; chuỗi sau đứt vì biên độ 0,18 so với 0,38. Sửa là
  chọn lại tham số ADR-0010, ngoài round này.

### 4.6 Phát hiện ngoài đề bài: tư thế bắt đầu của ADR-0011 mất rep đầu sau khi người tập lùi ra xa

Trên code **trước** round này (không do thay đổi của round): squat góc trước, thân mô phỏng, gần ×1,3 trong 4 s rồi xa ×0,65
và tập ngay, 6 rep → **đếm 2**, số đầu hiện ở 15,9 s thay vì 8,3 s. Tỉ lệ tư thế bắt đầu đọc 0,50 (ngưỡng 0,60) cho tới
khi các mẫu "gần" rời cửa sổ 10 s của `BodyUnits`. Push-up dùng cùng cơ chế. Đi lùi liên tục từ ×2,5 trong 2 s: 8/8, số đầu
trễ tới 1,1 s. Chưa sửa: ngoài đề bài và là cơ chế thứ ba.

## 5. CI

Chạy sau khi push; kết quả của commit cuối nằm ở PR (bình luận của builder) và trong báo cáo gửi PM. Round log không sửa sau
khi push để commit cuối không đổi.

Tại máy trên commit `15fc7a1`: `yarn typecheck` sạch; `yarn lint` 0 lỗi (16 cảnh báo, không cái nào trong `packages/core` hay `tools/fixtures`); `yarn test`
93 bộ, 1397 test đạt; `yarn validate:content` hợp lệ.

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có.

## 7. Quyết định & ADR mới

- **ADR-0021** (`docs/adr/0021-set-start-pose.md`): chọn B theo luật viết trước; A và C bị loại; hai giới hạn của B ghi rõ.
- ADR-0018: ghi chú đường mã `sym`/`pool` đã gỡ.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

1. **B đủ để đóng B2/B3 trên dev nhưng mỏng** (mục 4.3). Nếu holdout có clip âm người cúi 45–57°, B không chặn. Câu hỏi cho
   PM: có thay B bằng cơ chế A với ngưỡng định nghĩa (không suy từ p99) không? Số liệu tham khảo ở ADR-0021: A ở 30°, 35°,
   40°, 45° đều 0 lượt mất và 0 rep ảo trên dev. Round này không làm vì ngưỡng như vậy được chọn sau khi đã thấy số.
2. **Lần chạy Device có thể cho số khác** nếu clip `dark` được cắt lại trên CPU khác (R14 mục 4.8): lề 0,01–0,02 của B không
   che được một bộ landmark khác.
3. `content/schema/exercise.schema.json` vẫn liệt kê `sym` và `pool` (ngoài phạm vi gói E). `checkExerciseDef` đã từ chối
   hai giá trị này nên `validate:content` vẫn bắt được.
4. `tools/fixtures/g5-r13.json` và trường `g5Cells` của `gatesReport.ts` không còn ai đọc sau khi gỡ `symStudy.ts`; giữ
   nguyên, chờ PM quyết.
5. Giới hạn của `BodyUnits` (mục 4.6) ảnh hưởng push-up và squat góc trước đang phát hành.

## 9. License mới đăng ký

Không có. Không tải video. Không đọc nhánh `data/holdout-*` hay dữ liệu cấm.

## 10. Đề xuất round tiếp theo

1. PM quyết câu hỏi 1 (giữ B, hay thay bằng A với ngưỡng định nghĩa và kiểm trên holdout).
2. C1: lọc gai một khung của tín hiệu đếm trước bộ đếm (một mẫu lệch khỏi cả hai mẫu kề theo cùng hướng), ADR riêng, đo
   lại G2 vì rep nông và nhanh ở 7,5–10 khung/s có thể bị ảnh hưởng.
3. `BodyUnits` theo kịp khi người tập đổi khoảng cách (mục 4.6), ADR riêng.

## 11. Dọn dẹp

Không còn tiến trình nền. Đã xoá artifact tải về và tệp tạm trong `.cache/` (giữ `.cache/models`). Worktree
`/home/claude/wt/engine` giữ lại theo đề bài.

Branch: `m1-mvp-engine` · PR nháp vào `m1-mvp` · Commit mã cuối: `e5887e1`
