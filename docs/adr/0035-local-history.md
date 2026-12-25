# ADR-0035: Lịch sử buổi tập trên máy: có phiên bản, cứu được, xoá được

- Trạng thái: **đề xuất, đã cài ở R21**, chờ PM.
- Liên quan: luật vàng 5 (riêng tư), ADR-0016 (PWA).
- Code: `packages/session/src/history.ts`, `apps/web-demo/src/lib/{localData,draft}.ts`,
  `apps/web-demo/src/components/HistoryPanel.tsx`.

## Quyết định

1. **Chỉ lưu khi được chọn.** Ô "Lưu trong máy buổi này và các buổi sau" tắt sẵn. Đã chọn thì các buổi
   **sau** tự lưu, **từng hiệp một**, nên cuộc gọi hay lần tải lại không làm mất phần đã tập. Bỏ chọn thì chỉ buổi đang xem rời lịch sử.
   Có lưu hay không được chốt **lúc buổi bắt đầu**; tích hay bỏ tích ở thẻ khác, hay bấm "đau", không đổi gì ở đây. Chỉ ô lưu ở tổng kết
   của chính buổi đó, hoặc việc xoá, mới đổi được.
   *Sửa ở R23:* trước đó ô ghi "Lưu kết quả buổi này" mà vẫn bật lưu cho mọi buổi sau, và nút "Lưu vào lịch sử" của thẻ "chưa lưu" cũng bật
   theo, kể cả khi người tập đã chọn không. Nay chữ ở ô nói đúng phạm vi, và nút kia chỉ lưu những buổi thẻ đang hiện.
2. **Chỉ có con số:** ngày, bài, kế hoạch, số đếm, số quan sát đủ, số đạt form, cảm nhận, giờ nghỉ, cách kết thúc. Không khung hình, không
   toạ độ khớp, không cân nặng. R23 thêm cho bài giữ: phần thời gian thấy rõ, số giây có lỗi, số giây ra khỏi tư thế, có lỗi nguy hiểm hay không (`hold`); cho mọi bài: số giây camera bỏ lỡ (`blindMs`), kèm nhịp một rep của hiệp đó khi có bỏ lỡ (`repMs`, R24) và số rep có thể đã mất trong lúc đó (`mayMiss`, R24), và số rep có lỗi đang đo thử (`unjudged`); và ở bản nháp:
   số thứ tự lớn nhất đã thấy lúc buổi bắt đầu (`base`), và (R24) buổi đó từng nằm trong lịch sử hay chưa (`shared`).
3. **Mỗi buổi một khoá.**

| Khoá | Nội dung |
|---|---|
| `gfe.workout.<mã buổi>` | một buổi, `version: 2`; giữ 200 buổi gần nhất |
| `gfe.history.keep` | lựa chọn lưu cho các buổi sau |
| `gfe.draft.v1` | buổi chưa quyết định lưu hay bỏ, và buổi có báo đau, chỉ trong thẻ này (`sessionStorage`) |
| `gfe.lang.v1` | ngôn ngữ, chỉ khi người dùng bấm đổi |

   Bản đầu của R21 để cả lịch sử trong một danh sách. Muốn ghi một buổi thì phải đọc và ghi lại cả danh sách, nên hai thẻ ghi gần nhau là
   mất buổi của nhau. Lượt phản biện 4 vá bằng cách lấy ra lần nữa trong 500 ms; lượt 5 làm mất buổi vừa tích **12/12 lần**. Mỗi buổi một
   khoá thì trình duyệt ghi từng buổi trọn vẹn, không còn gì để giẫm lên nhau. Định dạng danh sách chưa từng lên `main` nên không cần
   chuyển đổi.
4. **Bản nháp là một danh sách.** Bắt đầu buổi mới không đè buổi bị ngắt trước đó; thẻ "chưa lưu" hiện đủ các buổi, lưu hoặc bỏ cùng lúc.
   "Bỏ đi" chỉ bỏ những gì thẻ đang hiện; lịch sử không đổi.
   **Đây là ngoại lệ có chủ ý** của luật "không ghi gì khi chưa hỏi". Nó cần để một cuộc gọi hay lần tải lại không làm mất hiệp đã
   tập; nó chết cùng thẻ trình duyệt, chỉ có con số, và được nói rõ ở trang Riêng tư. Test riêng tư liệt kê từng trường được phép.
