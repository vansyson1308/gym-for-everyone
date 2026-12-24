# ADR-0031: Mô hình "Nhìn cơ" — bằng chứng điện cơ, nhịp tập và tải theo tư thế

- Trạng thái: **đề xuất, đã cài ở R20** (chờ QC nghiệm thu theo `docs/qc/QC-R20.md` mục 5).
- Liên quan: ADR-0004 (tín hiệu đếm), ADR-0011 (đơn vị cơ thể), ADR-0014 (avatar tự vẽ), `docs/VIRTUAL_BODY.md`.
- Code: `content/muscles/*.json`; `packages/core/src/muscles/` (`evidence.ts`, `activation.ts`, `work.ts`, `load.ts`);
  `packages/avatar/src/muscles.ts`; `apps/web-demo/src/components/Muscles.tsx`; công cụ `yarn muscles:fixtures`,
  `yarn loads:fixtures`, `tools/design/muscleColors.ts`.

## Bối cảnh

Người tập muốn thấy cơ nào đang làm việc. Camera **không đo được** hoạt động cơ. App chỉ có ba thứ thật: số điện cơ người khác đã đo
trong phòng thí nghiệm, chuyển động của người tập, và vị trí khớp. Ba thứ đó cho ba lớp có mức bằng chứng khác nhau, nên phải tách và
gọi đúng tên.

## Quyết định

Câu trên giao diện, giữ nguyên văn: *"Mức của từng cơ lấy từ các nghiên cứu đo điện cơ trên người khác. App chỉ biết lúc nào bạn đang
chuyển động. Không phải số đo cơ của bạn."* Tiếng Anh: *"Muscle levels come from studies that measured other people. The app only knows when
you are moving. They are not a measurement of your muscles."* Chủ sản phẩm duyệt hai câu này ngày 25/12/2026 (R23). Câu trước đó (QC-R20
mục 4.4) có đoạn "và theo tư thế của bạn", là nói quá: mức của từng cơ không đổi theo tư thế (QC-R21 mục 6.3).

### Lớp A — bài này dùng cơ nào (bằng chứng)

- Mỗi số ghi nguồn, bảng/trang, biến thể đã đo, số người. Mức của một nhóm = dải của **trung bình có trọng số theo số người** của trung
  bình từng nghiên cứu: ≤ 20 → 1 (thấp), 21–40 → 2 (vừa), 41–60 → 3 (cao), > 60 → 4 (rất cao), làm tròn tới số nguyên. Số gộp của một tổng
  quan hệ thống thì đứng một mình, không trộn lại với nghiên cứu lẻ.
- Hạng bằng chứng: **A** = có số gộp hoặc ≥ 2 nghiên cứu; **B** = 1 nghiên cứu; **C** = chưa có số đo (vẽ nét gạch, ghi "chưa có số đo",
  không có mức và không có %).
- Vai: `main`, `support`, `idle`. Trình kiểm nội dung bắt: mức 1 không được là cơ chính; cơ chính ≥ 2 và không kém nhóm cao nhất quá một
  mức; số ≥ 41 không được ghi `idle`; 6 bài lõi không có hạng C.
- Không gộp biến thể có tạ, mặt không vững hay quỳ gối vào bài thường; không tính hai lần cùng một nhóm người.

### Lớp B — cơ sáng theo nhịp tập (mô hình)

Bằng chứng theo pha mỏng (QC-R20 mục 3.1 điểm 3), nên đây là **mô hình**, không phải số đo:

- `drive` 0..1 theo tiến độ biên độ của chính tín hiệu mà bộ đếm dùng; pha nhường (đi xuống theo trọng lực) thấp hơn pha đẩy.
- Bài giữ tư thế: 1 khi đang giữ, tắt trong ≤ 1 s sau khi thôi.
- Trước khi engine xác nhận hiệp thì nhân 0,4; giới hạn tốc độ đổi để không nhấp nháy.
- Màu trên avatar = `drive` × mức. "Cơ đã làm việc" của hiệp = tỉ lệ của tổng `drive` × mức × thời gian.
- Lớp này chỉ **đọc** engine. `counter.ts` và `checkExercise.ts` không đổi dòng nào.

### Lớp C — tải ước tính theo tư thế (tĩnh học)

- Khối lượng và trọng tâm đoạn: de Leva 1996, trung bình của số nam và số nữ vì app không hỏi giới tính. Số chép từ dữ liệu mở của BMC
  (CC BY 4.0) vì chưa mở được bài gốc; còn phải đối chiếu.
- Chống đẩy: đòn bẩy giữa mũi chân và lòng bàn tay → "tay đang đỡ khoảng N % trọng lượng cơ thể". Squat: mô-men của phần thân phía trên
  gối và hông → thanh cân bằng gối ↔ hông, không hiện số.
- Giả thiết: hai bên như nhau, chuyển động chậm (chỉ trọng lực), đầu đặt ở mũi (app bỏ điểm tai theo luật 4), điện thoại dựng thẳng khi
  squat.
