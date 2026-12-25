# ADR-0033: Phân biệt "đếm được" với "quan sát đủ để nhận xét"

- Trạng thái: **đề xuất, đã cài ở R21**, chờ PM.
- Liên quan: ADR-0010 (bằng chứng hiệp), ADR-0024 (lỗi theo rep).
- Code: `packages/core/src/observe.ts`, `packages/session/src/coverage.ts`, chữ ở `content/coach/session/lines.json` (`coverage`).

## Bối cảnh

Trước R21, rep không có lỗi nào được báo thì tính là đạt form, kể cả khi bàn chân nằm ngoài khung. Màn tổng kết nói "Không có lỗi nổi bật.
Làm tốt lắm!". Không thấy lỗi và không nhìn thấy là hai chuyện khác nhau.

## Quyết định

1. Một bộ quan sát riêng đọc **cùng khung hình** với engine và ghi: mỗi thứ app có thể nhận xét (độ sâu, từng luật form) cần khớp nào, và
   khớp đó có được thấy đủ lâu không. Bộ đếm không biết nó tồn tại: `counter.ts` và `checkExercise.ts` 0 dòng diff.
2. Sáu trạng thái: `observable`, `partial`, `unobservable`, `unsupportedView`, `trackingLost`, `recalibrating`.
3. Một rep **quan sát đủ** khi mọi thứ góc máy này phải thấy đều được thấy ≥ 80 % thời gian cần. Chỉ rep quan sát đủ mới có điểm, có đạt
   form, và có nhận xét.
4. Tổng kết nói ba số riêng: đếm được, quan sát đủ, và lý do phần còn lại ("4 lần chưa rõ bàn chân."). Mẫu số của đạt form là số rep quan
   sát đủ. Không có nhận xét thì ghi "Trong 8 lần quan sát đủ, chưa thấy điều gì cần nhắc."
5. Khi đang tập mà không thấy đủ: một thẻ trung tính trên màn nói bộ phận nào và phải làm gì. Ưu tiên thấp nhất, không có giọng nói.
6. **Một góc máy cho cả rep** (sửa sau phản biện độc lập): lấy góc được ước lượng lâu nhất trong rep. Góc nhảy qua lại không làm một luật
   biến mất khỏi danh sách phải thấy.
7. **Độ sâu chỉ xét ở góc chính của bài.** Squat đếm được cả từ phía trước, nhưng góc gối nhìn từ trước bị thu ngắn nên không nhận xét độ
   sâu ở góc đó. Rep mà không còn điều gì HLV được phép nói thì ghi "góc máy này không cho thấy", không tính là quan sát đủ.
8. **Lời sửa chỉ lấy từ rep quan sát đủ.** Lỗi mức `danger` thì luôn giữ.
9. **Rep hiện mà chưa xác nhận** (ADR-0020) khi dừng sớm: tổng kết nói số đó và vì sao chưa tính, không thoát im lặng.
10. Thẻ chia sẻ chỉ in tỉ lệ đạt form khi **mọi** rep đều quan sát đủ.

