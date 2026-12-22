# Thiết kế giao diện — màn hình tập (bắt đầu M2-0)

Viết ở R12 **trước khi** code giao diện demo web (`apps/web-demo`). App mobile M2 theo cùng tài liệu này và dùng cùng
trạng thái `packages/session` (ADR-0012). Token màu, cỡ chữ, khoảng cách ở `packages/tokens` (mở rộng từ
`example/src/theme.ts`; giá trị gốc giữ nguyên, có test so khớp).

## 1. Nguyên tắc

1. **Đọc được từ 2–3 m.** Người tập đặt điện thoại trên sàn hoặc kệ rồi lùi ra. Mọi thông tin cần trong lúc tập phải
   đọc được ở khoảng cách đó:
   - **Một con số khổng lồ**: số rep đã xác nhận (hoặc giây đã giữ). Chiều cao chữ số ≥ 22% chiều cao vùng nhìn trên
     điện thoại dọc (≈ 200 px CSS ở 915 px; tối thiểu 120 px CSS ở 640 px). Ở 2,5 m, chữ cao 3 cm trên màn hình 6,5"
     tương đương cỡ chữ biển báo đọc thoải mái.
   - **Một thông điệp tại một thời điểm**: chỉ một dòng lời HLV hoặc một lời sửa ở vùng thông điệp; lời an toàn thay
     ngay mọi thứ khác.
   - **Màu và hình mang nghĩa**, không dựa vào chữ nhỏ (bảng 2). Chữ nhỏ chỉ để đọc lại lúc nghỉ hoặc ở gần.
2. **Mỗi số có đơn vị**: rep, giây, %, °, khung/s, cm. Số **ước lượng** có "≈" đứng trước (đơn vị thật theo chiều
   cao, ADR-0012 mục 7).
3. **Số tạm khác số xác nhận** (ADR-0011): số tạm vẽ viền nét đứt, màu `textMuted`, nhỏ hơn (40% số chính), có nhãn
   "đang xác nhận"; không bao giờ được đọc thành tiếng. Số xác nhận: đặc, màu `text`.
4. **Tiếng Việt mặc định**, có tiếng Anh (nút đổi ngôn ngữ). Số thập phân dùng dấu phẩy trong tiếng Việt (`0,9 giây`).
5. **Bố cục**: điện thoại dọc (412×915 CSS là chuẩn chụp), màn nhỏ 360×640, máy tính 1440×900. Không chữ hay nút nào
   chồng lên nhau ở cả ba cỡ (kiểm bằng test Playwright đo hộp bao). Vùng chạm ≥ 44×44 px.
6. **Chuyển động**: tôn trọng `prefers-reduced-motion` — tắt hiệu ứng nhảy số, chuyển cảnh chỉ đổi ngay.
7. **Tương phản**: chữ thường ≥ 4,5:1, chữ lớn và biểu tượng ≥ 3:1 trên nền (WCAG 2.1 AA). Bảng 2 ghi tỉ lệ đã tính.
8. **Không hình người thật**: chỉ khung xương (màu theo app: xương `#00E676` khi đúng tư thế, `#FF9800` khi chưa),
   avatar tự vẽ và giao diện.

## 2. Ba trạng thái ý nghĩa

| Trạng thái | Màu (token) | Hình | Dùng cho | Tương phản trên `background` `#0B1220` |
| --- | --- | --- | --- | --- |
| Ổn | `ok` `#10B981` | hình tròn, dấu ✓ | rep hợp lệ, mục kiểm đạt, tư thế đúng | 7,38:1 |
| Chú ý | `attention` `#F59E0B` | tam giác, dấu ! | lời sửa `warn`, đang chậm lại, kiểm tra trước khi tập chưa đạt, chế độ hẹn giờ | 8,72:1 |
| Nguy hiểm | `danger` `#F87171` | bát giác (biển dừng), dấu ✕ | lời an toàn (`danger`) | 6,77:1 |

Thông tin trung tính: `text` `#F8FAFC` (17,89:1), `textMuted` `#A5B4CC` (8,92:1), điểm nhấn thông tin `info` `#60A5FA`
(7,36:1). Tỉ lệ tính theo công thức độ chói tương đối của WCAG 2.1 (test `packages/tokens`); trên `surface` `#141E33` các màu
vẫn ≥ 6:1. Chữ trên nút màu dùng màu `background` (≥ 6,77:1).