- Chỉ hiện khi **đủ cả**: góc quay đã chốt là ngang (`ViewMonitor`, như lúc đếm), tư thế qua cổng, mọi khớp cần dùng có độ tin cậy ≥ 0,5,
  không quỳ gối, và engine đã đếm ít nhất một rep của hiệp.
- Gọi là "tải ước tính", "tải lên khớp". Không dùng chữ "kích hoạt cơ" cho lớp này.

### Hình và màu

Hình cơ tự vẽ: mỗi đoạn thân là một khối trụ, mảng cơ là một khoảng dọc trục và một khoảng góc quanh trục, chiếu theo hướng người. Không
chép đa giác của thư viện nào. Bốn mức cùng một sắc tím, càng cao càng đậm. Phần thân đang có lỗi form thì mang màu lỗi và bỏ mọi mảng cơ
chạm vào nó: `danger` > `attention` > cơ.

## Bảng nhóm cơ

| Khoá | Tiếng Việt | Mặt |
|---|---|---|
| `quadriceps` | Đùi trước | trước |
| `hip-flexors` | Cơ gập hông | trước |
| `adductors` | Đùi trong | trước |
| `abdominals` | Bụng | trước |
| `obliques` | Bụng bên | trước |
| `serratus` | Cơ răng trước | trước |
| `chest` | Ngực | trước |
| `shoulders` | Vai | trước, sau |
| `biceps` | Tay trước | trước |
| `triceps` | Tay sau | sau |
| `neck` | Cổ | trước, sau |
| `upper-back` | Lưng trên | sau |
| `lats` | Xô | sau |
| `lower-back` | Lưng dưới | sau |
| `glutes` | Mông | sau |
| `hip-abductors` | Mông bên | trước, sau |
| `hamstrings` | Đùi sau | sau |
| `calves` | Bắp chân | sau |

"Lưng trên" gồm cả cơ thang và cơ trám, vì các nghiên cứu tách thang trên/giữa/dưới còn mảng vẽ thì không. Thẳng đùi thuộc nhóm đùi trước;
ở gập bụng và nâng chân nó được đọc như cơ gập hông.

## Phương án đã loại (QC-R20 mục 3.2)

| Phương án | Vì sao không |
|---|---|
| Học máy đoán điện cơ từ video (Muscles in Action, ICCV 2023) | 10 người, 8 cơ; thiếu ngực, bụng, mông, tam đầu; không khái quát |
| Dữ liệu mô phỏng (Muscles in Time, NeurIPS 2024) | Mô phỏng OpenSim, không phải số đo; để dành làm nguồn kiểm chứng |
| OpenCap (2023) | ≥ 2 iPhone và máy chủ: trái luật 5, không thời gian thực |
| Hình cơ của `react-native-body-highlighter` và bản fork | Giấy phép MIT nhưng nguồn gốc hình không kiểm chứng được |
| Gán cơ chính/phụ theo thói quen phòng tập | Trái số đo: squat không tạ thì mông ở mức thấp |
| Lời nhắc bằng giọng "siết cơ X" | Cạnh tranh với lời an toàn (QC-R20 mục 3.3) |

## Kết quả của lớp C và hai chỗ đã sửa sau lần đo đầu

Hằng số (khối lượng, trọng tâm, ngưỡng tin cậy) không đổi từ trước lần đo đầu. Lần đo đầu đạt 3a, 3b, 3c, 3d, 3e và **trượt 3f** (343 khung
hiện sai). Ba luật được sửa vì sai về nghĩa:

1. **Góc quay:** đọc ước lượng từng khung → đọc góc đã chốt. *(R22: lần chốt đầu cần 1 giây thay vì 2; sau đó vẫn 2 giây.)*
2. **Quỳ gối:** "gối thấp hơn cổ chân" → "gối thấp hơn nửa độ cao cổ chân". Chống bằng mũi chân thì cổ chân cao bằng chiều dài bàn chân, nên ở
   đáy rep gối vốn có thể thấp hơn. Số ½ được chọn **sau khi đã thấy** dữ liệu dev; nó chỉ quyết định có hiện hay không, không vào phép
   tính tải.
3. **Người đi ngang qua:** quay ngang thật nhưng không tập → chỉ hiện trong hiệp đã đếm được rep.

Công cụ đo cũng sửa cách lấy "đỉnh rep": một phần năm trên của biên độ chính rep đó, thay cho "tiến độ < 0,2" (nhiều người không đứng thẳng
hết nên không có khung nào). Số đo đầy đủ ở `docs/rounds/R20.md`.

## Hệ quả

- Thêm hay sửa bài thì phải có dòng trong `content/muscles/exercises.json`; CI chặn nếu thiếu, nếu mức không khớp số đo.
- App mobile (M4) dùng lại nguyên `content`, `packages/core`, `packages/avatar`.
- Mức là mức **điện cơ**, không phải hiệu quả tập; số của hai cơ khác nhau không so thành lực được.
- Người mang dáng người khác trung bình, đeo ba lô, hay chống đẩy quỳ gối: lớp C sai hoặc im lặng. Quỳ gối thì im lặng.
