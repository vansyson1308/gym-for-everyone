# ADR-0018: Tín hiệu đếm không đổi khi bộ nhận dạng đổi trái/phải

- Trạng thái: **Đã quyết định: áp luật dừng** (R14 phần B). Không cách gộp nào đạt mọi cổng §6 trên dev; nội dung giữ
  `best`. Các mục trước "Đo" viết trước khi sửa code; "Đo" và "Quyết định" điền sau, trên dev.
- Liên quan: R12 phần D (`tools/fixtures/lostReps.ts`), R13 phần E c (`tools/fixtures/swapStudy.ts`), ADR-0004 (bộ đếm),
  ADR-0017 (dải màu: phần B đánh giá trên landmark đã sinh lại ở phần A).
- **R15-engine (QC-R14, quyết định PM 3): đường mã `sym`/`pool` đã gỡ khỏi `packages/core`** cùng test và
  `tools/fixtures/symStudy.ts`. ADR này là bản ghi; mã và công cụ đo còn trong lịch sử git (commit cuối có chúng:
  `fb29d68`). `checkExerciseDef` từ chối nội dung khai báo `side: "sym"` hoặc `pool`. `SIDE_FAULT_MIN_MS` (lỗi form theo
  một bên) giữ nguyên. `content/schema/exercise.schema.json` vẫn còn hai giá trị này trong enum: tệp đó ngoài phạm vi gói
  E, cần một round khác gỡ.
- Code: `packages/core/src/measures.ts` (`poolSides`, `AngleMeter`), `packages/core/src/exercise.ts` (`side: "sym"`,
  `pool`), `packages/core/src/formRules.ts` (lỗi form theo một bên), `content/exercises/*.json` (trường khai báo),
  `content/schema/exercise.schema.json`; chọn phương án: `tools/fixtures/symStudy.ts`.

## Bối cảnh

Trên video tối hoặc nhoè, bộ nhận dạng hay gán nhầm trái/phải: cả người bị lật nhãn, hoặc chỉ vài khớp. R12 đếm số rep
mất vì "đổi trái/phải": `blur` 22, `dark` 35 (dev, squat + push-up trên đúng setup). Nguyên nhân nằm ở bộ đo:
`SideSelector` (`side: "best"`) **nhớ** bên đang đo và chỉ đổi khi bên kia rõ hơn một khoảng. Khi nhãn bị lật, "bên
trái" mà nó đang nhớ thực chất là chân/tay kia, nên tín hiệu đếm nhảy giữa hai chi, hoặc nó đo bên bị che. R13 (E c) ước
tính một tín hiệu đối xứng sẽ không bị ảnh hưởng ở 91,8% (`dark`) và 91,1% (`blur`) số khung bị đổi bên.

## Quyết định về dạng tín hiệu (viết trước khi đo)

Với bài **đối xứng hai bên**, tín hiệu đếm là **hàm đối xứng** của hai bên và không có trạng thái "bên đang chọn":

- **Điểm thân** (vai, hông): dùng trung điểm (`mid_shoulder`, `mid_hip`). Lật nhãn không đổi trung điểm.
- **Số đo chi** (góc gối, độ cao cổ tay so với vai…): đo cả hai bên rồi gộp. Gọi v là độ thấy rõ (visibility) thấp nhất
  của các điểm của số đo ở một bên (như `minVisibility`). Ba cách gộp, đều đối xứng (đổi chỗ (giá trị, v) của hai bên
  thì kết quả không đổi) và không nhớ gì giữa các khung:
  1. **Trung bình theo trọng số v** (`weighted`): (v_T·T + v_P·P) / (v_T + v_P).
  2. **Trọng số dốc** (`steep`): trọng số v⁸, bên rõ hơn gần như quyết định (v 0,9 so với 0,6: 96% / 4%). Số mũ 8 cố
     định trước khi đo.
  3. **Chọn bên rõ hơn từng khung** (`pick`): giá trị của bên có v lớn hơn; v bằng nhau thì lấy trung bình.
  Bên nào không đo được (dưới ngưỡng thấy) thì dùng bên kia.
- Khai báo trong nội dung: số đo có `"side": "sym"` và `"pool": "<cách>"`. `checkExerciseDef` từ chối `pool` khi không có
  `side: "sym"`, và `sym` trên số đo không có điểm hai bên.

## Phạm vi (viết trước khi đo)

- Chỉ **tín hiệu đếm** (`counter.signals`) của bài đối xứng hai bên đang dùng một bên chọn (`best`):
  - squat, góc nhìn ngang: `knee` (hông–gối–cổ chân) → gộp hai bên;
  - push-up, góc nhìn ngang: `shoulderLift` (cổ tay → vai) → gộp hai bên;
  - sit-up, góc nhìn ngang: `headHip`, `hip` → gộp hai bên; `torsoRise` (nghiêng hông → vai, chỉ điểm thân) → trung điểm.
  `squat.hipHeight` (góc nhìn trước) đã dùng trung điểm; `lateral-raise.armRaise` đã dùng `mean`: không đổi.
