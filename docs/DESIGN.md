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
