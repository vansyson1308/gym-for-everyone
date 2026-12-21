# Bài gối một chân: squat một chân và bước xuống bục (R16)

Quyết định: `docs/adr/0025-knee-exercises.md`. Tài liệu này nói app đo gì, không đo gì, dựa vào bằng chứng nào, và hai clip
demo lấy từ đâu.

## Hai bài

| id | Tên | Góc máy chính (số đo) | Góc máy phụ | Dụng cụ |
|---|---|---|---|---|
| `single-leg-squat` | Squat một chân | trước mặt (FPPA) | ngang người (gập gối) | không, hoặc bục |
| `step-down` | Bước xuống bục | ngang người (gập gối) | trước mặt (FPPA) | bục / bậc cầu thang (`step`) |

Cả hai nằm trong danh mục **`beta`** ("Thử nghiệm", R16 lần 2): có trong thư viện bài của app native (sau 22 bài v1, có
nhãn "Thử nghiệm" và câu về độ tin cậy của số đo) và trong bản demo web (Tập thử, Chấm video, có nhãn "Thử nghiệm").

**Chân trụ** là chân chịu lực. Hai bài tìm chân trụ theo hai luật khác nhau (ADR-0025):

- **Squat một chân** (bổ sung R16 lần 2): bàn chân trụ đặt cố định nên cổ chân gần như đứng yên trên ảnh; chân tự do thì
  đi theo hông hoặc nhấc lên. App coi chân trụ là chân có cổ chân di chuyển ít hơn (theo chiều dọc), khi hai chân chênh
  nhau quá 5 % chiều dài chân. Không dùng "cổ chân cao hơn" ở bài này, vì tư thế bắt đầu của nó nhấc chân tự do khỏi sàn.
- **Bước xuống bục** (bổ sung R16 lần 3): bàn chân trụ ở trên bục, chân tự do hạ xuống dưới mép bục, nên ở mỗi khung chân
  trụ là chân có **cổ chân cao hơn** trên ảnh, và gối trụ là **gối cao hơn** (chân tự do duỗi thẳng từ hông, đùi trụ gập).
  Luật dùng vị trí, không dùng nhãn trái / phải, vì nhìn ngang bộ nhận dạng hay đổi nhãn hai chân cho nhau (trên clip demo
  khoảng 25 lần trong 140 khung); luật "cổ chân di chuyển ít nhất" theo nhãn làm bài này đếm 0/3 ở lần 2. Bảng ghi chân
  trụ là "chân trên bục" (demo web) / "cổ chân cao hơn" (`knee.ts`), không ghi trái / phải.

**Đếm rep:** dùng lại bộ đếm v2. Tín hiệu là chiều cao trung điểm hông so với cổ chân trụ (tỉ lệ so với lúc đứng nghỉ), ở
cả hai góc máy:

- squat một chân: điểm `stance_ankle`, chân trụ xác định từng khung bằng biên độ dọc của cổ chân trong 1 giây vừa qua; khi
  chưa xác định được (đầu hiệp, hai chân đứng yên) thì dùng cổ chân thấp hơn;
- bước xuống bục: điểm `high_ankle`, cổ chân cao hơn, lấy trên **khung thô** (trước bộ làm mượt theo nhãn của engine, vốn
  trộn hai cổ chân khi nhãn đổi chỗ), cần cả hai cổ chân thấy được, rồi làm mượt bằng bộ lọc One Euro cùng tham số của
  engine.

Không có luật form nào: chưa có ngưỡng lỗi được kiểm chứng cho hai bài này trên camera 2D, nên app không trừ điểm, không
nói lời sửa, không đánh rep "thiếu biên độ".

## App đo gì (mỗi rep app đếm, chỉ chân trụ)

| Số đo | Góc máy | Định nghĩa |
|---|---|---|
| Chân trụ | cả hai | squat một chân: chân có cổ chân di chuyển ít hơn trong rep (chênh > 5 % chiều dài chân, hai cổ chân thấy được ở ít nhất nửa số khung); bước xuống bục: ở mỗi khung, chuỗi cổ chân cao hơn – gối cao hơn – hông ghép với gối đó (tổng khoảng cách nhỏ nhất), cần đủ hai cổ chân, hai gối, hai hông; chọn trên toạ độ thô rồi mới làm mượt |
| FPPA lớn nhất của chân trụ | trước | 180° − góc hông – gối – cổ chân trên ảnh; + khi gối nằm phía trong đường hông → cổ chân (gối đổ vào trong), − khi ra ngoài; giữ dấu của giá trị lớn nhất |
| Gập gối lớn nhất của chân trụ | ngang | 180° − góc hông – gối – cổ chân; 0° = chân thẳng |
| Nghiêng thân ở đáy | cả hai | góc đoạn trung điểm hông → trung điểm vai so với phương đứng, ở khung hông thấp nhất |