- Bài một bên giữ nguyên: lunge (`min`), side-lunge, bài một tay. Luật form và số đo không thuộc tín hiệu đếm giữ nguyên
  cách chọn bên.
- **Lỗi form theo một bên** (luật đọc điểm hai bên trên một bên được chọn: `lineDeviation`, `angleRange` trên số đo
  `best`, `relativeOffset` có `from`/`to` hai bên) chỉ được báo khi kéo dài hơn một đợt đổi bên điển hình: thời gian tối
  thiểu của các luật đó là max(`minDurationMs`, `D_swap`). Vì engine chỉ phát `FORM_FAULT` một lần lúc lỗi bắt đầu (gói
  `packages/session` đọc cờ `announce` lúc đó, và không thuộc phạm vi R14), lỗi ngắn hơn `D_swap` không được báo và cũng
  không được tính vào rep.
  - `D_swap` (viết trước, đo sau): trên dev, các lần phát lại `dark` và `blur` (landmark đã sinh lại ở phần A), một đợt
    đổi bên là chuỗi khung liên tiếp (đã ghép với khung sạch theo thời gian) mà `isSwap` đúng; độ dài đợt = mốc khung cuối
    − mốc khung đầu + một khoảng khung. `D_swap` = trung vị độ dài đợt của hai profile gộp lại ("điển hình"), làm tròn lên
    100 ms.

## Luật chọn cách gộp (viết trước khi đo)

- Đơn vị: người tập (Mendeley `sNNN`, MM-Fit `wNN`, mỗi nguồn khác một người). Chỉ dev.
- Điểm của một cách gộp trên một nhóm người: tổng số rep mất loại "đổi trái/phải" (`lostReps.ts`, loại 2) trên `dark` +
  `blur` gộp lại.
- **Kiểm chéo bỏ một người**: với mỗi người p, chọn trên các người còn lại cách gộp có điểm thấp nhất trong các cách
  **đạt mọi cổng §6 đo được trên dev** (G1, G2, G3, G5, G6, G7, đánh giá trên các người còn lại không có ý nghĩa với cổng
  toàn bộ, nên điều kiện cổng xét trên toàn dev); hoà thì lấy số nhỏ hơn (1 < 2 < 3). Ghi lại điểm của cách được chọn
  trên p.
- Cách gộp cuối cùng: cách được chọn ở nhiều lượt nhất; hoà thì số nhỏ hơn. Báo cáo kèm điểm từng cách trên toàn dev và
  tổng điểm "bỏ một người" (rep mất trên người bị bỏ ra).
- `minAmplitude` của mỗi cách: theo luật nhiễu đang dùng (R06, R07, R09: 3 × nền nhiễu `mp-full` trên khung nghỉ của
  dev, `tools/fixtures/noise.ts`), tính lại trên tín hiệu đã gộp, vì gộp đổi tín hiệu nên đổi cả nền nhiễu
  (`withNoiseRule` trong `symStudy.ts`). Ghi thêm ở R14 sau khi sinh lại landmark ở phần A và trước lần đo ba cách:
  bản đầu của ADR chưa nói rõ điểm này, và nội dung cuối cùng phải qua test của luật nhiễu.
- Cổng chỉ đo được trên thiết bị (G4, đường ảnh): đo ở lần chạy Device cuối với cách đã chọn.
- **Luật dừng**: nếu không cách nào đạt mọi cổng thì ghi lại, dừng, giữ code cũ (`best`), không thêm luật nào khác.

## Mục tiêu (không phải cổng)

Rep mất do đổi bên: `blur` ≤ 7 (R12: 22), `dark` ≤ 11 (R12: 35). Không đạt thì phân tích phần còn lại theo loại, không
thêm luật.

## Đo

Lệnh: `yarn tsx tools/fixtures/symStudy.ts` (24 phút 38 giây). Landmark: `mp-full` dev đã sinh lại ở phần A (commit
`c5cf65e`), nội dung đã qua luật nhiễu (`a1147e5`), bản phát lại xuống cấp từ lần chạy Device 50191923916.

Rep mất theo loại (`lostReps.ts`), dev, squat + push-up trên đúng setup:

| Cách | `dark` (đổi bên) | `blur` (đổi bên) | `lowres` (đổi bên) | Đổi bên `dark` + `blur` |
|---|---|---|---|---|
| 0 `best` (code hiện tại) | 18 (4) | 20 (15) | 3 (0) | **19** |
| 1 `weighted` | 22 (5) | 25 (20) | 2 (0) | 25 |
| 2 `steep` | 18 (4) | 26 (21) | 3 (0) | 25 |
| 3 `pick` | 18 (4) | 26 (21) | 3 (0) | 25 |

`minAmplitude` theo luật nhiễu cho từng cách: `best` và `pick` không đổi; `weighted`: push-up `shoulderLift` 0,13 → 0,15,
sit-up `headHip` 18 → 17, sit-up `hip` 17 → 11, squat `knee` 24 → 21; `steep`: squat `knee` 24 → 18.

Cổng §6 đo được trên dev:

