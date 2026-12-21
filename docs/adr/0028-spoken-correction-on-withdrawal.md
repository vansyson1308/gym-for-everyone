# ADR-0028: HLV nói lại khi một số đã đọc bị rút

- Trạng thái: **Đề xuất, đạt mọi điều kiện đo** (R18); chờ anh Sơn duyệt câu khi nghe. Viết **trước** mã và trước khi đo; mục "Kết quả" điền sau.
- Liên quan: ADR-0020 (số hiện = xác nhận + đang giữ; luật 5 rút số), ADR-0015 (gói giọng), ADR-0027 (bớt số ảo ở engine),
  `docs/MVP_CHECKLIST.md` A3–A6, E5.

## Bối cảnh

HLV đọc số ngay khi số hiện lên, kể cả khi engine chưa xác nhận. Trên clip âm dev (`scan-count-ux`, `main` @ `9238b67`): 10/48
lượt nghe "Một." (12 lần), 9 lần số bị rút sau 2,80–6,10 s, 3 lần clip hết trước hạn rút. Khi rút, màn hình ghi "Chưa rõ nhịp,
mình đếm lại nhé." nhưng **giọng im lặng** (ADR-0020 luật 5: "không giọng"). Người tập đứng xa máy, không nhìn màn hình, vẫn tin là
mình đã có một rep.

## Quyết định

1. Khi luật 5 của ADR-0020 rút số và **số đó đã được đọc**, HLV nói một câu ở đúng khung rút: **"Chưa rõ nhịp, mình đếm lại nhé."**
   Cùng chữ với dòng trên màn hình, để tai và mắt nhận một thông tin.
2. Mỗi lần rút một câu. Số chưa đọc (câu an toàn đã chiếm chỗ) thì không nói.
3. Câu an toàn của cùng khung vẫn thắng: khi đó câu sửa bị bỏ, màn hình vẫn ghi.
4. Câu sửa không mang số (`rep: null`), nên A4 và clip phát lại không đếm nó.
5. Không đổi lúc hiện số, lúc đọc số và hạn 2800 ms.

Đây sửa một dòng của ADR-0020 luật 5 ("Khi rút: không giọng, không chê"): nay có giọng, vẫn không chê.

## Phương án khác

| Phương án | Vì sao không chọn |
|---|---|
| Hoãn câu đếm đầu | E5 chỉ cho số đầu trễ ≤ 0,3 s và A4 đòi câu ở đúng khung số lên. Engine huỷ sớm nhất 1,2 s sau khi hiện số (đo ở ADR-0020), nên hoãn 0,3 s không chặn được lượt nào |
| Không đọc số chưa xác nhận | A4 rơi (48/48 clip đọc rep 1 và 2 nhờ đọc sớm) |
| Đọc "Một" bằng giọng dè dặt hơn | Nghe không rõ khác gì, và số vẫn không được sửa khi rút |
| Câu riêng khi còn rep đã xác nhận (rút từ 6 về 5) | Hiếm (chỉ sau khi hiệp đã đóng vì nghỉ lâu); thêm câu, thêm clip, chưa có số đo nào cần |

## Cách đo và điều kiện nhận (viết trước)

`scan-count-ux` thêm hai số: trên clip dương, số câu sửa; trên clip âm, số lần rút một số đã đọc mà **không** có câu sửa ở đúng khung.

- A3 = 0, A4 = 48/48, A5 = 0 như `main`; **0 câu sửa** trên 48 clip dương.
- Clip âm: 0 lần rút mà không có câu sửa; số lượt nghe "Một" không nhiều hơn `main`; tổng kết 0/48.
- E5 (`viral.spec`) không lùi.
- Câu mới có clip giọng qua cổng nghe của `voice-packs.yml`; chỉ sinh đúng clip đó.

**Luật dừng:** một điều kiện trượt thì không thêm câu, ghi số. Không sinh được clip giọng thì ghi `BLOCKED` và bỏ câu khỏi nội dung
(không để câu có chữ mà không có tiếng).

## Hệ quả

- Người nghỉ giữa hiệp rồi cử động lẻ có thể nghe "Một." rồi câu sửa. Có thể thấy phiền nếu lặp nhiều; `scan-count-ux` báo số câu sửa
  nhiều nhất trong một lượt.
- App native hiện chỉ hiện số đã xác nhận nên không bao giờ rút số; không đổi gì ở đó.
- Câu tiếng Việt mới cần anh Sơn duyệt khi nghe.

## Kết quả

`bun apps/web-demo/scripts/scan-count-ux.ts` (48 lượt dương, 48 lượt âm; engine không đổi so với `main`):

| Số | `main` @ `9238b67` | R18 |
|---|---|---|
| A3 · A4 · A5 | 0 · 48/48 · 0 | 0 · 48/48 · 0 |
| Câu sửa trên clip dương | — | **0** |
| Lượt âm nghe một số ảo | 10/48 (12 số) | 10/48 (12 số) |
| Số đã đọc bị rút mà HLV im | **9** | **0** (9 câu sửa, nhiều nhất 2 trong một lượt) |
| Số còn trên màn khi clip hết | 3 | 3 (chưa tới hạn rút) |
| Tổng kết khác 0 | 0/48 | 0/48 |

Luật này **không làm "Một" ảo ít đi**: việc đó thuộc ADR-0027 và chưa sửa được. Nó chỉ bảo đảm số ảo nào bị rút cũng được nói lại.

Clip `line.session.recount.01`: `voice-packs` run 50899260751, khớp sau 2 lần đọc (`docs/voice-asr.md`). Run đó cũng tự đọc lại ba clip cũ;
chúng được trả về bản trước, nên gói giọng chỉ thêm đúng một clip. E5 (`viral.spec`, CI 50902306110):
trung vị 5 lượt 2736 ms, hạn 3033 ms, như `main` (2737 ms).