Chân tự do không được báo. Không còn cột "chênh FPPA trái – phải".

Điều kiện của FPPA (các quy trình FPPA đặt camera vuông góc với mặt phẳng trán và đo ở độ sâu vừa phải):

- Chỉ cho bài chịu lực một chân, chỉ từ góc trước. Squat hai chân không có FPPA.
- **Camera thẳng trước mặt:** góc xoay của hông so với camera, ước lượng từ chênh độ sâu z của hai hông (MediaPipe) trên
  các khung đứng ngoài rep (cần ≥ 5 khung), phải ≤ **8°**. Không đạt: "Camera chưa thẳng trước mặt nên không đo góc lệch
  gối". Không có z hoặc thiếu khung: "Chưa kiểm tra được camera có thẳng trước mặt hay không nên không đo góc lệch gối".
  Lý do 8°: ở độ sâu giới hạn dưới đây, camera xoay θ làm gập gối hiện thành độ lệch giả ≈ atan(tan 37° · sin θ) +
  atan(tan 20° · sin θ), 8,9° ở θ = 8° (dưới MDC 9,2°).
- **Độ sâu vừa phải:** rep nào có khung đùi trụ chiếu ngắn hơn **0,80** lần đùi lúc đứng (đùi nghiêng quá ~37°, gập gối
  quá khoảng 50–60°) thì không báo FPPA của rep đó: "Rep này xuống sâu hơn mức đo được góc lệch gối (đùi chĩa vào
  camera)". Rep vẫn được đếm. Luật cũ vẫn giữ: khung có đùi chiếu ngắn hơn nửa đùi lúc đứng bị bỏ.
- Không xác định được chân trụ (squat một chân): "Không xác định được chân trụ ở rep này nên không đo gối" (cả FPPA và gập
  gối). Bước xuống bục: rep không có khung nào đủ sáu khớp thì "Không thấy rõ gối chân trụ ở rep này".

Chung: khớp có độ tin cậy (visibility) dưới 0,3 coi như không thấy; số đo không có thì ghi "—" kèm lý do, không ghi 0;
toạ độ được làm mượt bằng trung bình trượt ±80 ms (tương đương lọc 6 Hz cho động tác chậm), không trễ pha.

## Tổng kết hiệp trong demo web

Theo thứ tự: lời nhắc **an toàn** (vịn tường hoặc ghế; đau tăng, sưng, kẹt gối thì dừng) → bảng số đo mỗi rep (chân trụ,
số đo của chân trụ) và dòng trung bình → lý do khi một số đo không có (góc máy, camera chưa thẳng, rep quá sâu, không xác
định được chân trụ) → "thay đổi dưới khoảng 9° giữa các lần đo nằm trong sai số đo
(MDC 9,2°)" → số đã công bố làm bối cảnh, có trích dẫn (chỉ ở squat một chân nhìn trước, chỉ Herrington 2014, và chỉ
khi bộ tập có FPPA; R17) → câu miễn trừ.

## Lời nhắc an toàn trước khi tập (R17)

Hai bài thử nghiệm có một lời nhắc an toàn trước khi tập, lấy từ `content/coach/session/start-safety.json` (một nguồn cho
app và web; `validate:content` bắt buộc mọi bài `beta` phải có):

- Squat một chân: "Đứng cạnh tường hoặc ghế chắc để vịn. Gối đau thì dừng lại."
- Bước xuống bục: "Dùng bục thấp, đứng cạnh tường hoặc ghế chắc để vịn. Gối đau thì dừng lại."

App hiện lời nhắc trên màn chọn bài (trước nút bắt đầu). Web hiện ở màn chọn bài, màn đặt máy và màn kiểm tra tư thế
trước hiệp; huấn luyện viên nói câu này ở mức ưu tiên an toàn khi bắt đầu (clip `safety.start.<id>.<n>`, mỗi câu một
clip, không bị bỏ). Tắt tiếng hoặc giao diện tiếng Anh: chỉ hiện chữ.

Không có: nhãn "nguy cơ", chẩn đoán, lời khuyên y tế, "độ sâu đúng", ngưỡng bất đối xứng, điểm tốt/xấu theo FPPA.

## Bằng chứng

Nguồn đầy đủ trong ADR-0025 (bảng "Bằng chứng") và trong `docs/KNEE_EXERCISE.md` của athletics-tracking (D-053).