5. **Không nhân đôi, không lùi:** mã buổi = giờ bắt đầu + tên bài; lưu lại là ghi đè. Bản cũ hơn (ít hiệp hơn, chưa kết thúc, chưa trả lời
   cảm nhận) không bao giờ đè bản đầy đủ hơn; việc này xảy ra khi nhân đôi thẻ trình duyệt. **Bản có báo đau thắng mọi bản không có.**
   Mỗi buổi có số thứ tự (`order`): buổi nào trước, buổi nào sau không dựa vào một mình đồng hồ, vì đồng hồ máy có thể sai. Lúc chưa đọc
   được lịch sử thì chưa đánh số. Hai thẻ đếm riêng, nên (R23) buổi nào vào lịch sử muộn thì so với các buổi của **thẻ khác** bằng đồng hồ:
   số của chúng không nói gì về nhau. Trong một thẻ, tới lần tải lại, thì vẫn theo số thứ tự. Buổi có báo đau ghi thêm **lúc báo** (`hurtAt`), vì có thể báo ở tổng kết, sau khi đã tập buổi khác.
   Khi đọc cũng vậy: thẻ nhân đôi còn giữ bản cũ thì bản đầy đủ hơn trong lịch sử thắng.
6. **Chuyển đổi:** đọc mảng `gfe.history.v1` của R13 (bản đang chạy trên `main`), cho mỗi buổi một khoá rồi bỏ khoá cũ. Chuyển hết hoặc không
   chuyển gì: máy hết chỗ thì đọc tại chỗ, vẫn xoá được từng buổi. Plank của R13 không có số giây thì ghi "không ghi số giây".
7. **Hỏng thì nói.** Phần đọc được vẫn hiện; phần hỏng để nguyên tại chỗ, có trong file tải về, mất khi xoá lịch sử. Bộ nhớ đầy hoặc bị
   chặn: báo rõ là chưa lưu, và buổi đó chờ ở thẻ "chưa lưu". Không đọc được bộ nhớ trong chốc lát **không** phải là buổi đã bị xoá,
   cũng không phải lịch sử trống. Bỏ tích mà trình duyệt không cho xoá thì ô vẫn tích và nói rõ.
   Buổi do phiên bản mới hơn ghi thì hiện nếu đọc được và không ghi lại. Giá trị lạ (vd. cách kết thúc không biết) thì không đoán.
8. **Xoá thật, đúng tên gọi.** Xoá từng buổi. "Xoá lịch sử" (hai bước) xoá các buổi **đã lưu** và lựa chọn lưu; buổi "chưa lưu" vẫn chờ trả
   lời, kể cả bản mới hơn của một buổi mà lịch sử hết chỗ nên chưa nhận. "Xoá mọi dữ liệu của bạn trên trang này" ở trang Riêng tư xoá mọi khoá `gfe.` ở cả hai bộ nhớ rồi kiểm lại, còn sót thì báo chưa xoá được.
   *Sửa ở R23:* nút và câu báo nói đúng phạm vi "dữ liệu của bạn". Các tệp của chính trang (giao diện, giọng đọc, mô hình) do trình duyệt giữ để
   mở được khi mất mạng (ADR-0016), không có gì về người dùng, và không bị nút này xoá; trang Riêng tư nói rõ điều đó và cách bỏ.
   Các thẻ đang mở trang quên ngay: nghe sự kiện `storage`, và một `BroadcastChannel` báo "đã xoá hết" kể cả khi không có gì để xoá hay bộ
   nhớ đầy. Buổi đã bị xoá thì thẻ còn mở buổi đó không ghi lại vào lịch sử, trừ khi người tập tích ô lưu lần nữa. Bị xoá giữa buổi mà còn
   tập tiếp thì phần tập thêm (kể cả trong cùng một hiệp) được giữ như một buổi chưa lưu. Xoá lúc hiệp đầu chưa xong thì buổi đó cũng không
   tự lưu nữa: lựa chọn lưu đã bị xoá cùng lịch sử, và bị xoá **trước tiên** để thẻ khác phân biệt được với xoá một buổi.
