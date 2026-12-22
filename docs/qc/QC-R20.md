# QC-R20 — Nhìn cơ: phản hồi người dùng, nghiên cứu, và việc giao cho round R20 (PM, 22/12/2026)

File này viết và commit **trước** khi builder viết dòng code nào của R20. Ngưỡng trong mục 5 là giao kèo: builder không đổi
ngưỡng; nếu ngưỡng sai thì ghi vào round log, PM quyết.

## 1. Phản hồi nhận được

> "Làm như này thì nhìn cơ kiểu gì, tập gym thì phải nhìn cơ nó hoạt động, để xem khi tập thì nó tác động vào nhóm cơ nào."

Người tập muốn **thấy** nhóm cơ nào đang làm việc, ngay lúc tập. Bản demo hiện chỉ có khung xương, avatar khối và số đếm.

## 2. Hiện trạng trong repo (`main` @ `272ef35`)

- Đã có trong đặc tả, **chưa có trong sản phẩm**: `docs/VIRTUAL_BODY.md` ("Tô cơ", "Bản đồ cơ"), M4-3, M4-4, M5-4.
- Mỗi bài trong `content/exercises/*.json` có `muscles {primary, secondary}` (45 bài, 18 tên nhóm cơ), nhưng **không code nào
  đọc trường này** (chỉ có kiểu dữ liệu ở `packages/core/src/exercise.ts`) và **0 bài có nguồn** cho phần cơ.
- Dữ liệu cơ hiện có chỗ lệch với số đo (mục 3.1): squat ghi mông là cơ chính; plank ghi mông là cơ phụ; push-up thiếu cơ răng
  trước; 11 bài ghi "core" là một khối, không vẽ được lên bản đồ.
- `packages/avatar` vẽ 9 loại khối (đầu, cổ, thân, cánh tay, cẳng tay, bàn tay, đùi, cẳng chân, bàn chân); màu theo nghĩa chỉ có
  `attention` và `danger` cho lỗi form. `packages/session` đã phát ra pha chuyển động (`top`, `lowering`, `bottom`, `lifting`,
  `hold`) và tiến độ ROM.

Kết luận: chức năng **chưa có**. R20 kéo phần "tô cơ" và "bản đồ cơ" của M4 lên làm trước, cho bản web và cho lõi dùng chung.

## 3. Nghiên cứu (PM làm ngày 22/12/2026)