- Góc máy quyết định số đo: ước lượng tư thế đo gập gối (mặt phẳng dọc) tương quan tốt với 3D (r = 0,68–0,94) nhưng góc
  gối mặt phẳng trán thì kém (r = 0,20) ở squat một chân ([Haberkamp 2022](https://doi.org/10.2139/ssrn.4118107)).
  MediaPipe lệch tuyệt đối ~19° nhưng thay đổi trong cùng người thì khớp
  ([Asaeda 2024](https://doi.org/10.1016/j.heliyon.2024.e36338)).
- Sai số đo lặp lại FPPA 2D: SDD 7,5–8,9° ([Munro 2012](https://doi.org/10.1123/JSR.21.1.7)), MDC 9,2° ở bài bước
  xuống ngang, và FPPA không tương quan với đau hay chức năng gối
  ([Mansfield 2022](https://doi.org/10.1016/j.knee.2022.04.010)).
- Gập gối 2D khi tập sai trung bình 9,3–21,9° tuỳ model ([Rode 2025](https://doi.org/10.1038/s41598-025-22626-7));
  không có "độ sâu đúng" được kiểm chứng ([Iizuka 2026](https://doi.org/10.3389/fspor.2026.1831625)).
- Số công bố chỉ để tham khảo (squat một chân): nam tân binh, FPPA ≥ 4,81° đi kèm đau gối trước về sau
  ([Nakagawa 2020](https://doi.org/10.1016/j.ptsp.2020.05.011)); nữ không đau 8,4 ± 5,1°, đau gối trước 16,8 ± 5,4°
  ([Herrington 2014](https://doi.org/10.1016/j.knee.2013.11.011)). Mỗi nghiên cứu có cách đo riêng, nên app không so số
  của người tập với các số này. Từ R17, báo cáo gối trong app/web **không hiện** ngưỡng Nakagawa 2020 (đặt cạnh số của
  người tập thì đọc như một lời cảnh báo nguy cơ); số đó chỉ còn là nền tảng trong tài liệu này. Dòng tham khảo
  Herrington 2014 chỉ hiện khi bộ tập thật sự có FPPA (không hiện khi FPPA bị giữ lại).
- FPPA là góc chiếu, không đo được xoay 3D của gối ([Willson 2008](https://doi.org/10.2519/jospt.2008.2706)).

## Ghi công

- Thiết kế số đo theo repo [athletics-tracking](https://github.com/vansyson1308/athletics-tracking) (MIT, quyết định
  D-053), viết lại bằng TypeScript trong `packages/core/src/knee.ts`; ghi trong `NOTICE` và `docs/ASSET_LICENSES.md`.
- Hai clip demo của DVIDS, **public domain** (tác phẩm của nhân viên chính phủ Mỹ trong công vụ, trang ghi "PUBLIC
  DOMAIN"), của **Capt. Matthew Holfinger, U.S. Marine Corps Training and Education Command**:
  - [Dumbbell Single Leg Squat](https://www.dvidshub.net/video/548723/dumbbell-single-leg-squat) →
    `fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json` (nhìn trước);
  - [Dumbbell Single Leg Step-Down](https://www.dvidshub.net/video/551038/dumbbell-single-leg-step-down) →
    `fixtures/step-down/step-down-dvids-551038.landmarks.json` (nhìn ngang).

  Repo chỉ có toạ độ khớp (điểm mặt chi tiết = 0), không có video hay ảnh. Split `demo`: không dùng để tinh chỉnh hay
  nghiệm thu. Nhãn rep do PM gắn (R16): squat một chân **4**, bước xuống bục **3** ("PM đếm trên video DVIDS và quỹ đạo
  hông thô"). Kết quả đo: `docs/rounds/R16-knee.md`, mục "Lần 2" và "Lần 3".

## Chạy lại

```bash
# trên runner GitHub (sandbox của builder không vào được dvidshub.net): Actions → knee-demo → Run workflow
yarn tsx tools/fixtures/knee.ts fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json single-leg-squat \
  --labels fixtures/single-leg-squat/single-leg-squat-dvids-548723.labels.json
yarn tsx tools/fixtures/knee.ts fixtures/step-down/step-down-dvids-551038.landmarks.json step-down \
  --labels fixtures/step-down/step-down-dvids-551038.labels.json
```

`knee.ts` in kết quả kiểm tra camera, bảng số đo mỗi rep (chân trụ, số đo hoặc lý do không báo, tỉ lệ đùi chiếu nhỏ
nhất), dòng so với nhãn, rồi vết dọc thô của trung điểm hông ở 5 Hz (để đếm rep độc lập với app). Workflow `knee-demo` chạy
cùng lệnh trên hai fixture đã commit (bước "Knee analysis of the committed fixtures"), rồi tải lại video và trích lại
landmark trên runner.