**Màu cơ (R20, ADR-0031)** không phải trạng thái, nên có một sắc riêng (tím) cách `attention` và `danger` ≥ 60° sắc độ. Bốn mức, càng cao càng
đậm: `muscleLevels` `#B88BF6`, `#9255E7`, `#6322BF`, `#37106E` (biến `--c-muscle-1…4`). Hai mức liền nhau cách nhau ≥ 12 L*, kể cả khi giả
lập mù màu đỏ và lục; mức 3 và 4 tương phản ≥ 3:1 với màu thân avatar (kiểm bằng `tools/design/muscleColors.ts` và test). Chưa có số đo: nét
gạch, không tô mức. Màu lỗi luôn thắng: `danger` > `attention` > cơ.

## 3. Màn hình tập (từ trên xuống, điện thoại dọc)

1. **Thanh trên**: tên bài, mục tiêu ("Mục tiêu 10 rep"), huy hiệu khung/s thật ("24 khung/s"), nút thoát.
2. **Vùng hình**: khung xương trên nền tối (xem thử, chấm video) hoặc trên hình camera (tập thử; hình không rời máy).
3. **Số lớn**: số rep đã xác nhận / mục tiêu ("7 / 10"), dòng nhỏ "còn 3". Bên cạnh là số tạm nếu có.
4. **Vùng thông điệp** (một dòng, chữ ≥ 28 px): lời HLV gần nhất, hoặc lời sửa có hình và màu theo bảng 2. Lời sửa
   luôn có số đo và mục tiêu: "Hạ sâu hơn: 62%, nên ≥ 80%".
5. **Dải chỉ số**: pha (hạ / dưới / lên / trên), nhịp rep vừa xong (hạ · dừng · lên, giây), biên độ (%), điểm (0–100).
6. **Đường tín hiệu** 10 s gần nhất (góc đếm, ví dụ gối), vạch mỗi rep đã xác nhận có số; đoạn đang chờ xác nhận tô
   nét đứt.
7. **Cảnh báo chậm dần** (ADR-0013): thẻ màu chú ý "Đang chậm lại: lên 1,1 giây, đầu hiệp 0,8 giây".

Kết hiệp: **thẻ tổng kết** (rep hợp lệ, thời gian, nhịp trung bình, điểm trung bình, một lời sửa chính) và **đồng hồ
nghỉ** đếm lùi dạng số lớn. Chế độ hẹn giờ: số lớn là đồng hồ "00:42", huy hiệu màu chú ý và câu giải thích (ADR-0012
mục 5).

## 4. Kiểm tra trước khi tập (MS-4)

Bốn mục, mỗi mục một dòng có hình ✓ / ! và câu dễ hiểu; **chỉ cảnh báo, không chặn** (nút "Bắt đầu" luôn bấm được):

| Mục | Điều kiện đạt | Câu khi chưa đạt (vi) |
| --- | --- | --- |
| Cả người trong khung | vai, hông, gối, cổ chân (một bên đủ tin cậy) nằm trong khung, cách mép ≥ 2% | "Lùi lại hoặc xoay máy để thấy cả người, từ đầu tới chân" |
| Khoảng cách | chiều cao người (đỉnh vai tới cổ chân) chiếm 35–90% khung | "Hơi gần, lùi thêm một chút" / "Hơi xa, tiến lại gần hơn" |
| Ánh sáng | độ sáng trung bình khung ≥ ngưỡng rút từ số đo R11 (`docs/rounds/R12.md`, mục "Ngưỡng ánh sáng") | "Phòng hơi tối, bật thêm đèn để đếm chuẩn hơn" |
| Tư thế bắt đầu | `snapshot.posture === 'ok'` và không `viewMismatch` | "Đứng vào tư thế bắt đầu, nghiêng người sang một bên với máy" (theo bài) |

**Cách rút ngưỡng ánh sáng (viết trước khi có số đo, R12).** CI cho trang web chạy bộ nhận dạng trên các clip phát lại
của nhóm lõi và clip âm (bộ `dark` của R11, 76 clip) ở hai bản: sạch và `dark`. Mỗi lượt ghi độ sáng trung bình khung
(hàm `sampleLuma` của trang, BT.601 trên ảnh thu nhỏ 64×36, lấy mẫu mỗi 5 khung) và độ tin cậy trung bình của các khớp chính (vai, hông, gối,
cổ chân). Ngưỡng `LUMA_MIN` (`apps/web-demo/src/lib/light.ts`) rút theo luật sau, áp nguyên văn lên số đo:

