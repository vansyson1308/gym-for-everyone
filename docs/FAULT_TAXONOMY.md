# Bảng phân loại lỗi form (fault taxonomy)

Viết ở R06 theo QC-R04 ("Phân tích của QC" mục 3, "Quyết định PM" mục 3). Bảng này có **trước** khi gắn nhãn lỗi và
trước khi chỉnh luật. Nhãn lỗi trong `fixtures/**/*.labels.json` và luật trong `content/exercises/*.json` phải theo bảng.
Đổi bảng thì ghi lý do trong round log và gắn lại nhãn liên quan.

## Thang đo

**Mức an toàn** (`severity` của luật):

| Mức | Nghĩa | Coach làm gì |
|---|---|---|
| `info` | Kỹ thuật chưa đẹp, tập kém hiệu quả; không tăng rủi ro chấn thương với bài không tạ | Nhắc nhẹ, có cooldown, có thể bỏ qua khi có câu ưu tiên hơn |
| `warn` | Dồn tải lên khớp hoặc cột sống; nên sửa ngay trong hiệp | Nhắc rõ, có cooldown |
| `danger` | Có nguy cơ chấn thương ngay lúc này | Luôn nói, không random bỏ qua (CLAUDE.md luật 6); rep bị loại |

**Mức đo được bằng 2D từ một camera** (đúng góc máy `camera.view` của bài):

| Mức | Tiêu chí |
|---|---|
| đo được | Tín hiệu của lỗi lớn hơn rõ (≥ 3 lần) nhiễu landmark đo trên clip dev, và không phụ thuộc mạnh vào tỉ lệ cơ thể hay vị trí máy |
| không chắc | Tín hiệu cùng cỡ nhiễu, hoặc phụ thuộc tỉ lệ cơ thể (dài đùi, dài thân) hay góc máy lệch vài độ |
| không đo được | Lỗi nằm theo trục sâu (vuông góc mặt ảnh), bị che, hoặc nhỏ hơn nhiễu |

**Phát ra giọng nói** (trường `speak` của luật, mặc định bật):

- `đo được` → bật.
- `không chắc` → chỉ bật khi luật **tách được** clip tốt và clip lỗi trên dev (precision ≥ 0,8 riêng luật đó); không thì
  tắt giọng hoặc hạ xuống `info`. Ưu tiên precision: báo ảo làm người tập mất tin.
- `không đo được` → không có luật phát giọng. Nếu giữ luật để ghi số liệu thì `speak: false`.

## Phạm vi chấm M1-7

Sửa ở R07 theo QC-R06 ("Quyết định PM" mục 3) và MILESTONES M1-7:

- Nhãn lỗi ghi **mọi lỗi nhìn thấy bằng mắt** có trong bảng, kể cả lỗi `không chắc` và `không đo được` (để có hồ sơ).
- **Recall** M1-7 chỉ tính nhãn của lỗi có mức `đo được` **và** luật có giọng (`speak` bật) **và** nhãn mức **rõ**.
  Nhãn mức **nhẹ** của các lỗi đó báo cáo riêng (recall nhẹ), không vào ngưỡng.
- **Precision** tính **mọi lần** một luật có giọng phát ra. Một lần phát trúng nhãn cùng lỗi (rõ hoặc nhẹ) là đúng;
  không trúng nhãn nào là báo ảo. Phát hiện của luật `speak: false` không tính (người tập không nghe thấy).
- Lỗi `không chắc` và `không đo được` không vào M1-7 (QC-R06 mục 4–5: squat v1 không có lỗi tư thế nào đo tin cậy bằng
  2D; phản hồi squat v1 là độ sâu và nhịp).
- Thiếu ROM (xuống không đủ sâu, lên không đủ cao) **không phải lỗi form**: bộ đếm chấm rep `partial` theo ROM mục tiêu
  (ADR-0004 §3), coach nhắc "xuống sâu hơn". Không gắn nhãn lỗi cho thiếu biên độ.

## Mức độ nhìn bằng mắt: "rõ" / "nhẹ" (R07, QC-R06)