| Cách | G1 | G2 | G3 | G5 | G6 | G7 | Đạt mọi cổng |
|---|---|---|---|---|---|---|---|
| 0 `best` | ✓ 46/48 | ✓ f_min 7,5 | ✓ | ✗ 10 ô xấu hơn R13 | ✗ 44/48 | ✗ (`dark`: 3 rep ảo) | không |
| 1 `weighted` | ✓ 46/48 | ✓ f_min 5 | ✓ | ✗ 5 ô xấu hơn R13 | ✓ 45/48 | ✓ | không |
| 2 `steep` | ✓ 46/48 | ✓ f_min 7,5 | ✓ | ✗ 7 ô xấu hơn R13 | ✗ 44/48 | ✗ | không |
| 3 `pick` | ✓ 46/48 | ✓ f_min 7,5 | ✓ | ✗ 10 ô xấu hơn R13 | ✗ 44/48 | ✗ | không |

G6 là ngưỡng của prompt R14 (§6): lõi ≥ 45/48 trong lần phát lại bỏ khung thật ở mức cổng (10 khung/s), 0 rep ảo. Bản đầu
của `symStudy.ts` dùng ngưỡng của CI (G1 − 2 = 44) nên ghi ✓ cho cả bốn cách; đã sửa (`R14_G6_MIN_CORE`) và chạy lại. Các cột
khác và kết luận không đổi.

Ô G5 xấu hơn R13 là p10 lõi giảm 1–2 clip (vd. σ 0,002 · 10 · cam 30: 46 → 44) hoặc rep ảo 0 → 3 ở một số ô (ở ô
σ 0,004 · 15 · cam 15, 3 rep ảo đó nằm ở `neg-mmfit-w20-chair-bends`). Có cả ô đi theo chiều ngược lại (rep ảo 3 → 0);
cổng G5 chỉ xét ô xấu đi. Cách 0 là code hiện tại, nên phần lớn ô
G5 xấu đi đến từ landmark sinh lại ở phần A, không đến từ cách gộp. Danh sách ô đầy đủ ở round log R14.

Bỏ một người: không lượt nào có ứng viên đạt mọi cổng (cột "chọn" trống ở cả 12 lượt). Rep mất do đổi bên tập trung ở
hai người: `mendeley-s002` (`best` 18, ba cách kia 24) và `mendeley-s016` (1 ở cả bốn cách); mười người còn lại là 0.

`D_swap`: 1070 đợt đổi bên trên `dark` + `blur`, trung vị 67 ms, p90 334 ms, làm tròn lên → **100 ms**. Đây đúng là
giá trị `SIDE_FAULT_MIN_MS` đã đặt. Mọi luật form trong nội dung có `minDurationMs` ≥ 200 ms (mặc định 200; hai luật
1000 và 2000), nên max(`minDurationMs`, `D_swap`) không đổi luật nào: lỗi theo một bên vốn đã chỉ được báo khi dài hơn
một đợt đổi bên điển hình.

## Quyết định

Áp **luật dừng**: không cách gộp nào đạt mọi cổng §6 trên dev, kể cả cách 0 (code hiện tại). Vì vậy:

- Nội dung giữ `side` hiện có (`best`), không khai báo `sym` hay `pool` ở bài nào. Hành vi của app không đổi.
- Không thêm luật nào khác để cứu G5 hay G7.
- Phần engine đọc `side: "sym"` và `pool` (`poolSides`, `checkExerciseDef`, schema) được giữ, có test, nhưng không bài
  nào dùng. `symStudy.ts` cần nó để đo lại ba cách. QC có thể yêu cầu gỡ nếu coi đó là thêm luật.
- `SIDE_FAULT_MIN_MS` = `D_swap` = 100 ms giữ nguyên. Với nội dung hiện tại nó không đổi hành vi (xem "Đo").

Ngay cả khi bỏ điều kiện cổng, cách 0 vẫn có ít rep mất do đổi bên nhất (19 so với 25). Trên landmark đã sửa dải màu,
gộp đối xứng làm `blur` xấu đi ở `mendeley-s002` (squat, góc nghiêng): bên khuất có visibility khá nhưng toạ độ kém, và
gộp kéo tín hiệu về phía bên đó. Đây là lý do bản đề bài đưa ra cách 2 và 3, nhưng hai cách đó cũng không tốt hơn.

Mục tiêu (không phải cổng) với cách 0: `dark` 4 ≤ 11 (đạt), `blur` 15 > 7 (không đạt). Phân tích theo loại ở round log
R14; không thêm luật.

## Hệ quả

Hệ quả dưới đây là của đề xuất ban đầu; vì đã áp luật dừng, chúng **không** có hiệu lực trong app ở R14.

- Tín hiệu đếm của squat/push-up/sit-up góc nhìn ngang không còn phụ thuộc nhãn trái/phải; một đợt lật cả người không
  đổi tín hiệu. Lật một phần (chỉ vài khớp) vẫn có thể ảnh hưởng.
- Gộp hai bên khi bên xa bị che: cách `weighted` kéo tín hiệu về phía bên bị che nhiều hơn hai cách kia; số liệu dev quyết
  định.