1. L_tối = p90 độ sáng của các clip `dark`; L_sáng = p10 độ sáng của các clip sạch.
2. Nếu L_tối < L_sáng: `LUMA_MIN` = trung điểm (L_tối + L_sáng) / 2, làm tròn tới số nguyên.
3. Nếu không: `LUMA_MIN` = số nguyên t trong 0…255 cho độ chính xác cân bằng lớn nhất (trung bình của tỉ lệ clip `dark`
   có độ sáng < t và tỉ lệ clip sạch có độ sáng ≥ t); hoà thì lấy t nhỏ nhất (ít cảnh báo nhầm hơn).
4. Độ tin cậy khớp chính không vào ngưỡng (lúc kiểm tra, khớp bị che cũng làm nó giảm), chỉ dùng để kiểm chứng: báo
   cáo trung vị của hai bản. Nếu bản `dark` không thấp hơn bản sạch thì ghi rõ rằng cảnh báo ánh sáng chưa có bằng
   chứng giúp nhận dạng.

Giới hạn đã biết: bản `dark` là video làm tối bằng ffmpeg (độ sáng × 0,3 cộng nhiễu), không phải phòng tối thật; camera
điện thoại tự tăng phơi sáng nên độ sáng khung trong phòng tối thật có thể cao hơn. Ngưỡng chỉ dùng để cảnh báo.

Luồng tập thử: kiểm tra → **giữ tư thế bắt đầu 1 s** → tín hiệu "Bắt đầu!" → `engine.arm()` (ADR-0009) → đếm → tổng
kết → nghỉ.

## 5. Riêng tư hiển thị trên trang

Một dòng cam kết luôn thấy ở chân trang: "Không tài khoản, không đám mây. Hình ảnh không rời máy bạn." Trang "Riêng
tư" giải thích: trang không gửi yêu cầu mạng nào sau khi tải; model và wasm tải từ cùng nguồn trang; không analytics,
không cookie.

## 6. Màn tập v2 (R13, MS-10 và MS-11)

Viết ở R13 **trước khi** code. Thay mục 3 cho màn tập của demo web; app mobile M2 theo mục này. Các mục 1, 2, 4, 5 vẫn giữ.
Tự thiết kế: không chép bố cục, màu, chữ hay hình của ba video tham khảo (`docs/LEARNED_FROM_REFERENCES.md`).

### 6.1 Hình chiếm trọn màn

- Vùng hình phủ toàn bộ vùng nhìn (`100dvh` × `100vw`, cả phần dưới tai thỏ). Có hai loại hình:
  - camera trước, **soi gương** (lật ngang như gương), avatar vẽ đè lên người tập;
  - **chỉ avatar** trên nền tối: dùng cho xem thử, và cho công tắc "Chỉ hiện avatar" ở tập thử (ẩn hình camera để người
    dùng tự quay màn hình chia sẻ mà không lộ mặt).
- Giao diện đè lên hình. Mỗi khối chữ nằm trên **lớp nền mờ** `scrim` = `#0B1220` độ đục **0,88**. Tương phản tính cho
  trường hợp xấu nhất (lớp nền nằm trên điểm ảnh trắng, màu ghép `#282E3B`): chữ `text`, `textMuted` và cả bốn màu ý
  nghĩa đều ≥ 4,5:1 (test `packages/tokens`). Bản nháp đầu ghi 0,8; test cho thấy ở 0,8 (màu ghép `#3C414D`) màu
  `danger` chỉ đạt 3,69:1, `ok` 4,03:1, `info` 4,02:1, nên nâng lên 0,88 (thấp nhất là `danger` 4,92:1).
- Không có thanh cuộn, không cuộn ngang ở 360 px. Vùng an toàn: lề trong theo `env(safe-area-inset-*)`.

### 6.2 Ba tầng thông tin (không hơn)

| Tầng | Khi nào thấy | Nội dung | Vị trí (điện thoại dọc) |
| --- | --- | --- | --- |
| 1 | Luôn hiện | **Số hiện** thật lớn và mục tiêu (`7/10`; bài giữ: giây đã giữ / mục tiêu); **một** dòng lời HLV. Số hiện = số đã xác nhận + số đang giữ (§6.14, sửa ở R15-web) | Số ở góc dưới bên trái, cao ≥ 16% chiều cao màn; dòng HLV là dải ngang ở đáy |
| 2 | Chỉ khi có việc | Lời an toàn (thay mọi thứ khác), lời sửa có số, "Đang chậm lại", nhãn "đang xác nhận" và dòng "đếm lại" (cạnh số lớn, §6.14), cảnh báo chế độ hẹn giờ | Một thẻ dưới thanh trên; nhãn cạnh số lớn |
| 3 | Sau một lần chạm (nút "Chi tiết" hoặc chạm vào số lớn) | Nhịp rep vừa xong, độ sâu, điểm từng rep kèm danh sách kiểm, đường tín hiệu, khung/s và bộ xử lý (GPU/CPU) | Ngăn kéo từ đáy, che tối đa 60% màn; chạm lần nữa để đóng |

