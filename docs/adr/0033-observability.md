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
    Hai chỗ người phản biện của R24 bắt được: một khung trống mỗi 1,9 giây làm thẻ nói "giữ yên một chút" suốt lúc gối đang chạm sàn; nay điều
    thấy được là sai thì đứng trước "đang canh lại". Và hông sụp ngay từ tư thế giữ thì thẻ bảo "xoay người", vì thân chống cao trong hình giống
    máy đặt phía trước; nay góc máy chỉ đổi trong vòng 5 giây sau khi đồng hồ còn chạy (`bodyMoved`) thì lý do là tư thế, không phải máy.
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
    - **Số 8°.** Đo lại ở R24 trên 5 người chống gối, 4 người hông chạm sàn (dưới đây): giữ nguyên 8.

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

    **Đo lại ngưỡng 8° và sửa lời an toàn bị mất (R24, QC-R23 mục 5.5).** Công cụ: `yarn tsx tools/fixtures/restAngle.ts`. Khớp ở
    `fixtures/_prone/` (split `study`, không bao giờ chấm điểm), nguồn trong `docs/ASSET_LICENSES.md`. Góc vai, hông, gối; dấu cộng là hông nằm
    dưới đường; chỉ tính khung có gối chạm sàn vì ngưỡng chỉ được hỏi ở đó.

    | Tư thế | Người | Khung | p5 / p50 / p95 từng người | Mép về phía bên kia |
    |---|---|---|---|---|
    | Chống gối, thân thẳng | 5 | 3.082 | mmfit-w19: −44,4 / −13,6 / −2,1; 154390-a: −23,0 / −11,6 / −2,1; 154390-b: −7,8 / −6,2 / −3,8; 154450-a: −31,9 / −15,4 / −7,0; 154524-a: −39,9 / −22,5 / −8,8 | p95 cao nhất **−2,1°** (một khung cao nhất 7,6°) |
    | Hông chạm sàn | 4 có số, 1 không | 295 | 840093: 11,3 / 12,7 / 13,5; 154524-a: 4,6 / 19,7 / 32,3; 154524-b: 35,4 / 36,7 / 39,8; 154524-c: 70,0 / 75,2 / 76,7; 923591: gối không khi nào đọc là chạm sàn | p5 thấp nhất **4,6°** |

    - **Hai phân bố cách nhau 6,7°** (từ −2,1 tới 4,6). Lấy từng khung thì có chồng: chống gối lên tới 7,6, hông chạm sàn xuống dưới 4,6.
    - **Giữ 8°.** Thử từng ngưỡng sau 8 giây giữ tốt. Trên bộ dò của app, `pushup-mmfit-w19-s2` bị nhắc oan ở mọi ngưỡng tới 7, và
      `plank-dvids-840093-a` mất lời an toàn từ 12. Khoảng đúng cả hai phía là 8–11; 8 ở phía giữ lời an toàn. Các đoạn mới cho cùng kết quả ở
      mọi ngưỡng từ 0 tới 16, nên không kéo con số đi đâu cả.
    - **Tay thẳng** (5 người): gối không chạm sàn ở khung nào, không đoạn nào bị nhắc.
    - **Cái làm mất lời an toàn không phải là 8°.** Hông chạm sàn mà thân trên chống cao thì trong hình thân ngắn lại, vai rộng ra: đúng dấu hiệu
      của máy đặt phía trước. Sau khoảng 1,5 giây engine báo sai góc máy và **ngừng xét mọi luật**, còn lời an toàn cần 2 giây. Nó mất ở 3 trong
      5 đoạn mới (154524-prop, 154524-cobra-c, 923591), với hông võng 27–79° tới cổ chân.
    - **Sửa** (`engine.ts` `onViewBlocked`): trong 5 giây sau khi đồng hồ còn chạy (`HOLD_DANGER_MS`), luật mức `danger` vẫn được xét lúc góc máy
      bị coi là sai; đang có lỗi nguy hiểm thì xét tới khi hết. Lời nhắc nhẹ thì không, vì góc đo lúc đó không đủ tin. Chưa giữ lần nào thì vẫn
      không xét. Bài đếm rep không đổi. 5 giây là tổng của ba khoảng chờ có sẵn (đồng hồ 0,7; góc máy 1,5; luật võng nhiều 2,0 = 4,2) làm tròn
      lên, không lấy từ clip nào. Tư thế chỉ lướt qua (giữ chưa tới 0,7 giây) không mở lại 5 giây đó.

    | Sau 8 giây giữ tốt, hông chạm sàn | Trước (`main`) | Sau |
    |---|---|---|
    | `plank-dvids-840093-a` (bộ dò của app) | 2,0 giây | 2,0 giây |
    | 154524-cobra-a, -cobra-b | 2,4; 2,0 giây | 2,4; 2,0 giây |
    | 154524-cobra-c, 923591-cobra | không có | 2,0; 2,0 giây |
    | 154524-prop | không có | 3,3 giây |
    | 6 đoạn chống gối mới, 3 clip `mmfit-w19` (bộ dò của app), 5 đoạn tay thẳng | không báo | không báo |

    Chạy như plank trên 114 clip `mp-full`, một mình và sau 8 giây giữ (228 lượt): 4 lượt ở 3 clip có thêm lời an toàn, đều là người đang làm
    việc khác (`neg-mmfit-w19-floor-stretch`, `situp-mmfit-w16-s3`, `situp-wmc-nesnad-a`), 224 lượt như cũ.

    **Cái giá, và chỗ còn sót** (phản biện độc lập của R24):
    - Người giữ xong rồi **chuyển thẳng** sang giãn cơ nằm sấp hay ngồi sàn có thể nghe lời an toàn: ghép tư thế giữ với các clip âm cho
      121 trên 1.984 lượt (`main`: 83), và 123 trên 1.312 khi chuyển từ từ (`main`: 63). Nghỉ quá 5 giây rồi mới giãn thì bằng `main`. Hai
      trường hợp này không tách được bằng góc hay bằng thời gian: lời báo thừa tới sau 1,0–3,7 giây, lời báo đúng sau 1,1–3,1 giây.
      Chọn báo thừa hơn là bỏ sót; câu nói là "Dừng lại chút… nâng hông lên hoặc nghỉ", người đang nghỉ thì không phải làm gì.
    - Vẫn còn đoạn hông sụp không có lời khi hình bị che lặp lại (0,7–0,8 giây không thấy ai trong mỗi 2 giây) hoặc lật gương ở góc chéo. Qua 80
      biến thể mỗi đoạn, có lời ở: cobra-c 54 (`main`: 4), 923591 64 (`main`: 2), prop 72 (`main`: 24), cobra-b 72 (`main`: 46), cobra-a 72 và 840093 66 (`main` như vậy).
    - `prone-dvids-283728-sag` là hông võng mà gối còn cao, dài 0,8 giây: ngắn hơn 2 giây của luật nên không có lời, trước và sau như nhau.

    Giới hạn: khớp của 8 nguồn mới do MediaPipe chạy bằng Python đọc, không phải bộ dò trên điện thoại (cùng tệp mô hình; ở ba clip gối có cả hai,
    p50 lệch 0,0–0,3°, p95 lệch 0,1–0,5°; riêng `w19-s2` đọc bằng Python thì còn bị nhắc nhẹ ở 8 và 9, trên bộ dò của app thì không). Người chống gối là chống đẩy bằng gối, chưa có plank gối giữ yên. Người hông chạm sàn đa số chống tay
    thẳng. Hai người (154390-b: 8 khung, 923591: 0 khung) hầu như không góp vào phân bố. Bốn nguồn có nhiều người trong hình, đã cắt lấy một
    người. Kịch bản quay còn thiếu: `docs/fixtures/RECORDING_SCRIPT.md`, mã P1–P3.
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
15. **Đồng hồ bài giữ cần thấy đủ số khung (R24, QC-R23 mục 5.6).** Từ R23, khoảng trống ngắn hơn 0,7 s được tính bù khi người tập
    hiện lại đúng tư thế. Nhưng không có mức sàn: cứ 11 khung mới thấy người một lần thì đồng hồ vẫn chạy 39,7 trên 40 giây. Nay xét 3 giây gần
    nhất (`HOLD_SIGHT_MS`), đếm số khung nói được là đúng hay sai tư thế:
    - dưới **1/3** (`HOLD_MIN_SIGHT`): đồng hồ dừng, khoảng trống không được tính bù, thẻ nói lý do bằng câu đã có ("Chưa thấy bạn", "chưa thấy rõ
      bàn chân");
    - đã dừng thì phải thấy lại từ **1/2** (`HOLD_BACK_SIGHT`) mới chạy tiếp.

    Tổng kết ghi số giây đó là do camera, và gợi ý buổi sau không bớt vì nó (ADR-0034). Thấy từ 1/3 tới 1/2 thì giờ vẫn tính, còn gợi ý ghi là
    camera thấy chưa đủ để nhận xét (luật "dưới một nửa" có từ R23). Vắng hẳn từ 0,7 s trở lên vẫn như trước: đồng hồ dừng, và chạy lại ngay khi
    người tập trở lại; chỉ khoảng vắng đó mới xoá 3 giây đã đếm, một chuỗi khoảng vắng ngắn hơn thì không.
    *Vì sao hai mức.* Bản đầu của R24 chỉ có một mức 1/2. Người phản biện độc lập cho thấy ở quanh 50 % đồng hồ bật tắt 20–70 lần trong 45 giây; với
    hai mức là 1–4 lần. Họ cũng tìm ra những nhịp (1 khung trong 8 tới 23, ở 8–30 hình mỗi giây) mà bản đầu vẫn tính đủ giờ; nay giữ được 1,5–2,4
    trong 45 giây và tổng kết nói do camera.
    *Mức sàn lấy từ đâu:* đo bằng `yarn tsx tools/fixtures/holdSight.ts` trên 28 clip người thật ở tư thế sấp (4 plank, 24 chống đẩy, tập dev), với bộ dò
    app đang dùng (`mp-full`): 26 clip thấy đủ ở mọi khung; cửa sổ 3 giây tệ nhất là 59 % (`pushup-mmfit-w20-s2`). ML Kit: tệ nhất 98 %. `mp-lite`, app không dùng,
    có một clip xuống 25 %. Trường hợp QC nêu là 4 % (1 trong 23 khung). Hai mức nằm trong khoảng trống giữa hai nhóm; với bộ dò của app không clip thật nào chạm tới. **Giới hạn:** chỉ có 4
    clip plank của 2 nguồn quay; phần còn lại là chống đẩy, cùng dáng nằm và cùng các khớp cần thấy. Ở 10 hình mỗi giây, thấy 1 trong 11 khung,
    chữ "đang dừng" còn nháy (đồng hồ không cộng giây nào).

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