Viết ở R07 **trước** khi xem lại clip và trước khi chạy engine. Mỗi nhãn lỗi trong `fixtures/**/*.labels.json` có
`grade`: `clear` (rõ) hoặc `mild` (nhẹ), kèm `gradeReason`. Gắn bằng mắt trên khung hình (contact sheet của
`tools/fixtures/contact_sheet.py` và khung lẻ khi cần), **không** nhìn landmark, góc đo hay kết quả engine.

**Thước đo bằng mắt:** "độ dày thân" = bề dày bụng–lưng ở ngang hông, nhìn từ bên. Không dùng pixel hay độ: người
gắn nhãn so một khoảng cách với một bộ phận cơ thể của chính người tập trong cùng khung.

**Nguyên tắc chung (mọi lỗi):**

- **rõ**: nhìn một khung bất kỳ ở vị trí đặc trưng của lỗi (đỉnh/đáy rep, hoặc giữa lúc giữ) là thấy ngay, ở **ít nhất
  một nửa số rep** (hoặc ít nhất một nửa thời gian giữ), không cần so với clip tốt cùng người.
- **nhẹ**: lỗi có thật nhưng phải so với clip tốt cùng người hoặc kẻ thước mới thấy, hoặc chỉ có ở dưới một nửa số rep.
- Đang lưỡng lự giữa hai mức thì gắn **nhẹ** (recall M1-7 chỉ tính nhãn rõ, nên không được thổi phồng).

**Tiêu chí riêng cho lỗi `đo được` có giọng:**

| Lỗi | rõ | nhẹ |
|---|---|---|
| `pushup.hipSag` | Hông thấp hơn đường thẳng vai–mắt cá **≥ nửa độ dày thân**, hoặc lưng dưới võng thành đường cong thấy ngay, ở đỉnh và đáy của ≥ nửa số rep | Hông thấp hơn đường vai–mắt cá **< nửa độ dày thân**, hoặc chỉ ở đáy / chỉ ở vài rep |
| `pushup.hipPike` | Hông cao hơn đường vai–mắt cá **≥ nửa độ dày thân**, thân gập ở hông thành chữ V ngược thấy ngay, ở ≥ nửa số rep | Hông cao hơn đường vai–mắt cá **< nửa độ dày thân**, hoặc chỉ ở vài rep |
| `plank.hipSag` | Như `pushup.hipSag`, trong ≥ nửa thời gian giữ | Như `pushup.hipSag` mức nhẹ |
| `plank.hipSagSevere` | Hông cách sàn **< một độ dày thân** trong ≥ 1 s | (không có mức nhẹ: không thấy rõ thì không gắn lỗi này) |
| `plank.hipPike` | Như `pushup.hipPike`, trong ≥ nửa thời gian giữ | Như `pushup.hipPike` mức nhẹ |
| `lateral-raise.tooHigh` | Ở đỉnh, cổ tay cao hơn vai **≥ một chiều cao đầu**, ở ≥ nửa số rep | Cổ tay cao hơn vai ít hơn một chiều cao đầu |
| `lateral-raise.elbowBending` | Ở đỉnh, cẳng tay gập khỏi đường cánh tay thấy ngay (khoảng nửa góc vuông trở lên), ở ≥ nửa số rep | Gập ít hơn, hoặc chỉ ở vài rep |
| `lateral-raise.uneven` | Ở đỉnh, hai cổ tay chênh nhau **≥ một chiều cao đầu**, ở ≥ nửa số rep | Chênh ít hơn một chiều cao đầu |

Lỗi `không chắc` / `không đo được` (squat, `pushup.headDrop`…) vẫn được gắn mức độ theo nguyên tắc chung để có hồ sơ,
nhưng không vào M1-7 (xem phạm vi dưới).

## Bảng lỗi