Thanh trên (mỏng, luôn hiện): tên bài, "Hiệp 1/2", nút tắt/bật tiếng, nút "Chi tiết", nút thoát. Tầng 2 chỉ hiện **một
thẻ một lúc**, theo thứ tự: an toàn → hẹn giờ → lời sửa → đang chậm lại.

**Máy tính (≥ 1024 px):** hình ở giữa (tỉ lệ của nguồn, cao bằng màn), tầng 1 và 2 vẫn đè lên hình, tầng 3 luôn mở ở
bảng bên phải (rộng 380–440 px). **Xoay ngang điện thoại:** số lớn bên trái, thẻ tầng 2 bên phải, dải HLV ở đáy; chiều
cao màn < 480 px thì số lớn cao 28% chiều cao.

### 6.3 Avatar thân người (ADR-0014)

- `packages/avatar` (TS thuần) nhận 33 landmark (x, y, độ sâu z nếu có, visibility) và trả **danh sách hình cần vẽ**:
  khối bo tròn cho cánh tay, cẳng tay, đùi, cẳng chân, bàn chân; thân là tứ giác bo góc; đầu là một khối elip trơn,
  **không mặt**, không chi tiết tả thực (luật 4). Danh sách đã sắp từ xa tới gần; web vẽ bằng canvas, app M2 vẽ bằng
  Skia từ cùng danh sách.
- Độ dày mỗi khối tính theo chiều dài thân (giữa vai tới giữa hông) đo **ngay trên landmark**, không theo bề ngang vai:
  người quay nghiêng thì bề ngang vai co lại nhưng chiều dài thân giữ, nên avatar không méo.
- Màu: phía gần `#E2E8F0`, phía xa `#94A3B8`, thân `#CBD5E1`, viền `#0B1220`. Phần cơ thể dính lỗi form đang hiện
  (tầng 2) đổi sang màu `attention`, lỗi an toàn sang `danger`. Khớp có visibility dưới ngưỡng của bài vẽ mờ (độ đục
  0,35); dưới 0,15 thì không vẽ phần đó (không đoán bừa).
- Chống giật chỉ ở tầng vẽ (bộ lọc trong `packages/avatar`); dữ liệu đưa vào engine giữ nguyên.

### 6.4 "Đếm được" khác "đạt form" (sửa lỗi QC-R12)

- **Đếm được**: rep engine đã xác nhận (`REP_DONE`). Tổng kết dùng số này. Trong hiệp, số lớn còn cộng thêm các rep engine
  đang giữ chờ mở hiệp (§6.14). Rep vẫn đếm được khi form chưa tốt (engine chỉ
  loại rep có lỗi nguy hiểm hoặc chưa đủ biên độ tối thiểu theo luật đếm).
- **Quan sát đủ** (R21, ADR-0033): rep đếm được mà camera thấy đủ các khớp cần cho mọi nhận xét của góc máy này. Chỉ những rep này mới có
  điểm và được xét đạt form.
- **Đạt form**: rep quan sát đủ **và** mọi mục trong danh sách kiểm của rep đều đạt: đủ độ sâu (≥ `rom.minPct`) và không
  dính lỗi nào trong các luật được hiện (luật nói thành lời, mức `warn` hoặc `danger`).
- Tổng kết hiện **các số riêng**: "Đếm được 10", "Quan sát đủ để nhận xét 8 lần. 2 lần chưa rõ bàn chân." và "Đạt form 3/8". Không dùng chữ "hợp lệ" nữa.
- **Điểm (0–100)** là điểm engine: 100, trừ 15 mỗi lỗi mức chú ý, 40 mỗi lỗi nguy hiểm, 0,5 mỗi % biên độ còn thiếu so
  với mức chuẩn. Ở tầng 3, mỗi rep ghi rõ các khoản trừ, kể cả lỗi engine thấy nhưng chưa nhắc thành lời (luật
  `speak: false`), để điểm luôn giải thích được.

### 6.5 Độ sâu (biên độ) trên 100%

