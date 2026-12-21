# Cổng nghe máy của gói giọng (MS-18)

Máy nghe: faster-whisper large-v3 (int8, CPU). Khớp = lời chép, sau chuẩn hoá, trùng câu gốc từng âm tiết.

## Tỉ lệ khớp trên gói đã commit, theo cách đưa clip vào

| Cách | Mọi clip | Clip < 1 s | Clip ≥ 1 s |
|---|---|---|---|
| `pad` | 66% (50) | 67% (33) | 65% (17) |
| `repeat` | 56% (50) | 67% (33) | 35% (17) |
| `carrier` | 46% (50) | 36% (33) | 65% (17) |

Cách dùng cho cổng (luật: tỉ lệ cao nhất, hoà thì cách đơn giản hơn): `pad`.

## Câu làm lại

| Clip | Câu | Máy nghe trước | Số lần đọc | Máy nghe sau | Khớp |
|---|---|---|---|---|---|
| `flow.restOver` | Hết giờ nghỉ. Vào tư thế nào. | Hết giờ nghỉ, vào tư thế nào? | 1 | Hết giờ nghỉ, vào tư thế nào? | có |
| `flow.restStart` | Nghỉ chút, thở đều nhé. | Nghỉ chút thở đều nha. | 4 | Nghỉ chút thở đều nhé! | có |
| `line.session.hold.done.01` | Xong! Hạ xuống nghỉ. | Xong, hạ xuống nghi. | 2 | Xong, hạ xuống nghỉ. | có |
| `line.session.hold.half.01` | Được nửa thời gian rồi. | Được nửa thời gian rồi. | 1 | Được nửa thời gian rồi. | có |
| `line.session.hold.half.02` | Nửa chặng rồi, thở đều. | Nửa chặng dôi, thở đều. | 1 | Nửa chặng rồi, thở đều | có |
| `num.15` | Mười lăm. | 15 | 1 | 15. | có |
| `num.17` | Mười bảy. | Mười bảy | 2 | 17. | có |
| `num.18` | Mười tám. | 18. | 1 | 18. | có |
| `num.2` | Hai. | Hãy subscribe cho kênh La La School Để không bỏ lỡ những video hấp dẫn | 6 | Hi! | **không** |
| `num.7` | Bảy. | Mời! | 6 | Bảy | có |
| `num.8` | Tám. | Tạm biệt. | 5 | 8. | có |
| `num.9` | Chín. | Hãy đăng ký kênh để ủng hộ kênh của mình nhé. | 2 | Chín | có |
| `sfx.session.count.half.01` | Được nửa rồi. | Được mở rồi. | 6 | Được nửa rồi. | có |
| `sfx.session.count.half.02` | Qua nửa hiệp rồi. | Qua nửa hiệp rồi. | 1 | Qua nửa hiệp rồi. | có |
| `sfx.session.count.half.03` | Nửa chặng rồi, giữ nhịp. | Người chặn rồi, giữ nhịp. | 1 | Nửa chặng rồi, giữ nhịp. | có |
| `sfx.session.count.plain.03` | Giữ nhịp này. | Giữa nhịp này | 2 | Giữ nhịp này. | có |
| `sfx.session.count.plain.04` | Đều lắm. | Điều lầm | 6 | Đều lắm. | có |
| `sfx.session.count.plain.05` | Thở đều nhé. | Thơ điều nhé! | 6 | Thở đều nhé! | có |
| `sfx.session.done.01` | Xong hiệp! | Sông Hiệp | 2 | Xong hiệp. | có |
| `sfx.session.last.one.02` | Cái cuối nào. | Tái quyền nào! | 2 | Cái cuối nào? | có |
| `sfx.session.last.two.01` | Còn hai. | Tuần 2 | 1 | Còn 2 | có |
| `sfx.session.slowing.02` | Đang chậm lại, giữ form. | Đăng chậm lại giữ form. | 4 | Đang chậm lại giữ form. | có |
| `sfx.session.slowing.near.01.left2` | Đang chậm lại. Còn hai. | Đăng chậm lại, còn 2. | 1 | Đang chậm lại, còn 2. | có |

Tỉ lệ khớp sau cổng: 98% (50 clip).

## Còn nghi (anh Sơn nghe)

- `num.2`: Hai. — máy nghe: Hi!

## R18: thêm một clip (ADR-0028)

`voice-packs` run 50899260751, chỉ xin `line.session.recount.01`. Mục này viết tay từ báo cáo của run đó.

| Clip | Câu | Số lần đọc | Máy nghe sau | Khớp |
|---|---|---|---|---|
| `line.session.recount.01` | Chưa rõ nhịp, mình đếm lại nhé. | 2 | Chưa rõ nhịp, mình đếm lại nhé. | có |

Run đó cũng tự đọc lại ba clip cũ mà lần nghe này không khớp: `num.2`, `num.7`, `flow.restStart`. `num.7` sau 6 lần đọc nghe thành "Bày",
kém bản cũ, nên cả ba **được trả về bản R14-web**; gói giọng chỉ thêm đúng một clip. Máy nghe không ổn định giữa hai lần chạy (bản cũ của
`num.7` khớp ở R14, không khớp ở run này: "Bài"), nên "Bảy." cũng đáng để anh Sơn nghe.
