# ADR-0018: Tín hiệu đếm không đổi khi bộ nhận dạng đổi trái/phải

- Trạng thái: **Đề xuất** (R14 phần B). Viết trước khi sửa code; mục "Đo" và "Quyết định" điền sau, trên dev.
- Liên quan: R12 phần D (`tools/fixtures/lostReps.ts`), R13 phần E c (`tools/fixtures/swapStudy.ts`), ADR-0004 (bộ đếm),
  ADR-0017 (dải màu: phần B đánh giá trên landmark đã sinh lại ở phần A).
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

(điền sau: bảng ba cách gộp, các lượt bỏ một người, `D_swap`)

## Quyết định

(điền sau, theo đúng luật trên)

## Hệ quả

- Tín hiệu đếm của squat/push-up/sit-up góc nhìn ngang không còn phụ thuộc nhãn trái/phải; một đợt lật cả người không
  đổi tín hiệu. Lật một phần (chỉ vài khớp) vẫn có thể ảnh hưởng.
- Gộp hai bên khi bên xa bị che: cách `weighted` kéo tín hiệu về phía bên bị che nhiều hơn hai cách kia; số liệu dev quyết
  định.