9. **Một buổi, một bản ghi, ở một chỗ.** `apps/web-demo/src/lib/localData.ts` là nơi duy nhất ghi buổi tập: vào lịch sử nếu buổi đó cần
   lưu, không thì vào bộ nhớ của thẻ. Test của nó chạy 400 chuỗi, mỗi chuỗi 40 thao tác ngẫu nhiên trên hai thẻ, so với một mô hình sau
   từng thao tác; thêm 300 chuỗi có thẻ nhân đôi và buổi tập chồng nhau, kiểm rằng không ai được gợi ý tăng khi lời báo đau còn hiệu lực.

10. **Bấm Back có thể mở lại một trang cũ y như lúc rời đi** (R23). Trình duyệt giữ trang đó trong bộ nhớ, từ trước khi trang sau của cùng thẻ
    ghi lời báo đau. Trước R23, trang cũ không biết lời báo đó: nó gợi ý tăng, rồi buổi sau ghi đè mất lời báo (7/7 lần thử). Nay bộ nhớ của thẻ
    được đọc lại mỗi khi nội dung đổi, và trang được báo khi nó hiện lại. `tests/back.spec.ts` chạy với bộ nhớ trang của Chromium **bật**
    (Playwright mặc định tắt). Chưa thử trên Safari và Firefox.
11. **Một buổi đang mở ở hai bản của cùng một thẻ** (nhân đôi thẻ, hoặc trang cũ do bấm Back) (R23). Bản kia lưu buổi đó thì bản này coi là đã
    lưu, ô lưu bật theo, và lời báo đau bấm ở đây đi vào bản đã lưu. Trước đó lời báo ở lại thẻ, còn lịch sử vẫn ghi "xong" và gợi ý tăng.
    Lời báo đau còn được báo thẳng giữa các thẻ đang mở (`BroadcastChannel`, không ghi gì thêm xuống máy), cho thẻ nào cũng đang giữ buổi đó.
    Xoá lịch sử rồi chọn "không lưu" ở nơi khác cũng được nghe là **đã xoá**: buổi bắt đầu từ trước không tự lưu nữa mà chờ trả lời.
12. **Buổi đau báo ở thẻ khác trong lúc đang tập** (R23): tổng kết và màn chọn cùng nói một điều. Buổi bắt đầu trước lời báo thì tập xong cũng
    không chứng tỏ gì.
13. **Thẻ nào đã cho thấy một lời báo đau thì còn nhớ nó** (R23, sau lượt phản biện 3). Bỏ tích ô lưu ở thẻ khác đưa buổi đó ra khỏi lịch sử, nhưng
    thẻ này giữ lời báo trong bộ nhớ thẻ của nó, không hỏi lại, và vẫn không gợi ý quá mức khởi đầu. **Xoá** buổi đó thì khác: mọi thẻ đang mở quên
    luôn, thẻ xoá báo bằng một `BroadcastChannel` riêng (`gfe.removed`, chỉ có mã buổi).
14. **Không lưu thì thẻ chỉ nhớ buổi đau và các buổi sau đó** (R23). Trước đó "Bỏ đi" vẫn để lại buổi tập xong **trước** lời báo, trái với câu ở trang
    Riêng tư; còn buổi dừng sớm **sau** lời báo thì không được nhớ, nên màn chọn nói khác tổng kết. Trang `voice.html` cũng nghe lệnh "Xoá mọi dữ
    liệu": thẻ đang ở đó có thể còn giữ buổi chưa lưu.
15. **Thẻ không nhìn vào lúc đó cũng biết lời báo đau** (R24, QC-R23 M2). Báo đau ở một thẻ rồi bỏ tích ô lưu thì buổi đó rời lịch sử; thẻ kia
    chưa kịp đọc thì quên, và kế hoạch vẫn 3×15. Trình duyệt thật rơi vào được ở 7 trên 8 tình huống của `tests/tabs.spec.ts`: thẻ kia đang ở
    trang khác, ngủ, đã rời đi rồi bấm Back, hoặc được tải mới, mỗi cách có và không có chỗ lưu. Ba thay đổi:
    lời báo đau được đọc ngay từ sự kiện `storage`, dù thẻ đang hiện trang nào; một thẻ vừa mở hoặc vừa quay lại **hỏi** các thẻ khác
    (`BroadcastChannel` `gfe.ask`, không ghi gì xuống máy); thẻ nào còn nhớ một buổi đau **từng được lưu** thì trả lời (dấu `shared` trong bộ
    nhớ thẻ). Buổi được chọn lưu mà máy đầy ngay từ đầu cũng tính là từng được lưu. Buổi chưa ai chọn lưu thì không thẻ nào khác được báo.
    **Xoá thì không quay lại.** Thẻ nào biết "Xoá mọi dữ liệu" hay "xoá buổi này" thì nhớ điều đó trong bộ nhớ trang (không ghi xuống máy) và nói
    lại cho thẻ vừa quay về, để thẻ ấy quên trước khi kể lời báo đau của nó. Lưu lại chính buổi đã xoá thì hết hiệu lực.
    Thẻ chỉ nghe kể thì không ghi hộ lời báo vào lịch sử: khi máy đầy, nó từng ghi lại đúng buổi mà thẻ kia đang bỏ lưu.
    Còn lại: mọi thẻ từng biết đều đã đóng thì không ai nhớ nữa, đúng như câu ở trang Riêng tư.

