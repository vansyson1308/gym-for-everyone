# Cổng nghe máy của gói giọng (MS-18)

Máy nghe: faster-whisper large-v3 (int8, CPU). Khớp = lời chép, sau chuẩn hoá, trùng câu gốc từng âm tiết.

## Tỉ lệ khớp trên gói đã commit, theo cách đưa clip vào

| Cách | Mọi clip | Clip < 1 s | Clip ≥ 1 s |
|---|---|---|---|
| `pad` | 96% (56) | 97% (36) | 95% (20) |
| `repeat` | 77% (56) | 83% (36) | 65% (20) |
| `carrier` | 48% (56) | 42% (36) | 60% (20) |

Cách dùng cho cổng (luật: tỉ lệ cao nhất, hoà thì cách đơn giản hơn): `pad`.

## Câu làm lại

| Clip | Câu | Máy nghe trước | Số lần đọc | Máy nghe sau | Khớp |
|---|---|---|---|---|---|
| `cue.hips-up-now` | Hông võng nhiều, nâng hông lên hoặc nghỉ. | Hông võng nhiều, nâng hông lên hoặc nghỉ. | 2 | Hông võng nhiều, nâng hông lên hoặc nghỉ. | có |
| `flow.go` | Bắt đầu! | Bắt đầu! | 1 | Bắt đầu! | có |
| `flow.restOver` | Hết giờ nghỉ. Vào tư thế nào. | Hết giờ nghỉ, vào tư thế nào? | 1 | Hết giờ nghỉ, vào tư thế nào? | có |
| `flow.restStart` | Nghỉ chút, thở đều nhé. | Nghỉ chút thời điểm nhé! | 6 | Nghỉ chút, thở đều nhé. | có |
| `flow.workoutDone` | Xong buổi tập rồi. Làm tốt lắm! | Xong buổi tập rồi, làm tốt lắm | 1 | Xong buổi tập rồi, làm tốt lắm. | có |
| `line.session.hold.done.01` | Xong! Hạ xuống nghỉ. | Xong, hạ xuống nghỉ. | 2 | Xong, hạ xuống nghỉ. | có |
| `line.session.hold.done.02` | Đủ giờ rồi, nghỉ thôi. | Đủ giờ rồi, nghỉ thôi. | 4 | Đủ giờ rồi nghỉ thôi | có |
| `line.session.hold.half.01` | Được nửa thời gian rồi. | Được nửa thời gian rồi. | 1 | Được nửa thời gian rồi. | có |
| `line.session.hold.half.02` | Nửa chặng rồi, thở đều. | Nửa chặng rồi, thở đều | 1 | Nửa chặng rồi, thở đều | có |
| `line.session.recount.01` | Chưa rõ nhịp, mình đếm lại nhé. | Chưa rõ nhịp, mình đếm lại nhé. | 1 | Chưa rõ nhịp, mình đếm lại nhé. | có |
| `num.1` | Một. | 1. | 1 | 1. | có |
| `num.10` | Mười. | 10. | 1 | 10. | có |
| `num.11` | Mười một. | 11. | 1 | 11. | có |
| `num.12` | Mười hai. | 12. | 1 | 12. | có |
| `num.13` | Mười ba. | 13. | 1 | 13. | có |
| `num.14` | Mười bốn. | 14. | 1 | 14. | có |
| `num.15` | Mười lăm. | 15. | 1 | 15. | có |
| `num.16` | Mười sáu. | 16. | 1 | 16. | có |
| `num.17` | Mười bảy. | 17. | 2 | 17. | có |
| `num.18` | Mười tám. | 18. | 1 | 18. | có |
| `num.19` | Mười chín. | 19. | 1 | 19. | có |
| `num.2` | Hai. | Hi! | 6 | Hi! | **không** |
| `num.20` | Hai mươi. | 20. | 1 | 20. | có |
| `num.3` | Ba. | 3. | 1 | 3. | có |
| `num.4` | Bốn. | 4. | 1 | 4. | có |
| `num.5` | Năm. | 5. | 1 | 5. | có |
| `num.6` | Sáu. | 6. | 6 | 6. | có |
| `num.7` | Bảy. | Bảy | 6 | Bảy | có |
| `num.8` | Tám. | 8. | 5 | 8. | có |
| `num.9` | Chín. | Chín | 2 | Chín | có |
| `safety.prefix` | Dừng lại chút. | Dừng lại chút. | 1 | Dừng lại chút. | có |
| `safety.start.single-leg-squat.1` | Đứng cạnh tường hoặc ghế chắc để vịn. | Đứng cạnh tường hoặc ghế chắc để vịn. | 3 | Đứng cạnh tường hoặc ghế chắc để vịn. | có |
| `safety.start.single-leg-squat.2` | Gối đau thì dừng lại. | Gối đau thì dừng lại. | 2 | Gối đau thì dừng lại. | có |
| `safety.start.step-down.1` | Dùng bục thấp. | Dùng bục thấp. | 3 | Dùng bục thấp. | có |
| `safety.start.step-down.2` | Đứng cạnh tường hoặc ghế chắc để vịn. | Đứng cạnh tường hoặc ghế chắc để vịn. | 3 | Đứng cạnh tường hoặc ghế chắc để vịn. | có |
| `safety.start.step-down.3` | Gối đau thì dừng lại. | Gối đau thì dừng lại. | 2 | Gối đau thì dừng lại. | có |
| `sfx.session.count.half.01` | Được nửa rồi. | Được nửa rồi. | 5 | Được nửa rồi | có |
| `sfx.session.count.half.02` | Qua nửa hiệp rồi. | Qua nửa hiệp rồi. | 1 | Qua nửa hiệp rồi. | có |
| `sfx.session.count.half.03` | Nửa chặng rồi, giữ nhịp. | Nửa chặng rồi, giữ nhịp. | 1 | Nửa chặng rồi, giữ nhịp. | có |
| `sfx.session.count.plain.02` | Tốt. | Tốt | 1 | Tốt | có |
| `sfx.session.count.plain.03` | Giữ nhịp này. | Giữ nhịp này. | 2 | Giữ nhịp này. | có |
| `sfx.session.count.plain.04` | Đều lắm. | Đều lắm. | 6 | Đều lắm. | có |
| `sfx.session.count.plain.05` | Thở đều nhé. | Thở đều nhé! | 6 | Thở đều nhé! | có |
| `sfx.session.done.01` | Xong hiệp! | Xong hiệp. | 2 | Xong hiệp. | có |
| `sfx.session.done.02` | Hết hiệp, nghỉ thôi. | Hết hiệp nghỉ thôi | 1 | Hết hiệp, nghỉ thôi. | có |
| `sfx.session.done.03` | Đủ rồi, làm tốt lắm. | Đủ rồi làm tốt lắm | 1 | Đủ rồi, làm tốt lắm. | có |
| `sfx.session.last.one.01` | Còn một. | Còn một | 1 | Còn một. | có |
| `sfx.session.last.one.02` | Cái cuối nào. | Cái cuối nào? | 2 | Cái cuối nào? | có |
| `sfx.session.last.one.03` | Một cái nữa là xong. | Một cái nữa là xong. | 1 | Một cái nữa là xong. | có |
| `sfx.session.last.two.01` | Còn hai. | Còn 2 | 1 | Còn 2 | có |
| `sfx.session.last.two.02` | Còn hai cái nữa thôi. | Còn hai cái nữa thôi. | 1 | Còn hai cái nữa thôi. | có |
| `sfx.session.last.two.03` | Hai cái cuối, chắc tay. | Hai cái cuối, chắc tay. | 1 | 2 cái cuối chắc tay. | có |
| `sfx.session.slowing.01` | Đang chậm lại. | Đang chậm lại. | 1 | Đang chậm lại. | có |
| `sfx.session.slowing.02` | Đang chậm lại, giữ form. | Đang chậm lại giữ form. | 4 | Đang chậm lại giữ form. | có |
| `sfx.session.slowing.near.01.left1` | Đang chậm lại. Còn một. | Đang chậm lại, còn một. | 1 | Đang chậm lại, còn một. | có |
| `sfx.session.slowing.near.01.left2` | Đang chậm lại. Còn hai. | Đang chậm lại, còn 2. | 1 | Đang chậm lại, còn 2. | có |

Tỉ lệ khớp sau cổng: 98% (56 clip).

## Còn nghi (anh Sơn nghe)

- `num.2`: Hai. — máy nghe: Hi!
