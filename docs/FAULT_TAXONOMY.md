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

- Nhãn lỗi ghi **mọi lỗi nhìn thấy bằng mắt** có trong bảng, kể cả lỗi `không đo được` (để có hồ sơ).
- M1-7 chấm các lỗi có mức `đo được` hoặc `không chắc`: lỗi `không chắc` mà luật bỏ sót vẫn tính vào recall.
- Lỗi `không đo được` không tính vào M1-7. Phát hiện của luật `speak: false` không tính vào precision (người tập không
  nghe thấy).
- Thiếu ROM (xuống không đủ sâu, lên không đủ cao) **không phải lỗi form**: bộ đếm chấm rep `partial` theo ROM mục tiêu
  (ADR-0004 §3), coach nhắc "xuống sâu hơn". Không gắn nhãn lỗi cho thiếu biên độ.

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
| `pushup.hipPike` | Hông nhô cao trên đường vai–cổ chân (thân hình chữ V ngược) | Mông là điểm cao nhất, thân gập ở hông | info | đo được (như trên) | có |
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