## Phương án đã loại

IndexedDB: hợp với dữ liệu lớn, nhưng ở đây tối đa khoảng 100 KB và cần ghi đồng bộ lúc trang sắp bị đóng (`pagehide`). Đồng bộ lên máy
chủ: trái luật riêng tư.

## Hệ quả

- Xoá dữ liệu trình duyệt là mất lịch sử. Giao diện nói rõ và có nút tải về JSON. Chưa có nút nạp lại file đó.
- **Giới hạn đã biết:** trình duyệt chặn `sessionStorage` thì buổi chưa lưu và lời báo đau mất khi tải lại trang, và app không báo trước.
- **Giới hạn đã biết:** thẻ đang ở trang web khác lúc bấm "Xoá mọi thứ" thì không nghe được. Khi quay lại, nó vẫn mời lưu buổi chưa lưu
  của chính nó; lời báo đau thì từ R24 được quên nếu còn thẻ nào nhớ lần xoá đó (mục 15). Mọi thẻ biết đã đóng hoặc tải lại trước khi nó
  quay về thì lời báo cũ vẫn còn ở thẻ ấy, và được kể cho các thẻ khác. Buổi này mất khi đóng thẻ. Trang Riêng tư viết đúng phạm vi: "ở mọi thẻ đang mở trang này".
- **Giới hạn đã biết:** đồng hồ máy bị đổi nhiều giờ giữa chừng, trong khi hai thẻ cùng tập, có thể làm app coi một buổi tập trước lời báo
  đau là tập sau. Bộ dò ngẫu nhiên của người phản biện gặp 52 lần trong 477.588 lần kiểm. Đồng hồ đúng và máy còn chỗ lưu: 0 lần.
  *Sửa ở R23:* câu cũ nói một thẻ thì 0 lần, và điều đó sai: đồng hồ bị lùi rồi tải lại trang thì một thẻ cũng gặp. Bộ dò của lượt 3 (60 bước mỗi
  chuỗi, đồng hồ nhảy tới vài giờ) gặp ở 10 trên 5.000 chuỗi; nhảy tới vài ngày: 16 trên 5.000. Với đồng hồ đúng, bảy cấu hình một đến ba thẻ, kể
  cả máy hết chỗ lưu: 0 trên 35.000 chuỗi (trước khi sửa: 11 trên 15.000 ở ba cấu hình có thẻ nhân đôi). Các con số này xét khi tin giữa các thẻ đã
  tới nơi; trong khoảnh khắc tin chưa tới, thẻ kia vẫn nói theo điều nó biết.
- **Giới hạn của R21, sửa ở R23:** máy hết chỗ lưu và đang mở hai thẻ thì lời báo đau bấm ở thẻ này không ghi được vào lịch sử, nên thẻ kia có thể
  gợi ý buổi sau như chưa ai báo đau. Bộ dò của R21 gặp 52 lần trong 477.396 lần kiểm, dù đồng hồ đúng; chỉ mở một thẻ thì 0 lần. Nay thẻ này báo
  thẳng cho các thẻ đang mở (mục 11). Thẻ mở **sau** đó thì từ R24 tự hỏi các thẻ đang mở (mục 15).
- iOS có thể tự xoá bộ nhớ trang ít dùng; thêm vào màn hình chính thì bền hơn. Chưa kiểm trên iPhone thật.