Biên độ là phần trăm quãng đi từ tư thế bắt đầu tới **mức chuẩn của bài** (ví dụ squat: gối từ 175° xuống 90°). 100% =
chạm đúng mức chuẩn; trên 100% = xuống sâu hơn mức chuẩn, không phải lỗi. Cách hiện: nhãn "Độ sâu", số "112% mức
chuẩn", một thanh đầy tới 100% có vạch ở mức tối thiểu (`rom.minPct`), phần vượt vẽ thành mũi nhỏ "vượt chuẩn". Dưới mức
tối thiểu thì thanh màu `attention`.

### 6.6 Nhãn tín hiệu

Đường tín hiệu ghi tên góc bằng lời thường qua i18n: `knee` → "Góc gối", `elbow` → "Góc khuỷu tay", `hip` → "Góc hông",
`body` → "Độ thẳng người"; đơn vị "°" đứng sau. Không hiện id kỹ thuật.

### 6.7 Thẻ "Đang chậm lại" và lời sửa

Tối đa hai dòng ở 360 px: dòng 1 là tiêu đề đậm ("Đang chậm lại"), dòng 2 là số đo nhỏ hơn ("lên 0,7 giây · đầu hiệp
0,5 giây"). Biểu tượng căn giữa theo chiều dọc của cả thẻ. Lời sửa dùng cùng khuôn: dòng 1 là việc cần làm, dòng 2 là
"đo được … · nên …". Test Playwright đo chiều cao thẻ ≤ hai dòng.

### 6.8 Buổi tập có hướng dẫn (MS-11)

Các bước, mỗi bước có nút **Dừng** (về chọn bài) và **Bỏ qua** (sang bước kế):

1. **Chọn bài**: ba thẻ (squat, push-up, plank) có avatar ở tư thế của bài; tuỳ chỉnh số hiệp (1–5, mặc định 2), số rep
   (3–20, mặc định theo bài) hoặc giây giữ, thời gian nghỉ (15–120 s, mặc định theo bài).
2. **Đặt máy** (vẽ lại ở R21): bên trái là sơ đồ nhìn từ trên xuống (máy, vùng nhìn, người, khoảng cách `camera.distanceM`), bên phải là
   khung điện thoại với đúng tư thế bắt đầu mà máy phải thấy, và **một câu** ("Dựng điện thoại thẳng đứng, cao ngang hông, cách bạn
   khoảng 2,5 m. Xoay người để máy nhìn thấy một bên người bạn.").
3. **Kiểm tra trước khi tập** (mục 4), rồi giữ tư thế bắt đầu 1 s.
4. **Đếm ngược 3-2-1** (số chiếm giữa màn, có tiếng), rồi "Bắt đầu!" và `engine.arm()`.
5. **Hiệp**: màn tập v2. Đủ mục tiêu thì tự kết hiệp; có nút "Xong hiệp".
6. **Nghỉ**: đồng hồ lùi số lớn, tổng kết ngắn của hiệp vừa xong, nút "Bỏ qua nghỉ". Hết giờ thì đếm ngược hiệp kế
   (không kiểm tra lại).
7. **Tổng kết buổi**: số rep đạt form mỗi hiệp, nhịp trung bình, **một** lời sửa quan trọng nhất của cả buổi có số đo;
   nút "Tập lại" và "Đổi bài". Lịch sử (nếu bật) chỉ lưu trong máy, có nút xoá; không gửi đi đâu.

### 6.9 Điện thoại

- Giữ màn hình sáng trong lúc tập (Wake Lock API; trình duyệt không có thì bỏ qua êm), nhả khóa ở tổng kết hoặc khi dừng.
- Nút và vùng chạm ≥ 48 × 48 px (tăng từ 44 ở R12).
- Quyền camera bị từ chối: màn giải thích cách cho phép, nút "Thử lại" và lối sang "Xem thử".
- Âm thanh chỉ bật sau một lần chạm của người dùng (nút "Bắt đầu"); nút tắt/bật tiếng luôn thấy được trên thanh trên.

### 6.10 Tiếng HLV

- Hàng đợi theo `priority`: an toàn > cao > thường. Câu an toàn ngắt mọi câu đang phát.
- Mỗi rep tối đa một câu (số + câu phụ). Số đếm không được trễ quá rep kế tiếp: khi số hiện tăng mà câu phụ của
  rep trước còn đang phát hoặc đang chờ, bỏ câu phụ, phát ngay số mới. Rep đang giữ chỉ đọc số ("Một.", "Hai."), không
  đọc lại khi được xác nhận (§6.14).
- Toàn bộ clip tải trước khi bắt đầu buổi, không tải giữa lúc tập. Clip nằm cùng nguồn với trang.

## 6.11–6.13 Sân khấu và chia sẻ (R14-web, MS-15…MS-17)

### 6.11 Tự căn khung avatar (MS-15)

- Chỉ áp dụng khi **không có hình camera** (xem thử, phát lại, công tắc "Chỉ hiện avatar"). Có camera thì avatar vẫn đè
  đúng lên người tập, không căn lại.
- `packages/avatar/src/frame.ts` (TS thuần): đo khối avatar đã vẽ (không phải landmark trần) thành 16 lát ngang; người
  **đứng** (squat…) cao 60–75% chiều cao sân (đích 67%); người **nằm** (push-up, plank…) dài 80–94% bề ngang sân (đích
  86%). Thân không bao giờ nằm dưới thẻ: số lớn, thẻ sửa form và dải HLV là vùng cấm (`keepOut`).
- `Framer` giữ khối của vài giây gần nhất (đáy squat không làm hình phóng to thu nhỏ), lướt mượt theo khung hình; người bật
  "giảm chuyển động" thì chỉ nhảy khi thân sắp ra khỏi giới hạn.
- **Sân khấu:** đường sàn ngang mờ dần ở hai đầu, bóng elip dưới phần thân chạm sàn; số rep **nảy một nhịp** (380 ms,
  thoáng màu `ok`) khi một rep được xác nhận (tắt khi giảm chuyển động).
- **Đặt máy:** hình push-up/plank nằm trên sàn, cùng khuôn sân khấu (sửa hình nghiêng chéo ở R13).
- Test: `packages/avatar/src/__tests__/frame.test.ts` (Node), `apps/web-demo/tests/stage.spec.ts` đo tỉ lệ khung bao ở
  1440×900 và 412×915 và số px thân nằm dưới thẻ (phải bằng 0).

### 6.12 Thẻ kết quả và clip avatar (MS-16)

- Dựng **chỉ từ số liệu**: toạ độ khớp đã ghi trong buổi (`ReelRecorder`, tối đa 90 s mỗi hiệp) và số đếm. Không có
  frame camera, không có cân nặng, chiều cao, tên, nơi chốn. Hàm `checkShareInput` từ chối mọi trường lạ (test).
- **Thẻ PNG** 1080×1920 (dọc) và 1080×1080 (vuông): tên bài, avatar **gần đỉnh, trên đường lên** của rep tốt nhất (vai
  đã lấy lại 80% quãng từ đáy lên đỉnh: squat gần đứng thẳng, push-up tay gần duỗi; R15-web, ADR-0020) trên sân khấu, số đếm được,
  "đạt form a/b" (nếu bài có chấm form), nhịp xuống · lên hoặc giây giữ, số hiệp, dòng thách đấu và liên kết.
- **Clip** 5–8 s (720×1280, 30 khung/s): ba rep cuối hoặc rep tốt nhất; bài giữ lấy 6 s cuối. Vẽ lại avatar lên canvas và
  ghi bằng `MediaRecorder` (mp4 nếu trình duyệt có, không thì webm). Trình duyệt không ghi được thì ẩn nút clip, thẻ vẫn có.
- **Chia sẻ:** Web Share API kèm file nếu trình duyệt cho; không thì tải xuống. Không tải lên đâu cả (test MS-3 có bước
  thẻ + clip và đếm 0 yêu cầu ngoài nguồn trang).
- Câu chữ trên thẻ chỉ nói về số rep, form, nhịp; không khen chê ngoại hình hay cân nặng, không lời khuyên y tế.

### 6.13 Thử ngay, thách đấu, gợi ý cài (MS-17)

- Trang chủ có nút **"Thử ngay 5 squat"**: một chạm → camera → kiểm tra nhanh → đếm ngược → đếm. Thời gian từ chạm tới
  rep đầu được đo trong test (`viral.spec.ts`) và ghi trong round log.
- **Liên kết thách đấu** `?c=<bài>-<rep>x<hiệp>` (bài giữ: số giây thay số rep). Chỉ chứa bài và con số; mã lạ hoặc ngoài
  giới hạn của buổi tập (rep 3–20, giây 10–120, hiệp 1–5) thì bỏ qua, trang mở như bình thường. Chạy được offline (service
  worker cho phép điều hướng có chuỗi truy vấn). Trang chủ hiện "Bạn được thách …" và nút bắt đầu.
- **Gợi ý cài** sau buổi tập đầu tiên đã hoàn tất, chỉ khi trình duyệt cho cài, **một lần**, có nút "Để sau". Chỉ lưu một
  cờ trong máy khi người dùng bấm.
- **iPhone/iPad (R15-web, ADR-0020):** Safari không có sự kiện cài. Cũng sau buổi tập đầu tiên, một lần, hiện gợi ý bằng
  chữ, bỏ được: "Bấm nút Chia sẻ → Thêm vào Màn hình chính". Nhận biết bằng user-agent; đã cài (`display-mode:
  standalone`) thì không hiện.

## 6.14 Đếm từ rep đầu tiên (R15-web, ADR-0020)

Viết **trước khi** code, theo QC-R14 ("0 nhảy lên 3"). Engine không đổi: nó vẫn giữ 2–3 chu kỳ đầu rồi mới xác nhận
(ADR-0010). Thứ đổi là con số người tập **thấy và nghe**.

### Số hiện

- **Số hiện** = số đã xác nhận + số chu kỳ engine đang giữ. Số lớn, hiệu ứng nảy và giọng đếm đều theo số hiện. Rep đầu
  xong là màn hình lên `1` và HLV đọc "Một.".
- Trong lúc còn rep đang giữ, cạnh số lớn có nhãn nhỏ "đang xác nhận" (chỗ của số tạm cũ; không còn con số thứ hai).
- Số chưa xác nhận **khác kiểu chữ** (MVP A6, anh Sơn chốt sau QC-R15; làm ở R17-ux2): trong lúc còn rep đang giữ,
  chính số lớn vẽ nét mảnh (400 thay vì 800), màu `textMuted`, gạch chân nét đứt; số đã xác nhận vẽ đặc, màu `text`. Rep
  được xác nhận là số trở lại kiểu thường ngay; số bị rút là số đã xác nhận nên cũng kiểu thường (và không nảy). Ô số
  không đổi kích thước (trên sân khấu nó là vùng cấm): số đậm vẫn nằm dưới, trong suốt; số mảnh vẽ đè lên. Số đang giữ
  nảy không loé màu `ok`.
  `textMuted` đạt ≥ 6,4:1 trên mọi nền của số (nền, mặt thẻ, lớp phủ trên điểm ảnh trắng), trên mức 3:1 cho chữ lớn.
- Mục tiêu (`3/5`) so với số hiện; hiệp tự kết khi số **đã xác nhận** đủ mục tiêu.

### Giọng đếm

| Tình huống | HLV đọc |
| --- | --- |
| Số hiện tăng, rep còn đang giữ | chỉ con số: "Một.", "Hai." (clip `num.1`, `num.2` đã có) |
| Số hiện tăng và mọi rep đã xác nhận | câu theo ngữ cảnh như trước: "Ba. Còn hai.", "Năm. Xong hiệp!" |
| Engine xác nhận các rep đang giữ, số hiện không tăng | không đọc gì (không đọc hai lần) |
| Số hiện bị rút | không đọc gì |
| Câu an toàn cùng khung | chỉ câu an toàn |

### Khi số bị rút

- Engine huỷ lần mở hiệp không làm số tụt ngay. Người tập làm tiếp thì số đứng yên một rep rồi tăng tiếp.
- Nếu **2,8 giây** không có dấu hiệu đang tập (không có chu kỳ mới được giữ hay xác nhận, và người tập chưa xuống tới pha
  giữa của chu kỳ kế), số hiện lùi về số đã xác nhận.
- Lúc đó, ngay trên số lớn hiện **một dòng trung tính trong 3 giây**: "Chưa rõ nhịp, mình đếm lại nhé." Không giọng,
  không màu cảnh báo, không chê. Dòng này dùng chỗ của nhãn "đang xác nhận".

### Tổng kết, chi tiết, chia sẻ

- Tổng kết hiệp và buổi chỉ dùng số đã xác nhận. Hiệp kết thúc khi còn rep đang giữ thì tổng kết có thêm một dòng nhỏ:
  "2 rep cuối chưa đủ chắc nên chưa tính."
- Điểm, nhịp, độ sâu, danh sách kiểm của một rep chỉ hiện khi engine xác nhận rep đó. Trên đường tín hiệu, rep đang giữ là
  vạch nét đứt có số.
- Clip phát lại đếm mỗi rep ở thời điểm của chính rep đó, nên cũng lên 1, 2, 3 từ rep đầu.

### Đo

`yarn workspace @gfe/web-demo scan-count-ux` (A3–A6 của `docs/MVP_CHECKLIST.md`); test Jest chặn A3 > 0, A4 < 100%,
A5 > 0 trên clip dev.

## 6.15 Nhìn cơ (R20, ADR-0031)

- **Trước khi tập và trong ngăn chi tiết:** bản đồ cơ mặt trước/sau, danh sách nhóm cơ kèm mức bằng chữ (Thấp, Vừa, Cao, Rất cao hoặc "chưa
  có số đo"), một câu vì sao, câu trung thực và đường tới trang Nguồn. Mức luôn có chữ đi kèm, không chỉ dựa vào màu.
- **Trong hiệp:** mảng cơ trên avatar sáng theo nhịp. Ô chú giải nằm ở **chỗ của thẻ tầng 2**: có thẻ (lời sửa, đang chậm lại, an toàn) thì ô
  này ẩn. Trong ô: công tắc "Nhìn cơ" (mặc định bật, nhớ trên máy, vùng chạm cao 48 px) và thang màu.
- **Tải ước tính** (chỉ chống đẩy và squat, chỉ góc ngang, chỉ khi hiệp đã đếm được rep): một dòng dưới thang màu. Chống đẩy: "Tải ước tính: tay
  đang đỡ khoảng N% trọng lượng cơ thể", số đổi nhiều nhất hai lần mỗi giây. Squat: "Tải lên khớp (ước tính)" với thanh Gối ↔ Hông. Không
  chắc thì cả dòng biến mất, không hiện số cũ.
- **Sau hiệp:** "Cơ đã làm việc", bản đồ và 3 nhóm đứng đầu của hiệp, mức bằng chữ. R21 bỏ số phần trăm: người xem đọc nó như số đo cơ của
  chính mình. Hiệp không có rep nào được đếm thì không hiện.
- `prefers-reduced-motion`: tô mức tĩnh, không sáng tối theo nhịp.

## 6.16 Hành trình squat (R21, ADR-0032…0035)

- **Ba vai của hình** luôn có nhãn: "Động tác mẫu" (bài học), "Chuyển động của bạn" (camera), "Phát lại" (dữ liệu khớp).
- **Bài học** `#/learn?exercise=squat`: hình mẫu bám ở đầu màn khi cuộn, nút góc nhìn ngay dưới hình, dòng "chưa được huấn luyện viên duyệt"
  luôn thấy. Hai nút vào tập nằm cố định ở đáy.
- **Trong hiệp:** "Tạm dừng" cạnh "Xong hiệp". Thẻ tầng 2 có thêm mức thấp nhất: gợi ý trung tính (`info`) khi camera chưa thấy đủ, ví dụ
  "Chưa thấy rõ bàn chân: lùi xa thêm…". Không có giọng cho thẻ này.
- **Nghỉ:** đồng hồ, "Sẵn sàng, tập tiếp", "+30 giây", hiệp vừa xong, câu hỏi cảm nhận. Hết giờ mà không chắc có người thì đứng chờ.
- **Tổng kết:** số đếm, đạt form từng hiệp trên số quan sát đủ, điều cần sửa (nếu có), cảm nhận, gợi ý buổi sau, ô lưu. Không thấy lỗi thì
  nói "chưa thấy điều gì cần nhắc", không khen là đúng form.
- **Báo đau:** thẻ `danger` lên đầu; bỏ khen, chia sẻ, mời cài, gợi ý tăng.
- **Cỡ chữ** tính bằng `rem`, theo cỡ chữ của trình duyệt. Rộng dưới 300 px (phóng 200 % trên điện thoại): tên bài lên một dòng riêng trên các
  nút. Cao dưới 600 px: hình mẫu và thanh nút của bài học không còn dính, để không che chỗ đang đọc.
- **Tấm phủ** (tạm dừng, nghỉ, tổng kết…): phần dưới là `inert`; Esc đóng ngăn chi tiết và trả focus về nút mở. Ngăn chi tiết tự đóng khi
  sang bước khác.
- **Màn vừa đổi:** 500 ms đầu không nhận chạm (lớp `settling` trên `<body>`), kể cả câu hỏi xoá hai bước.
- **Focus không bao giờ rơi mất:** nút vừa bấm biến mất thì focus về phần tử cha gần nhất còn trên màn (`lib/touch.ts`).
- **Bề ngang 206 px** (phóng to 200 %): mọi nút và chữ của hành trình squat vẫn nằm trong màn; có test đo.
- **Tập không cần camera:** nhãn "Tự ghi, camera không đo" ở lúc tập, tổng kết và lịch sử.