Nguồn: một lượt tìm sâu Undermind về số đo điện cơ (248 bài, báo cáo tại
https://app.undermind.ai/projects/c71dae3b-353e-42df-b651-2f867f7a8f8e?path=/EMG%20muscle%20activation%20in%20bodyweight%20home%20exercises )
và tìm trên PubMed/PMC/trang tạp chí cho hai câu hỏi còn lại (tài khoản Undermind hết lượt miễn phí sau lượt đầu, nên hai câu
hỏi đó **không** phải kết quả Undermind).

### 3.1 Bài nào dùng cơ nào: có số đo, nhưng rời rạc

Quy ước phổ biến trong các bài tổng quan (Kowalski 2021, Ebert 2017, Krause Neto 2020): điện cơ chuẩn hoá theo co cơ tối đa
(%MVIC) chia 4 mức: **thấp 0–20, vừa 21–40, cao 41–60, rất cao > 60**. Đây là cách mô tả, không phải bằng chứng về hiệu quả tập;
số của hai cơ khác nhau không so trực tiếp thành lực được; số có thể vượt 100.

| Bài (biến thể đã đo) | Số đo %MVIC | Nguồn |
|---|---|---|
| Squat không tạ, tới đùi ngang | rộng ngoài 55, rộng trong 52, thẳng đùi 26, đùi sau 15–19, **mông lớn 14**, dựng sống 40, thẳng bụng 9 | Khaiyat 2018 (12 nữ) |
| Lunge trước | rộng trong 61, rộng ngoài 59, mông lớn 40, thẳng đùi 32, đùi sau 12–21; mông nhỡ ~21 | Khaiyat 2018; Moore 2020 |
| Cầu mông hai chân | mông lớn 45, dựng sống 23, đùi sau 19–22, đùi trước < 5; mông nhỡ ~19 | Khaiyat 2018; Moore 2020 |
| Gập bụng (sit-up) | thẳng bụng 37, thẳng đùi 19, dựng sống 17 | Khaiyat 2018 |
| Nâng hai chân | thẳng bụng 43, thẳng đùi 27 | Khaiyat 2018 |
| Plank trước | chéo bụng ngoài 47, thẳng bụng 43, mông nhỡ 27, **mông lớn 9** | Ekstrom 2007 (*) |
| Plank nghiêng | mông nhỡ 74, chéo bụng ngoài 69, thẳng bụng 34, mông lớn 21 | Ekstrom 2007 (*) |
| Chống đẩy chuẩn | ngực lớn, tam đầu, **răng trước: cao**; thang giữa/dưới: vừa; thang trên: thấp. Một nghiên cứu: ngực 64, delta trước 59, tam đầu 74 | Kowalski 2021 (30 nghiên cứu); Snarr 2013 |

(*) Số của Ekstrom 2007 PM lấy qua báo cáo Undermind, chưa tự mở bảng gốc; builder đối chiếu bảng gốc trước khi đưa vào content.

Điều rút ra:

1. **Cơ "chính/phụ" phải theo số đo, không theo thói quen phòng tập.** Squat không tạ là bài của đùi trước; mông lớn chỉ ở mức
   thấp. Muốn mông làm nhiều thì phải là bài một chân, cầu mông, step-up (Macadam 2019: bài không tạ duỗi hông trung bình
   30–33 %MVIC, cao nhất squat tựa tường một chân 86).
2. **Chỗ chưa có số đo thì nói là chưa có.** Báo cáo không tìm được bảng nhiều cơ cho nhón gót, chống đẩy sau ghế (dip), đẩy vai,
   nâng tạ ngang, cuốn tay tạ nhẹ, sumo squat, wall-sit.
3. **Theo pha chuyển động: bằng chứng mỏng.** Chống đẩy: lúc đẩy lên điện cơ cao hơn lúc hạ ở cả 12 cơ đo (Marcolin 2015, không
   chuẩn hoá %MVIC). Squat không tạ: đùi trước lúc đứng lên tăng theo độ sâu, bề rộng chân không đổi gì (Denning 2019, tóm tắt hội
   nghị). Vì vậy đường cong theo pha trong app là **mô hình**, phải ghi rõ là mô hình.
4. **Chưa có số đo điện cơ** cho: võng/chổng hông khi plank, góc khuỷu tay riêng lẻ, gối vượt mũi chân, độ ngả thân khi squat không
   tạ. App không được trình bày các điều này như sự thật về kích hoạt cơ.

### 3.2 Điện thoại có "đo" được cơ từ camera không

| Hướng | Thực tế | Quyết định |
|---|---|---|
| Học máy đoán điện cơ từ video (Muscles in Action, ICCV 2023) | 10 người, 15 bài, chỉ 8 cơ (nhị đầu, xô, đùi trước, đùi sau, hai bên) | Không dùng: thiếu ngực, bụng, mông, tam đầu; không khái quát |
| Dữ liệu mô phỏng (Muscles in Time, NeurIPS 2024) | 227 người, 402 bó cơ, **mô phỏng OpenSim**, không phải số đo | Không dùng ở R20; có thể là nguồn kiểm chứng sau |
| OpenCap (PLOS Comput Biol 2023) | Cần ≥ 2 iPhone, tính trên máy chủ: động học ~2 phút, lực cơ ~35 phút cho một lượt squat; sai số góc 4,5°, mô-men 1,2 % trọng lượng × chiều cao | Không dùng: trái luật 5 (khung hình không rời máy) và không thời gian thực |
| **Tĩnh học theo đoạn thân thể** (khối lượng từng đoạn theo de Leva 1996, vị trí khớp từ camera) | Tính ngay trên máy, vài phép nhân mỗi khung. PM thử mô hình thân cứng: chống đẩy chuẩn ra 71 % (trên) và 79 % (dưới) trọng lượng dồn lên tay; số đo đã công bố 65–69 % và 70–75 % | **Dùng**, cho góc quay ngang, và gọi đúng tên là "tải ước tính" |

Số đo để kiểm mô hình tĩnh học: chống đẩy chuẩn, tay đỡ 67,0 % (nam) / 65,1 % (nữ) trọng lượng ở vị trí trên và 74,6 % / 70,3 %
ở vị trí dưới; chống đẩy quỳ gối 52,5 / 51,5 % và 60,1 / 56,6 % (Mier 2014, 37 người); Suprak 2011 (28 nam): vị trí dưới cũng
nặng hơn vị trí trên. Squat: giữ ống chân đứng thẳng (thân ngả nhiều hơn) làm mô-men gối giảm 150 → 117 N·m và mô-men hông tăng 28 → 303 N·m
(Fry 2003, squat tạ đòn): đây là **cơ học khớp**, không phải điện cơ.

### 3.3 Nhìn và nghĩ vào cơ có ích không

- Tập trung vào cơ đích làm điện cơ của cơ đó tăng khi tải nhẹ và tốc độ có kiểm soát: chống đẩy, nghĩ vào ngực → ngực +9 % (d 0,60;
  Calatayud 2017); đẩy ngực: có tác dụng tới 60 % 1RM, mất ở 80 % (Calatayud 2016); mất khi làm bùng nổ (Calatayud 2018).
- 8 tuần, người chưa tập: nhóm tập trung vào cơ tăng độ dày cơ gập khuỷu 12,4 % so với 6,9 %; đùi trước không khác (Schoenfeld 2018).
- Ngược lại, chú ý ra ngoài cho sức mạnh tức thời tốt hơn (SMD 0,34; Grgic 2021) và sức bền cơ tốt hơn (d 0,58; Grgic 2022).

Hệ quả thiết kế: bài của app là tải nhẹ, nhịp chậm, đúng vùng mà nhìn/nghĩ vào cơ có tác dụng. Nhưng **không** thêm lời nhắc bằng
giọng kiểu "siết cơ X" giữa hiệp ở R20: nó cạnh tranh với lời nhắc an toàn và có thể làm giảm số rep. R20 chỉ làm phần **nhìn**.

## 4. Quyết định của PM

1. Làm tính năng **"Nhìn cơ"** ngay, trên nhánh `m4-muscle-view`, cho bản web (`apps/web-demo`) và các gói dùng chung
   (`content`, `packages/core`, `packages/avatar`, `packages/session`). App mobile dùng lại đúng các gói này ở M4.
2. Ba lớp, trung thực theo mức bằng chứng:
   - **Lớp A — bài này dùng cơ nào** (bằng chứng điện cơ, có nguồn).
   - **Lớp B — cơ sáng theo nhịp tập** (mô hình theo pha, ghi rõ là mô hình).
   - **Lớp C — tải ước tính theo tư thế của chính bạn** (tĩnh học, chỉ ở góc quay ngang, chỉ bật khi qua kiểm chứng).
3. **Hình cơ tự vẽ**, cùng phong cách avatar. Không chép đa giác SVG của `react-native-body-highlighter` và các bản fork: giấy phép
   là MIT nhưng nguồn gốc hình vẽ cơ thể trong đó không kiểm chứng được. Được đọc để tham khảo cách tổ chức dữ liệu.
4. Câu chữ cố định, không được làm mạnh lên: *"Ước tính theo các nghiên cứu đo điện cơ trên người khác và theo tư thế của bạn.
   Không phải số đo cơ của bạn."* Không lời khuyên y tế, không hứa kết quả (luật 6).
5. Engine đếm rep **không đổi**. Mọi cổng G1–G7 và `scan-count-ux` phải ra đúng số của `main`.
6. Builder không đọc, không liệt kê `data/holdout-*`, không chạy `holdout.yml`. Mọi phép đo của R20 dùng fixture dev.

## 5. Function và tiêu chí đo được (MV)

Thứ tự làm: MV-1 → MV-2 → MV-4 → MV-5 → MV-3. MV-3 là lát cuối; nếu không đạt thì **không bật trên giao diện**, round vẫn có thể
được nhận với MV-1, 2, 4, 5, 6 và số đo thật của MV-3 trong round log.

### MV-1 Bảng bằng chứng cơ (content, có kiểm tra tự động)

- Bảng nhóm cơ hiển thị (id, tên vi/en, mặt trước hay sau, gồm những cơ giải phẫu nào). "core" phải tách thành bụng, chéo bụng,
  lưng dưới theo từng bài. Thêm nhóm còn thiếu mà số đo cho thấy ở mức cao (vd. cơ răng trước ở chống đẩy). Lý do chọn ghi ở ADR.
- Mỗi cặp (bài, nhóm cơ) có: khoảng %MVIC, **mức 1–4** theo ngưỡng mục 3.1, biến thể đã đo, **hạng bằng chứng** (A: tổng quan hệ
  thống hoặc ≥ 2 nghiên cứu; B: 1 nghiên cứu; C: chưa có số đo, theo giải phẫu), và nguồn.
- 6 bài lõi phải có hạng A hoặc B cho mọi cơ được tô: `squat`, `pushup`, `plank`, `lunge`, `situp`, `glute-bridge`.
  39 bài còn lại được ở hạng C và phải hiển thị khác đi (xem MV-4).

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-1a | `yarn validate:content` kiểm: mọi mục hạng A/B có ≥ 1 nguồn với DOI hoặc PMID; mức tính lại từ %MVIC khớp mức ghi; mục hạng C không có mức số | 0 vi phạm trên 45 bài |
| MV-1b | 6 bài lõi: mọi cơ được tô có hạng A hoặc B | 6/6 bài |
| MV-1c | Round log có bảng: từng con số → nguồn, bảng/trang trong nguồn. PM sẽ đối chiếu 100 % số của 6 bài lõi | sai 0 số |
| MV-1d | Cơ nào nguồn đo ở mức cao/rất cao cho bài đó thì phải có trên bản đồ; cơ ở mức thấp không được gắn nhãn "chính" | 0 ngoại lệ |
| MV-1e | Nguồn đăng ký trong `docs/ASSET_LICENSES.md` (chỉ ghi số và trích dẫn, không chép bảng hay hình của bài báo) | đủ |

### MV-2 Mức hoạt động theo thời gian (TS thuần, `packages/core`)

Hàm thuần: vào là bài tập + pha + tiến độ ROM (+ trạng thái giữ tư thế), ra là số 0..1 cho từng nhóm cơ. Đo bằng một script mới
trong `tools/fixtures/` chạy landmark dev qua engine thật.

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-2a | Giá trị trong [0, 1]; 3 lần chạy cho kết quả giống hệt | 100 % |
| MV-2b | Trên mọi rep được đếm của các clip lõi dev: đỉnh của cơ mức cao nhất rơi vào từ đầu pha `bottom` đến giữa pha `lifting` (bài chỉ có 2 pha: từ nửa sau pha hạ đến nửa đầu pha nâng) | ≥ 95 % số rep |
| MV-2c | Cùng tập rep đó: giá trị ở pha `top` ≤ 30 % đỉnh của rep | ≥ 95 % số rep |
| MV-2d | Không nhấp nháy: thay đổi giữa hai khung liền nhau ở 30 khung/giây, kể cả ba bản suy giảm blur, dark, lowres | p99 ≤ 0,10 |
| MV-2e | Clip âm dev (55 clip không tập bài đó): số khung có bất kỳ cơ nào > 0,5 | ≤ 2 % số khung |
| MV-2f | Bài giữ tư thế (plank): trong đoạn giữ có nhãn, cơ mức cao nhất ≥ 0,6; sau khi hết giữ, xuống < 0,2 | ≥ 90 % số khung; trong ≤ 1,0 s |
| MV-2g | Chi phí mỗi khung trên Node; coverage `packages/core` | ≤ 0,05 ms; ≥ 80 % |

### MV-3 Tải ước tính theo tư thế (TS thuần, chỉ góc quay ngang)

Tĩnh học theo đoạn thân thể (de Leva 1996), dùng vị trí khớp thật của người tập. Hai số đọc được:
chống đẩy: **"tay đang đỡ khoảng N % trọng lượng cơ thể"**; squat: **thanh cân bằng tải gối ↔ hông**.

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-3a | Tư thế chuẩn dựng bằng số (chống đẩy chuẩn): tải lên tay ở vị trí trên / dưới | 60–74 % / 66–80 %, dưới > trên |
| MV-3b | Clip chống đẩy quay ngang của dev: tải ở đáy > tải ở đỉnh | ≥ 90 % số rep |
| MV-3c | Cùng các clip đó: trung vị tải ở đỉnh / ở đáy | 55–78 % / 62–85 % |
| MV-3d | Squat dựng bằng số, cùng góc gối: thân ngả 20° → 50° thì chỉ số hông tăng đơn điệu và chỉ số gối giảm đơn điệu | 100 % bước |
| MV-3e | Clip squat quay ngang của dev: chỉ số gối ở đáy > ở đỉnh | ≥ 95 % số rep |
| MV-3f | Góc quay không phải ngang, hoặc khớp cần dùng không đủ độ tin cậy: không hiện số nào | 0 lần hiện sai |

Nhãn trên giao diện phải là "tải ước tính" hoặc "tải lên khớp", không dùng chữ "kích hoạt cơ" cho lớp này (mục 3.1 điểm 4).
Không tinh chỉnh hằng số để vừa ngưỡng: hằng số lấy từ nguồn, ghi nguồn. Nếu không đạt: báo số thật, không bật.

### MV-4 Hiển thị (web demo; danh sách vẽ dùng chung cho app)

- **Trước khi tập và trong màn thông tin bài:** bản đồ cơ trước/sau tự vẽ; mức 1–4 theo độ đậm; tên tiếng Việt; một câu vì sao;
  hạng C vẽ bằng nét gạch và ghi "chưa có số đo". Có đường tới trang Nguồn.
- **Trong lúc tập:** các mảng cơ trên avatar sáng theo MV-2; có chú giải; công tắc "Nhìn cơ" (mặc định bật, nhớ lựa chọn trên máy).
- Màu lỗi form luôn thắng: `danger` > `attention` > cơ.

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-4a | Vẽ được bản đồ cơ cho mọi bài trong content, không lỗi | 45/45 |
| MV-4b | Hai mức liền nhau khác độ sáng L* (đo bằng script, giao diện sáng và tối) | ΔL* ≥ 12 |
| MV-4c | Mức 3 và 4 so với màu thân avatar: tương phản | ≥ 3 : 1 |
| MV-4d | Màu cơ cách màu `attention` và `danger` về sắc độ; MV-4b vẫn đạt khi giả lập mù màu đỏ và lục | ≥ 60°; đạt |
| MV-4e | Khung có lỗi form: phần thân bị lỗi mang màu lỗi, không mang màu cơ | 100 % khung trong test |
| MV-4f | `prefers-reduced-motion`: không nhấp nháy theo nhịp, chỉ tô mức tĩnh | có test |
| MV-4g | Thời gian dựng danh sách vẽ + tô mỗi khung so với `main`, cùng máy CI | p95 tăng ≤ 1,0 ms; avatar vẫn ≥ 30 khung/giây |
| MV-4h | Câu trung thực ở mục 4.4 có mặt nguyên văn (vi) và bản dịch (en); không chuỗi nào viết cứng trong màn hình | có test |
| MV-4i | Ảnh trưng bày từ landmark dev trong `docs/showcase/`: 6 bài lõi × (bản đồ cơ, một khung ở đáy rep); không hình người thật; mỗi file ≤ 5 MB | 12 ảnh |
| MV-4j | Test mạng hiện có vẫn đạt: không yêu cầu nào đi ra ngoài sau khi tải trang | 0 yêu cầu |

### MV-5 Sau mỗi hiệp: "Cơ đã làm việc"

Điểm của một nhóm cơ = tổng (mức hoạt động × thời gian) trong hiệp, từ MV-2. Hiện bản đồ cơ của hiệp và 3 nhóm đứng đầu.

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-5a | Tổng tỉ lệ các nhóm | 100 % ± 0,5 |
| MV-5b | Hiệp chỉ có squat: ngực, tay sau | 0 % |
| MV-5c | Phát lại cùng dữ liệu 3 lần | giống hệt |
| MV-5d | Hiệp 0 rep hợp lệ: không hiện bảng cơ, không chia cho 0 | có test |

### MV-6 Không làm hỏng cái đang đúng

| # | Tiêu chí | Ngưỡng |
|---|---|---|
| MV-6a | `eval.ts --detector mp-full --gates` và `--g6`: G1 46/48, 0 rep ảo; G2 f_min 7,5; G3 5/5; G5, G6 đạt | bằng `main` |
| MV-6b | `scan-count-ux`: A3 0, A4 48/48, A5 0, A6 ≤ 9/48, 0 lần rút số im lặng | không kém `main` |
| MV-6c | `device-smoke`, `device-replay` trên commit cuối (luật 13): 46/48 clip lõi, 0/55 rep ảo, G7 đạt | xanh |
| MV-6d | `git diff main -- packages/core/src/counter.ts packages/core/src/checkExercise.ts` | 0 dòng |

## 6. Ngoài phạm vi R20

Lời nhắc bằng giọng về cơ (M3); bản đồ cơ theo tuần (M5-4); avatar Skia trong app mobile, xoay 360°, motion clip (M4-1…M4-3 phần
còn lại); thẻ chia sẻ; mô hình học máy đoán điện cơ; mọi thay đổi engine đếm rep.

## 7. Việc của anh Sơn sau khi R20 được nhận (không cần cài gì)

1. Mở bản demo, làm 5 lần squat và 5 lần chống đẩy: nhìn 2 giây có biết cơ nào đang làm không.
2. Duyệt tên nhóm cơ tiếng Việt và các câu "vì sao" (builder gửi danh sách trong round log).

## 8. Nguồn

- Khaiyat, Norris 2018, J Phys Ther Sci 30:642–648. https://doi.org/10.1589/jpts.30.642
- Ekstrom, Donatelli, Carp 2007, J Orthop Sports Phys Ther 37:754–762. https://doi.org/10.2519/jospt.2007.2471
- Kowalski và cs. 2021, Shoulder & Elbow. https://doi.org/10.1177/17585732211019373
- Snarr, Esco 2013, J Hum Kinet 39:75–83 (21 người). https://doi.org/10.2478/hukin-2013-0070
- Oliva-Lozano, Muyor 2020, Int J Environ Res Public Health 17:4306. https://doi.org/10.3390/ijerph17124306
- Macadam, Feser 2019, Int J Sports Phys Ther 14:14–31. https://doi.org/10.26603/IJSPT20190014
- Moore, Semciw, Pizzari 2020, Int J Sports Phys Ther 15:856–881. https://doi.org/10.26603/ijspt20200856
- Ebert và cs. 2017, J Sport Rehabil 26:418–436. https://doi.org/10.1123/jsr.2016-0088
- Krause Neto và cs. 2020, J Sports Sci Med 19:195–203. https://pubmed.ncbi.nlm.nih.gov/32132843/
- Marcolin và cs. 2015, J Athl Train 50:1126–1132. https://doi.org/10.4085/1062-6050-50.9.09
- Denning và cs. 2019, Med Sci Sports Exerc (tóm tắt hội nghị). https://doi.org/10.1249/01.mss.0000560606.63778.58
- Youdas và cs. 2010, J Strength Cond Res 24:3352–3362. https://doi.org/10.1519/JSC.0b013e3181cc23b0
- Cogley và cs. 2005, J Strength Cond Res 19:628–633. https://doi.org/10.1519/15094.1
- Chiquier, Vondrick 2023, Muscles in Action, ICCV. https://arxiv.org/abs/2212.02978
- Schneider và cs. 2024, Muscles in Time, NeurIPS. https://arxiv.org/abs/2411.00128
- Uhlrich và cs. 2023, OpenCap, PLOS Comput Biol 19:e1011462. https://doi.org/10.1371/journal.pcbi.1011462
- de Leva 1996, J Biomech 29:1223–1230. https://doi.org/10.1016/0021-9290(95)00178-6
- Suprak và cs. 2011, J Strength Cond Res 25:497–503. https://pubmed.ncbi.nlm.nih.gov/20179649
- Mier, Amasay, Capehart, Garner 2014, Int J Exerc Sci 7(2):161–168. https://digitalcommons.wku.edu/ijes/vol7/iss2/7
- Fry, Smith, Schilling 2003, J Strength Cond Res 17:629–633. https://pubmed.ncbi.nlm.nih.gov/14636100/
- Calatayud và cs. 2016, Eur J Appl Physiol 116:527–533. https://pubmed.ncbi.nlm.nih.gov/26700744/
- Calatayud và cs. 2017, Eur J Appl Physiol 117:1445–1452. https://pubmed.ncbi.nlm.nih.gov/28500415/
- Calatayud và cs. 2018, J Sports Sci 36:1162–1166. https://pubmed.ncbi.nlm.nih.gov/28795879/
- Schoenfeld và cs. 2018, Eur J Sport Sci 18:705–712. https://pubmed.ncbi.nlm.nih.gov/29533715/
- Grgic, Mikulic, Mikulic 2021, Sports 9:153. https://doi.org/10.3390/sports9110153
- Grgic, Mikulic 2022, Int J Environ Res Public Health 19:89. https://pmc.ncbi.nlm.nih.gov/articles/PMC8751186