### Squat (nhìn ngang; chính diện là góc phụ)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `squat.torsoLean` | Thân đổ về trước quá mức so với cẳng chân ở đáy squat: ngực gần đùi, góc thân–cẳng chân lớn | Ở đáy: đường vai–hông nghiêng hơn hẳn cẳng chân, vai vượt xa trước mũi chân | warn | không chắc: góc nghiêng "bình thường" phụ thuộc tỉ lệ đùi/thân, người đùi dài nghiêng nhiều mà không sai (QC-R04: báo ảo ở s007-good) | tắt (`speak: false`): R06 không tách được trên dev |
| `squat.headDown` | Cúi đầu, gập cổ nhìn xuống gối; thường đi kèm lưng tròn | Ở đáy: tai/mũi tụt xuống dưới đường kéo dài vai–hông, cằm chạm ngực, mắt nhìn sàn | warn | không chắc: chỉ thấy qua điểm tai/mũi so với vai, so với mốc của chính người đó lúc đứng | chưa có luật: R06 không tách được trên dev |
| `squat.roundedBack` | Cột sống thắt lưng gập (lưng tròn) | Lưng cong như chữ C ở đáy | warn | không đo được: landmark chỉ có vai và hông, không có điểm giữa cột sống | không |
| `squat.kneesCaving` | Gối đổ vào trong (valgus) khi lên/xuống | Nhìn chính diện: gối lọt vào trong đường hông–cổ chân | warn | không chắc ở góc chính diện; không đo được ở góc ngang (lệch theo trục sâu) | tắt (`speak: false`): dev không có clip chính diện gắn lỗi này để chứng minh tách được |
| `squat.heelsLifting` | Gót nhấc khỏi sàn, dồn trọng tâm lên mũi chân | Gót tách sàn ở đáy | info | không đo được: nhiễu điểm gót ±0,08 thân, tín hiệu thật ≤ 0,064 (QC-R04) | không (`speak: false`) |

Không phải lỗi: gối vượt mũi chân (phụ thuộc tỉ lệ cơ thể, không có bằng chứng là chấn thương với squat không tạ).

### Push-up (nhìn ngang, máy đặt sàn)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `pushup.hipSag` | Hông võng xuống dưới đường vai–cổ chân (ưỡn thắt lưng) | Thân không thẳng, hông thấp hơn hẳn đường nối vai–gót | warn | đo được: góc lệch tại hông so với đường vai–cổ chân, nhìn ngang rõ | có |
| `pushup.hipPike` | Hông nhô cao trên đường vai–cổ chân (thân hình chữ V ngược) | Mông là điểm cao nhất, thân gập ở hông | info | đo được (như trên) | tắt (`speak: false`, R19): precision 41–44% trên bộ kiểm định, dưới ngưỡng 80% của M1-7; luật vẫn chạy và ghi vào tổng kết |
| `pushup.headDrop` | Đầu rủ xuống trước vai, cổ gập | Đầu chúc xuống sàn trước tay, không thẳng hàng với thân | info | không chắc: điểm mũi/tai so với đường vai–hông, nhiễu cỡ tín hiệu | chưa có luật |
| `pushup.elbowFlare` | Khuỷu bè ngang 90° so với thân | Nhìn từ trên/chính diện | info | không đo được ở góc ngang (trục sâu) | không |

### Plank (nhìn ngang)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `plank.hipSag` | Hông võng dưới đường vai–cổ chân | Như push-up | warn | đo được | có |
| `plank.hipSagSevere` | Hông võng gần chạm sàn, thắt lưng ưỡn mạnh | Hông gần sàn, thân cong rõ | danger | đo được | có, luôn nói |
| `plank.hipPike` | Hông nhô cao | Như push-up | info | đo được | có |

### Lunge (nhìn ngang)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `lunge.torsoLean` | Thân đổ về trước khi xuống | Vai vượt xa trước gối trước | info | không chắc (như squat) | tắt (`speak: false`): dev chưa có clip lunge gắn lỗi |
| `lunge.kneeCaving` | Gối trước đổ vào trong | Nhìn chính diện | warn | không đo được ở góc ngang | không |

### Sit-up (nhìn ngang, máy đặt sàn)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `situp.jerking` | Giật người lên bằng quán tính thay vì cuộn thân | Thân bật lên rất nhanh, chân/hông nảy | info | không chắc: tốc độ góc hông nhiễu khi hông bị che | tắt (`speak: false`): dev chưa có clip sit-up gắn lỗi |
| `situp.neckPull` | Kéo cổ bằng tay sau đầu | Cằm bị kéo sát ngực, khuỷu khép | warn | không đo được: tay sau đầu che cổ, điểm mặt chi tiết bị bỏ (CLAUDE.md luật 4) | không |

