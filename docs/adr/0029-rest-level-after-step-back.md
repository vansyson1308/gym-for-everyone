# ADR-0029: Mức nghỉ của tín hiệu độ cao hông bắt đầu lại khi người tập lùi ra xa

- Trạng thái: **Không nhận** (R18, việc 3, mục A8): trượt mục tiêu ở 6/30 lượt chính diện, engine không đổi. Viết **trước** mã và trước khi đo; "Kết quả" điền sau.
- Liên quan: ADR-0011 phụ lục R15-A8 (`BodyUnits` bắt đầu lại cửa sổ), ADR-0004 §2, ADR-0021, `docs/MVP_CHECKLIST.md` A8.

## Bối cảnh

A8: đứng gần máy (×1,3) 4 s, lùi ra (×0,65), squat ngay. Góc ngang đạt. Góc chính diện đếm đủ 6/6 nhưng số đầu trễ 0,97–1,0 s
(ngưỡng 0,5 s). Nguyên nhân đã ghi ở phụ lục R15-A8: tín hiệu `hipHeight` là một **khoảng cách trên ảnh**; lùi ra làm nó tụt một
nửa. Bộ đếm lấy mức nghỉ cũ (lúc đứng gần) làm đầu chu kỳ rep 1, nên cú lùi trông như phần xuống của một rep dài, và chu kỳ chỉ
đóng khi mức nghỉ mới ổn định.

Engine đã biết lúc nào người lùi ra: `BodyUnits` bắt đầu lại cửa sổ khi mọi đoạn xương cùng ngắn đi ít nhất một phần tư suốt 1 s
(`generation` tăng). Bộ đếm chỉ dùng tin đó cho đơn vị thân, không dùng cho mức nghỉ của chính tín hiệu.

## Quyết định (một luật chung, không hằng số mới)

Khi `BodyUnits` bắt đầu lại cửa sổ, với tín hiệu có `scale: rest` và **ngoài một hiệp đã mở**:

1. chu kỳ đang dở và mức nghỉ đo ở cỡ cũ bị bỏ;
2. bộ đếm đọc lại các khung của `BODY_UNIT_MIN_SPAN_MS` (1 s) gần nhất, đúng những khung mà đơn vị mới dựa vào, như thể hiệp bắt đầu ở
   khung đầu của chúng.

Chuỗi đang giữ (nếu có) không đụng tới: các luật giống nhau và khoảng cách cặp sẵn có tự quyết. Tín hiệu góc khớp không phụ thuộc cỡ
nên không đổi gì. Trong hiệp đã mở không đổi gì.

## Cách đo và điều kiện nhận (viết trước)

- **Mục tiêu:** kịch bản A8 (thân mô phỏng, 30 khung/s, σ 0 / 0,002 / 0,004 × seed 1–5, và 10 khung/s), góc ngang và góc chính diện:
  đủ **6/6**, số đầu trễ **≤ 0,5 s** ở mọi lượt, không lần huỷ nào.
- **Không lùi:** `r17Study.ts positives`, `phantom` và `f2-floor` không xấu hơn; G1–G7, `scan-count-ux` và mọi test qua. Bộ thử khó của
  ADR-0027 không nhiều lượt mở hiệp ảo hơn.
- **Test đổi:** `startRise.test.ts` cho phép góc chính diện trễ 1,5 s kèm chú thích đúng lỗi này; nếu nhận thì siết còn 0,5 s.

**Luật dừng:** trượt một điều kiện thì không vào engine, ghi số; không thêm luật thứ hai cho A8.

## Kết quả: trượt mục tiêu, không vào engine

`bun tools/fixtures/r18Study.ts a8`; mã ứng viên ở commit `301665d`, đã gỡ ở commit kế tiếp. Mọi ô đủ 6/6, 0 lần huỷ.

| Góc | Khung/s | `main`: số đầu so với hết rep 1 | Ứng viên | Lượt ≤ 0,5 s |
|---|---|---|---|---|
| ngang | 30 | −0,30 … −0,27 s | −0,30 … −0,27 s | 15/15 |
| ngang | 10 | −0,30 … −0,20 s | −0,30 … −0,20 s | 15/15 |
| chính diện | 30 | 0,97 … 1,00 s | 0,00 … 0,97 s | **12/15** (`main` 0/15) |
| chính diện | 10 | 1,00 … 1,00 s | −0,40 … 1,00 s | **12/15** (`main` 0/15) |

Luật đòi **mọi** lượt ≤ 0,5 s. 24/30 lượt chính diện đạt, 6 lượt vẫn trễ khoảng 1 s, nên theo luật dừng nó không vào engine. "Không lùi"
không đo vì mục tiêu đã trượt.

Vì sao 6 lượt trượt: tín hiệu độ cao hông đã qua bộ làm mượt, nên còn trôi vài khung sau cú lùi. Khi đơn vị thân bắt đầu lại sớm hơn một
khung, khung đầu được đọc lại vẫn cao (mức nghỉ 0,38 thay vì 0,27) và trở thành mức nghỉ sai. Bản mã đầu tiên không có tác dụng ở lượt
nào vì đúng lý do đó; bản đo ở trên đã bỏ một phần mười đầu của giây đọc lại (phần mà phân vị 90 của đơn vị thân vốn bỏ qua), một chi
tiết **không** có trong luật viết trước.