11. **Bài giữ (plank), thêm ở R23.** Đồng hồ chỉ chạy khi người tập ở đúng tư thế giữ. Lúc nó đứng, cạnh số giây luôn có chữ "đang dừng", và
    thẻ trên màn nói **vì sao**. Lỗi của máy quay không bao giờ được nói thành lỗi của người tập:

    | Vì sao đồng hồ đứng (`packages/core/src/holdStop.ts`) | Thẻ nói |
    |---|---|
    | không thấy ai | vào lại khung hình |
    | góc máy không đo được | xoay nghiêng với máy |
    | thiếu một khớp mà đồng hồ cần | chưa thấy rõ **bàn chân** (hoặc tay…), để máy xa thêm |
    | thấy đủ khớp và tư thế sai | cần gối rời sàn và thân thẳng |
    | máy đọc dưới khoảng 4 hình mỗi giây | đóng bớt ứng dụng và thẻ khác |

    **Đồng hồ dừng thì luôn có một dòng lý do** (R24, QC-R23 M4), ngay từ khung đầu tiên nó dừng: bộ đếm đã chờ 700 ms trước khi dừng nên không
    cần chờ thêm. Hai lý do thay nhau từng khung (gối chạm sàn, chân lúc thấy lúc không) thì nói lý do gặp nhiều hơn trong 3 giây gần nhất, và
    một dòng ở lại ít nhất 3 giây nếu còn đúng. Dòng này đứng trước lời chỉnh tư thế, sau lời an toàn; đồng hồ chạy lại thì mất ngay. Trước đó
    mỗi lý do phải kéo dài liền 0,8 giây mới được nói, nên hai lý do thay nhau thì không lý do nào được nói.
    Tổng kết nói số giây đồng hồ không chạy theo từng lý do, khi từ 5 giây trở lên. Màn chuẩn bị nói trước điều kiện của đồng hồ. Lỗi kéo dài thì
    lời sửa trên màn ở lại tới khi hết lỗi, và tổng kết nói số giây của lỗi đó. Lời an toàn đã đọc xong thì rời màn khi hết nguy hiểm.

    Ba điều sửa sau lượt phản biện 3 của R23:
    - **Luật võng, nhô hông chỉ xét khi gối rời sàn** (`when` trong `plank.json`, cùng góc và cùng ngưỡng với điều kiện của đồng hồ). Trước đó người
      hạ gối xuống giữa hiệp, thân vẫn thẳng, bị báo "hông võng nhiều" kèm lời an toàn. Luật võng nhiều không còn chờ đồng hồ chạy: người vào hiệp
      với hông đã võng nhiều vẫn nghe lời an toàn.
    - **Không thấy khác với thấy sai.** Vài khung hình thiếu một khớp thì đồng hồ không đứng và lỗi đang có không bị xoá: khoảng thiếu ngắn hơn
      `graceMs` được trả lại khi khớp hiện lại. Plank hoàn hảo mà mũi chân chập chờn 30 % số khung: trước giữ được 19–20 trong 40 giây, nay 40.
    - **Vào tư thế muộn không phải là đứt hiệp.** Thời gian trước lần giữ đầu tiên không tính là "đồng hồ không chạy".

    **Sửa ngày 25/12/2026 (QC-R23, lỗi S1): gối gần sàn không còn tắt luật võng hông.**
    - **Lỗi.** Cổng `when` ở trên tắt luật khi `kneeClearance` dưới 0,055. Người chống mũi chân để hông sụp xuống sàn thì gối cũng sát sàn (khớp
      thật, 0,8 giây đầu của `plank-dvids-840093-a`: 0,012–0,017). Lời an toàn mất đúng ở tư thế cần nó nhất: giữ tốt 8 giây rồi hông chạm sàn
      20 giây, không lỗi nào được báo. Gối chập chờn quanh ngưỡng còn làm 2 giây chờ của luật võng nhiều bị tính lại từ đầu.
    - **Sửa.** `plank.hipSag` và `plank.hipSagSevere` có thêm `restsAt` (`formRules.ts`). Khi gối chạm sàn, luật không tắt mà đọc đường vai, hông,
      **gối**. Thẳng trong 8° là plank bằng gối: không lỗi. Cong hơn là hông đã sụp: đường vai, hông, cổ chân được xét như cũ, cùng con số và cùng
      ngưỡng, nên lỗi bắt đầu lúc gối còn cao không bị tính lại. Riêng luật võng nhiều, lúc gối chạm sàn chỉ xét sau khi đã vào tư thế giữ: trước
      đó các khung hình ấy là người nằm chờ, nên coi là chưa đo được (không báo, cũng không xoá lỗi đang đếm). `plank.hipPike` giữ nguyên.
    - **Vì sao không đo thẳng tới gối như `bentAt` của chống đẩy.** Ở chính các khung hình hông chạm sàn đó, đường tới gối chỉ lệch 11,5–13,7°
      (tới cổ chân 25,6–27,8°), dưới ngưỡng 25° của lời an toàn. Đường tới gối vì vậy chỉ dùng để tách plank bằng gối khỏi hông sụp.
    - **Số 8°.** Thân thẳng đọc tới gối cao nhất 4,2° (bốn clip plank), 0,5° và 7,6° (chống đẩy bằng gối `pushup-mmfit-w19-s1`, `-s2`); hông chạm
      sàn đọc từ 11,5°. Thử từng độ: ca của QC báo đúng với 2–11, hai clip gối không báo gì với 8–13. Chọn 8, nghiêng về phía giữ lời an toàn.
      Phía hông sụp mới chỉ có một clip, 24 khung hình.

    | Ca đo trên khớp thật (`plankKnees.test.ts`) | Trước (`f63dc83`) | Sau |
    |---|---|---|
    | Giữ 8 giây rồi hông chạm sàn 20 giây | không báo | lời an toàn sau 2,0 giây (bộ dò của QC: 2,07) |
    | Hông chạm sàn ngay từ đầu, chưa giữ lần nào | không báo | không báo |
    | Hạ gối, thân thẳng: bộ xem thử; `w19-s1`, `w19-s2` sau 8 giây giữ | 0 thẻ, 0 lời | 0 thẻ, 0 lời; đồng hồ đứng, lý do "tư thế" |
    | Võng 30°, gối quanh 0,060 (engine thấy lệch chuẩn 0,003), 5 seed | 2,17; 11,27; 4,47; 7,80; 2,17 giây | 2,17 giây cả 5 |
    | Võng 30°, gối ngay ngưỡng 0,055, 5 seed | không báo cả 5 | 2,17 giây cả 5; chưa giữ lần nào: 2,33–2,40 |
    | Võng 21–23°, gối gập 20–22° (gối dưới ngưỡng ở 560–564/575 khung) | thẻ sửa ở 0–5/575 khung | 566/575 |

    Còn lại: võng 21–23° mà gối gập 30–32° thì đường tới gối lệch dưới 8°, luật coi là plank bằng gối, trước và sau đều 0/575. Mọi clip
    `mp-full` trong `fixtures/` (114 clip, chạy theo bài của nó và như plank, 260 lượt): số rep và thời gian giữ không đổi. Danh sách lỗi chỉ
    khác ở 8 clip gập bụng khi chạy như plank (không phải cặp có nhãn), cả 8 trùng với `main` (`5c332c5`). 24 clip âm chạy như plank:
    `plank.hipSagSevere` 2 lần trước, 2 lần sau.