### Lateral raise (chính diện)

| Id | Định nghĩa | Nhận bằng mắt | An toàn | Đo 2D | Giọng |
|---|---|---|---|---|---|
| `lateral-raise.tooHigh` | Nâng tay quá cao trên vai | Cổ tay cao hơn hẳn vai ở đỉnh | info | đo được | có |
| `lateral-raise.elbowBending` | Gập khuỷu nhiều khi nâng | Khuỷu gập rõ ở đỉnh | info | đo được (cánh tay nằm trong mặt ảnh) | có |
| `lateral-raise.uneven` | Hai tay lên lệch nhau | Một tay cao hơn tay kia ở đỉnh | info | đo được | có |

## Lịch sử

- R06: bản đầu. Thay đổi so với luật R04: `pushup.hipPike` `warn` → `info` (chữ V ngược làm bài dễ hơn, không dồn tải
  lên thắt lưng); `squat.heelsLifting` thôi phát giọng; thêm `squat.headDown`, `squat.roundedBack`, `pushup.headDrop`
  vào bảng (chưa có luật); `lateral-raise.uneven` `warn` → `info` (không tạ, lệch tay không gây chấn thương).
- R06, sau khi gắn lại nhãn (cột "Giọng" ghi quyết định): đo tách tốt/xấu trên dev bằng giá trị của từng rep ở đáy.
  `squat.torsoLean` không tách được (độ đổ thân–cẳng chân trung vị: s007-good 45,8° > s007-bad 16,7°;
  s002-good 26,4° > s002-bad −28,2°) → tắt giọng. Luật cúi đầu so với mốc lúc đứng (độ gập cổ ở đáy trừ mốc) không
  tách được (s013-bad, s016-bad không gắn lỗi cúi đầu nhưng lệch như clip có lỗi) → không thêm luật. `pushup.hipSag`
  giữ 15°: lệch hông "bình thường" khác nhau theo người (s004-good 12,2°), hạ ngưỡng sẽ báo ảo; `pushup.hipPike`
  không tách được (s016-bad −2,6° so với s016-good −1,9°; s004-bad lại võng 9,4°) nhưng không báo ảo trên dev, giữ ở
  `info`. `plank.hipPike` `warn` → `info` như push-up.
- R07: thêm mục "Mức độ nhìn bằng mắt" (rõ/nhẹ) và sửa "Phạm vi chấm M1-7" theo QC-R06: chỉ lỗi `đo được` có giọng,
  nhãn rõ; nhãn nhẹ báo cáo riêng. Viết trước khi xem lại clip và trước khi chạy engine.
- R16 (ADR-0024): `pushup.hipSag` 15° → **22,5°**. Đặt lại ngưỡng 15° theo luật R06 mà bỏ một người (LOSO) cho precision gộp
  58%, người kém nhất 0% (s004: lệch "bình thường" theo rep tới 13,1° trên `mp-full`, khung lệch vượt 15°). Luật mới: giá
  trị theo rep lớn nhất của clip không gắn lỗi, làm tròn lên 2,5°, cộng lề 7,5° (chọn theo luật viết trước, LOSO 100%,
  nhãn rõ trúng 124/124 lượt). `pushup.hipPike` giữ 20°. Chấm theo rep (thay vì từng khung) đã thử và thua theo luật.
- R19 (`docs/qc/PREREG-R19.md` quyết định D1): `pushup.hipPike` **tắt giọng** (`speak: false`). PM đo trên bộ kiểm định: mọi lần
  báo lỗi push-up đều là luật này, 7 đúng và 10 sai (precision 41–44%, ngưỡng M1-7 là 80%). Luật giữ nguyên ngưỡng 20°, vẫn chạy,
  vẫn ghi vào từng rep và nhật ký buổi tập; HLV không nói và màn hình không hiện. Vì chỉ luật có giọng mới vào M1-7, luật này
  ra khỏi phép chấm M1-7. `pushup.hipSag` (22,5°) không đổi. `plank.hipPike` không đổi (ngoài phạm vi D1).
