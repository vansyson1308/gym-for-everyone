# Cổng nghe máy của gói giọng (MS-18)

Máy nghe: faster-whisper large-v3 (int8, CPU). Khớp = lời chép, sau chuẩn hoá, trùng câu gốc từng âm tiết.

## Tỉ lệ khớp trên gói đã commit, theo cách đưa clip vào

| Cách | Mọi clip | Clip < 1 s | Clip ≥ 1 s |
|---|---|---|---|
| `pad` | 95% (55) | 94% (36) | 95% (19) |
| `repeat` | 78% (55) | 86% (36) | 63% (19) |
| `carrier` | 44% (55) | 36% (36) | 58% (19) |

Cách dùng cho cổng (luật: tỉ lệ cao nhất, hoà thì cách đơn giản hơn): `pad`.

## Câu làm lại

| Clip | Câu | Máy nghe trước | Số lần đọc | Máy nghe sau | Khớp |
|---|---|---|---|---|---|
| `flow.restStart` | Nghỉ chút, thở đều nhé. | Nghỉ chút thời điểm nhé. | 6 | Nghỉ chút, thở đều nhé. | có |
| `line.session.recount.01` | Chưa rõ nhịp, mình đếm lại nhé. | — | 2 | Chưa rõ nhịp, mình đếm lại nhé. | có |
| `num.2` | Hai. | Hi! | 6 | Hi! | **không** |
| `num.7` | Bảy. | Bài | 6 | Bày | **không** |

Tỉ lệ khớp sau cổng: 96% (56 clip).

## Còn nghi (anh Sơn nghe)

- `num.2`: Hai. — máy nghe: Hi!
- `num.7`: Bảy. — máy nghe: Bày