12. **Chống đẩy bằng gối (R23).** Hai luật về hông của chống đẩy đo đường vai, hông, cổ chân. Người chống bằng gối thì cẳng chân gập lại, nên trước
    R23 rep nào cũng bị báo "võng hông" (27/27 rep của ba clip dev). Nay gối gập quá 30° thì đường đó tính tới **gối** (`bentAt` trong
    `lineDeviation`). Góc đo vẫn là thân so với đùi. 30° không phải số chỉnh cho vừa: trên clip dev, người chống bằng mũi chân gập gối dưới 24°
    và người chống bằng gối gập trên 102° (90 % số khung), nên 30, 60 hay 90 cho cùng kết quả (có test). Số rep không đổi.
13. **Phần camera bỏ lỡ được nói ra, và không tính cho người tập (R23).** Trong hiệp đếm rep, bài cũng cần thấy vài khớp để đếm. Khi các khớp đó mất
    từ 5 giây trở lên, lúc nghỉ và ở tổng kết có một câu nói bao nhiêu giây, vì bộ phận nào (`countUnseen`, `BlindClock`). Rời khung hình sau
    rep cuối thì không tính. Gợi ý buổi sau dùng cùng con số (ADR-0034).
14. **Rep có lỗi đang thử nghiệm thì không được chứng nhận (R23).** Ba luật (`pushup.hipPike`, `squat.heelsLifting`, `squat.kneesCaving`) mới đo thử,
    HLV không nhắc (ADR-0024). Trước đó rep mắc đúng lỗi đó vẫn được tính "đạt form". Nay rep đó không đạt cũng không trượt: tổng kết ghi "có điều
    app mới đo thử, chưa đủ chắc để nhận xét". Trên clip dev: 10/205 rep chống đẩy, 7/290 rep squat.
15. **Đồng hồ bài giữ cần thấy ít nhất một nửa số khung (R24, QC-R23 mục 5.6).** Từ R23, khoảng trống ngắn hơn 0,7 s được tính bù khi người tập
    hiện lại đúng tư thế. Nhưng không có mức sàn: cứ 11 khung mới thấy người một lần thì đồng hồ vẫn chạy 39,7 trên 40 giây. Nay trong 3 giây
    gần nhất mà số khung nói được đúng hay sai tư thế ít hơn một nửa (`HOLD_MIN_SIGHT` 0,5; `HOLD_SIGHT_MS` 3000) thì khoảng trống không được tính bù,
    đồng hồ dừng, và thẻ nói lý do bằng câu đã có ("Chưa thấy bạn", "chưa thấy rõ bàn chân"). Tổng kết ghi số giây đó là do camera, và gợi ý buổi
    sau không bớt vì nó (ADR-0034). Vắng hẳn từ 0,7 s trở lên vẫn như trước: đồng hồ dừng, và chạy lại ngay khi người tập trở lại.
    *Mức sàn lấy từ đâu:* đo bằng `yarn tsx tools/fixtures/holdSight.ts` trên 28 clip người thật ở tư thế sấp (4 plank, 24 chống đẩy, tập dev), với bộ dò
    app đang dùng (`mp-full`): 26 clip thấy đủ ở mọi khung; cửa sổ 3 giây tệ nhất là 59 % (`pushup-mmfit-w20-s2`). ML Kit: tệ nhất 98 %. `mp-lite`, app không dùng,
    có một clip xuống 25 %. Trường hợp QC nêu là 4 %. Một nửa nằm giữa hai nhóm và trùng với mức mà gợi ý buổi sau đã dùng từ R23 ("thấy chưa tới nửa thời gian
    giữ thì không nhận xét"). **Giới hạn:** chỉ có 4 clip plank của 2 nguồn quay; phần còn lại là chống đẩy, cùng dáng nằm và cùng các khớp cần thấy.

## Ngưỡng (chọn trước khi đo, không chỉnh theo dữ liệu)

| Hằng số | Giá trị | Lý do |
|---|---|---|
| `SEEN_ENOUGH` | 0,8 | Mất tối đa một phần năm thời gian cần thấy. |
| `SEEN_SOME` | 0,3 | Dưới mức này coi như không thấy. |
| `MAX_FRAME_GAP_MS` | 250 | Khoảng trống dài hơn là lúc không ai quan sát. |
| `LIVE_WINDOW_MS` | 1200 | Đủ để thẻ không nhấp nháy. |
| `SETTLE_MS` | 700 | Sau khi mất dấu hoặc hình nhảy, chờ rồi mới xét. |
| `JUMP_TORSOS` | 0,6 | Người nhảy 3 m/s chỉ dời khoảng 1/5 thân trong 1/30 giây; 0,6 thân giữa hai khung là người khác hoặc lỗi dò. |

## Hệ quả

- Sáu clip xem thử: 0 lần nhảy, mọi rep đều quan sát đủ, nên số đạt form không đổi.
- Trên clip dev (chỉ là góc chụp của dữ liệu, không phải thước độ chính xác): quan sát đủ 223/373 rep squat, 203/205 chống đẩy, 60/60
  lunge, 125/125 gập bụng. 149 rep squat bị loại vì quay từ phía trước.
- **Giới hạn đã biết:** góc chéo vẫn được nhận xét như góc ngang. Tỉ lệ vai/thân không tách được hai góc này: clip lệch góc
  `pushup-mmfit-w19` có 0,23–0,26, còn các clip ngang nằm trong 0,04–0,27.
- Độ tin cậy là do bộ dò tự khai. Khớp bị che mà bộ dò vẫn tự tin thì lớp này không phát hiện được.
- Hai người trong khung: chỉ phát hiện khi hình nhảy từ người này sang người kia. Chưa thử với cảnh quay thật có hai người.
