# QC-R23 — chấm R23 "Ổn định" (PR #25) (PM, 25/12/2026)

Chấm trên `f63dc83` (commit builder nộp), `4519bc4` (bản sửa an toàn, mục 3) và `104f7db` (commit cuối). Mọi số ở mục 2 là số PM tự đo hoặc tự đọc từ log CI, từ gói npm và từ mã nguồn.
PR #24 (bản R23 bốn mục, `c910224`) đã đóng, không gộp: PR #25 chứa trọn nó.

## 1. Kết luận

- **`f63dc83` không được gộp nguyên trạng:** lượt kiểm độc lập của PM tìm ra một lỗi an toàn trong bản sửa plank của lượt 3 (S1, mục 3).
- **R23 được nhận sau khi sửa S1, gộp `104f7db` vào `main`.** Cổng ổn định (mục 9 của đề) đạt trên `f63dc83`: CI và Device xanh ngay
  lần đầu, rồi chạy lại toàn bộ cũng xanh ngay lần đầu, không job nào chạy lại riêng. Trên commit cuối `104f7db`: CI 12/12 và Device 37/37 job xanh ngay lần đầu, rồi lượt chạy lại toàn bộ cũng xanh (mục 3).
- Trên `f63dc83` xong 8 trong 9 mục, mục 1 (câu trung thực mới) BLOCKED đúng quy định. Sau đó builder làm mục 1 ở `3ceae6a` và ghi anh Sơn
  đã duyệt ngày 25/12 trong phiên của builder. PM không tự kiểm được việc duyệt; chữ khớp nguyên văn câu PM đề xuất nên PM nhận, và
  hỏi lại anh Sơn trong báo cáo.
- Mục 8 (phản biện web): hết 3 lượt mà lượt 3 còn 1 lỗi nặng, 14 lỗi vừa. Builder báo số thật, đúng đề. PM cho một người phản biện
  độc lập kiểm lại bản sửa của lượt 3 trước khi gộp (mục 3): 5 trong 6 bản sửa đứng vững, 1 gây lỗi nặng, còn 3 lỗi vừa.
- Milestone không đổi trạng thái. SQ-9 chưa có; dòng "chưa được huấn luyện viên duyệt" giữ nguyên.

## 2. PM tự đo trên `f63dc83`

| Phép kiểm | Kết quả của PM | Khớp round log |
|---|---|---|
| CI (run 51527608699), lần 1 và lần chạy lại toàn bộ | 12/12 và 12/12 job xanh; cả 12 job của lần 2 đều chạy lại thật (`run_attempt = 2`) | có |
| Device (run 51527608689), lần 1 và lần chạy lại toàn bộ | 37/37 và 37/37 job xanh; cả 37 job của lần 2 đều chạy lại thật | có |
| `build-ios` | `macos-26-intel`, có kết quả ngay lần đầu ở cả hai lần; lần 1 build từ đầu 57,6 phút, lần 2 dùng lại bản build, 8 phút | có |
| `counter.ts`, `checkExercise.ts` so với `main` | 0 dòng | có |
| **Holdout v3, bộ chấm của PM** (đường khớp của lần đo 50453757832, nhãn của `data/holdout-v3`) | kết quả của `main` và của R23 **giống hệt từng dòng**: squat 20/20, chống đẩy 13/15, 0 rep ảo trên 49 lượt clip âm, plank lệch nhiều nhất 355 ms | builder không được đo |
| Log CI `test` | 128 bộ, 2029 đạt, 0 bỏ qua | có |
| Log CI `dev-gates` (mp-full) | G1 46/48, 3/581, 0 rep ảo; G3 100 %; G5 đạt | có |
| Log CI `web-demo`, `web-demo-flake-guard` | 287 đạt, 1 bỏ qua · lặp 120 đạt | có |
| `device-smoke`, cả hai lần | hai phần đạt, 0 crash, **0 ANR**; phần đo 29,6 khung/giây, 0 khung đứng > 700 ms | có |
| `device-replay`, G7, cả hai lần | 68/71 mọi bài, 0/55 rep ảo · blur 41, dark 44, lowres 45, 0 rep ảo · đạt | có |
| `replay-decoder`, cả hai lần | 3/3 test, 300/300 lần đóng lúc đang đọc | có |
| Test bộ giải mã trên mã cũ (run 51381862736) | job "decoder (old)" đỏ với đúng lỗi "Invalid to call at Released state"; "decoder (new)" xanh | có |
| Bảng cache sau lần 1 và lần 2 | 6,84 GB (11 cache) và 6,87 GB (12 cache), đích ≤ 8 GB | có |
| `muscles:fixtures --check`, `loads:fixtures --check`, `validate:content` (PM chạy) | đạt; 3b 174/174, 3e 226/226 (231 đếm), 3f 0/10 663 | có |
| Workflow tạm của round | đã xoá hết; workflow mới duy nhất là `cache-cleanup.yml` | có |
| **Bản vá VisionCamera so với bản 5.2.0 thật** (PM tải hai gói từ npm và so) | 5.1.0 có `@FastNative` ở 14 tệp. **Bản 5.2.0 chỉ bỏ ở 3 tệp**, là 3 hàm gọi lại của khung hình; 11 tệp kia vẫn giữ. Bản vá của builder bỏ ở cả 14 | **không**: round log ghi "14 tệp, đúng như tác giả thư viện làm ở 5.2.0" |

## 3. Kiểm lại bản sửa của lượt phản biện thứ 3

PM giao một người phản biện độc lập (phiên khác, không viết mã) kiểm 6 lời khẳng định của lượt 3 trên `f63dc83`, so với `59118e3`.

| Lời khẳng định của builder | Kết quả | Số đo của người phản biện |
|---|---|---|
| 1. Hạ gối giữa hiệp plank không còn bị báo "hông võng nhiều" | **sửa được, nhưng gây lỗi nặng S1** | thẻ võng 303/303 khung thành 0 |
| 2. Plank không mất giây khi mũi chân, tay chập chờn | đạt | khuất 30 %: 16,0–19,5 s thành 40,0 s; khuất 50 % ở 10 khung/s: 9,5 s thành 38,8 s |
| 3. Vào hiệp với hông đã võng nhiều thì có lời an toàn | đạt | võng 40°: có lời sau 2,0 s; 45°: 4,2 s |
| 4. Camera bỏ lỡ thì không bảo người tập "bớt đi" | đạt, kèm lỗi vừa M1 | 4/10 rep, tay khuất 8–20 s: "bớt" thành "nghỉ thêm", giữ 10 rep |
| 5. Chống đẩy nhô hông không còn được ghi "đạt form" | đạt | nhô 25/35/45°: "10/10 đạt" thành "chưa đủ chắc"; số rep vẫn 10 |
| 6. Lời báo đau qua nhiều thẻ | đạt một phần, còn M2 | thẻ đã đọc lời báo đau giữ mức hạn chế (3×15 thành 2×10); một rep rồi "Xong hiệp" không gỡ được nữa |

Không thấy thoái lui ở các điểm khác: nằm, quỳ, không có người, chân ra khỏi hình đều được tính 0,0 s trong 40 s; 159 lượt clip cho
578 = 578 rep và thời gian giữ giống hệt; không đường nào gợi ý "tăng" cho người đang đau hoặc tập thiếu.

### S1 (nặng, an toàn): hông sụp xuống sàn thì mất lời nhắc "nâng hông lên ngay"

- Bản sửa 1 tắt ba luật hông của plank khi gối gần sàn. Hông sụp hẳn xuống sàn cũng kéo gối xuống gần sàn (0,013–0,016 trên khớp
  người thật, ngưỡng 0,055), nên lời an toàn mất đúng ở tư thế nguy hiểm nhất. Trái luật vàng 6.
- **PM tự đo lại** bằng khớp thật của `plank-dvids-840093-a` (800 ms đầu, lặp 20 s sau 8 s giữ đúng): `main` phát `plank.hipSagSevere`
  sau 2,07 s; `f63dc83` không phát gì. Lỗi có thật, nên `f63dc83` **không được gộp**.
- 2029 test jest không test nào giữ bản sửa 1 (bỏ `when` ở cả ba luật thì vẫn đạt hết): M3.

### Bản sửa `4519bc4` (sub-agent viết theo tiêu chí của PM, PM chấm)

Hai luật võng nay có `restsAt`: khi gối chạm sàn, nếu vai–hông–gối thẳng trong 8° thì là plank gối, không báo; cong hơn thì đường
vai–hông–cổ chân vẫn được xét như cũ, đồng hồ 2 giây của luật không bị đặt lại. Khi gối chạm sàn, luật võng nặng chỉ xét sau khi
đã bắt đầu giữ (người nằm chờ trước hiệp trông giống hệt).

| Phép kiểm của PM trên `4519bc4` | Kết quả |
|---|---|
| Khớp thật, 8 s giữ rồi hông sụp sàn 20 s | `plank.hipSagSevere` sau 2,07 s, **giống hệt `main`** |
| Hông trên sàn ngay từ khung đầu (người nằm chờ) | không báo, giống `main` |
| `counter.ts`, `checkExercise.ts` so với `main` | 0 dòng |
| Holdout v3, bộ chấm của PM | giống hệt `main` từng dòng |
| Holdout v3, 69 clip chạy như plank: 3 clip plank thật | giống hệt ở `main`, `f63dc83` và `4519bc4` (cùng mã băm) |
| Holdout v3, clip chống đẩy và gập bụng chạy như plank (tình huống giả) | lời võng nặng 1 (`main`), 1 (`f63dc83`), 3 (`4519bc4`): thêm 2 lần ở người đang gập bụng. Nghiêng về phía an toàn, chấp nhận |
| Gỡ thử `restsAt` | 5 test trượt, có "hips sunk to the floor (QC-R23 S1) › after a hold they get the safety line, within 2.5 s" |
| Gỡ thử cả `when` lẫn `restsAt` ở hai luật võng | 3 test trượt, có hai test khớp người thật quỳ gối `pushup-mmfit-w19-s1`, `-s2` |
| `yarn test`, `typecheck`, `lint`, `validate:content`, `muscles:fixtures --check`, `loads:fixtures --check` | 2040/2040 · 0 lỗi · đạt |
| CI trên `4519bc4` (run 51652762577) | `web-demo` đỏ: 285 đạt, 2 trượt, cùng một test `zoom.spec.ts` "down on the knees" ở hai cỡ màn hình. Test đó hạ hông 0,2 và gối 0,1 (hông sụp dưới đường vai–gối 70–74°) nhưng gọi là chống gối và mong không có lỗi: nó giữ đúng lỗi S1. Sub-agent không chạy Playwright trước khi báo xong: thiếu sót của lượt sửa |
| Builder sửa test ở `e5e2f3d`, cập nhật round log ở `60a157b` | tách hai tư thế: hông sụp sàn phải có thẻ an toàn, chống gối thân thẳng chỉ có dòng lý do. Sub-agent của PM đo độc lập cùng kết quả: thẻ an toàn "đo được 75°, nên ≤ 25°", đồng hồ dừng; chống gối: chỉ có dòng "cần gối rời sàn và thân thẳng"; Playwright Chromium 150/150 |
| CI + Device trên `60a157b` | bị dừng giữa chừng vì builder đẩy commit mới; lúc dừng 11 job CI và 15 job Device đã xanh, chưa job nào đỏ. Không tính |
| `3ceae6a`, `104f7db` (builder) | câu trung thực mới lên giao diện (vi, en), test giữ nguyên văn, ADR-0031, 15 ảnh trưng bày vẽ lại. Chữ tiếng Việt khớp nguyên văn câu PM đề xuất ở QC-R22. PM chạy lại trên `104f7db`: `counter.ts`, `checkExercise.ts` 0 dòng; lời an toàn plank vẫn sau 2,07 s; `muscles.test.ts` 54/54 |
| **CI trên `104f7db`, lần 1** (run 51664099494) | **12/12 job xanh**; `test` 129 bộ, 2040 đạt; `web-demo` 289 đạt, 1 bỏ qua; lặp 120 đạt; `dev-gates` G1 46/48, 3/581, 0 rep ảo, G3 100 %; `build-ios` trên `macos-26-intel`, 47 phút |
| **Device trên `104f7db`, lần 1** (run 51664099539) | **37/37 job xanh**; `device-smoke` hai phần đạt, 0 crash, 0 ANR, 29,5 khung/giây; `device-replay` 68/71, 0/55 rep ảo, 150 lượt × 3 lần đều có báo cáo; G7 blur 41, dark 44, lowres 45, 0 rep ảo; `replay-decoder` 300/300; cache 6,93 GB |
| CI + Device trên `104f7db`, chạy lại toàn bộ (builder bấm) | CI 12/12 và Device 37/37 job xanh, cả 49 job chạy lại thật (`run_attempt = 2`); 0 crash, 0 ANR; `device-replay` 68/71, 0/55 rep ảo; G7 đạt; cache 6,93 GB; `build-ios` 10 phút (dùng lại bản build) |

Số của sub-agent, PM chưa đo lại: gối chập chờn quanh ngưỡng, võng 30°: lời an toàn sau 2,17 s ở 5/5 seed (`f63dc83`: 2,17 đến
11,27 s, hoặc không bao giờ); 114 clip, 260 lượt: rep và thời gian giữ giống hệt `f63dc83`.

**Rủi ro còn lại của bản sửa:** ngưỡng 8° lấy từ ít dữ liệu. Thân thẳng trên gối đọc tới 7,6°; hông sụp sàn đọc từ 11,5°, và chỉ
có một clip 24 khung. Khoảng cách hai bên mỏng. Việc 5 của R24.

### Lỗi còn lại sau lượt kiểm này (chưa sửa, vào R24)

- **M1** (`advice.ts`): chỉ cần 5 giây camera không thấy là mọi phần thiếu đều được coi là "lỗi camera". 10 rep đếm đủ, mục tiêu 14,
  rồi ra khỏi hình 5–8 s, tự đánh giá "nặng": bản cũ gợi ý bớt (12), bản mới giữ 14 và nói "không phải do bạn".
- **M2** (`localData.ts`): lời báo đau bị quên (kế hoạch vẫn 3×15) khi thẻ B chưa đọc dữ liệu giữa lúc báo đau và lúc bỏ tích lưu, khi
  thẻ C ngủ qua cả hai, hoặc khi máy đầy lúc báo đau. Giống bản cũ, mới đo ở mức hàm, chưa biết trình duyệt thật có rơi vào không.
- **M4** (có từ trước): gối chạm sàn hoặc nằm, chân khuất 30 % số khung: đồng hồ dừng ở 1182/1182 khung mà không có dòng lý do nào.
- **Nhẹ:** plank chỉ thấy 1 trong 23 khung vẫn được tính 40,2/40 s; một buổi 1×3 trọn vẹn gỡ được mức hạn chế sau khi đau; chỉnh
  đồng hồ lùi 7 ngày rồi tập một buổi cũng gỡ được.
- Người phản biện không thử được: Playwright, trình duyệt và camera thật, nhiều thẻ thật, plank tay thẳng (không có clip).

## 4. Nhận xét

1. **Nguyên nhân ANR đã có bằng chứng, bản sửa đúng chỗ.** Ba tệp mà tác giả bỏ `@FastNative` ở 5.2.0 chính là hàm gọi lại của khung
   hình, trùng với luồng `com.margelo.camera.frame` trong log ANR. Bỏ thêm ở 11 tệp kia không hại, chỉ chậm hơn vài micro giây mỗi
   lần gọi, nhưng câu trong round log và trong mô tả PR nói quá: tác giả chỉ bỏ ở 3 tệp. Sửa câu chữ ở R24, hoặc bỏ luôn bản vá khi
   nâng thư viện (mục 5).
2. **Lỗi làm đỏ `main` ngày 23/12 không phải lỗi PM nêu trong đề.** Builder tìm ra shard 10 đỏ vì dịch vụ giải mã của máy ảo sập,
   còn lỗi `next()` sau `close()` là lỗi thứ hai, cũng có thật. Cả hai đã sửa và có test. PM chẩn đoán thiếu ở QC-R22.
3. **`build-ios`:** builder tự nhận lần đổi đầu sai và đo lại 8 đợt mới chọn. Đây là cách làm đúng. Rủi ro còn lại do GitHub: 10:00–18:00 UTC
   (17:00–01:00 giờ Việt Nam) hay thiếu máy macOS. Việc gộp và các lần chạy quan trọng đặt ngoài khung giờ đó.
4. **Cổng ổn định mới đạt trên nhánh PR.** `main` chỉ được coi là ổn định khi lần chạy đầu sau khi gộp cũng xanh. Lần đó sẽ cắt lại clip
   (1–2 giờ) vì cache của PR không dùng được cho `main`.
5. Cả bốn lần đỏ trước commit cuối đều do hạ tầng (tải về đứt, kho gói chậm, Ruby 3.4, thiếu máy macOS) và đều đã có cách chặn.
   Luật "chỉ việc tải về được thử lại, test và phép đo không bao giờ tự chạy lại" có test giữ: PM đồng ý.

## 5. Việc cho R24

1. (Bỏ: câu trung thực đã lên ở `3ceae6a`.) Nếu anh Sơn báo chưa duyệt thì hoàn lại câu cũ.
2. **Thư viện camera.** Nâng `react-native-vision-camera` lên 5.2.x và bỏ bản vá; nâng `react-native-worklets` lên 0.9.3. Dẫn
   ghi chú phát hành hoặc commit chính thức cho từng lỗi được sửa. Đạt khi: job `camera-pipeline` chạy 10 lần liền, 0 lần sập; các cổng
   thiết bị giống `main`. Nếu không nâng được thì sửa câu "đúng như tác giả làm ở 5.2.0" trong R23 và mô tả bản vá: tác giả chỉ bỏ ở 3 tệp.
3. **M1.** Khoảng camera không thấy chỉ được miễn số rep có thể đã mất trong khoảng đó (ước theo nhịp các rep đã đếm), không miễn
   toàn bộ phần thiếu. Đạt khi: kịch bản "10 rep đủ, mục tiêu 14, ra khỏi hình 5–8 s, nặng" gợi ý bớt như `main`; kịch bản "tay khuất
   8–20 s giữa hiệp, mất 6 rep" vẫn nói do camera và không bớt.
4. **M2 và M4.** M2: viết test Playwright nhiều thẻ thật cho ba tình huống; rơi vào được thì sửa, không thì ghi bằng chứng. M4: đồng hồ
   dừng thì luôn có một dòng lý do; đạt khi 0 khung "dừng mà không nói gì" trên mọi kịch bản của `plank.test.ts` và của người phản biện.
5. **Ngưỡng 8° của `restsAt`.** Thêm dữ liệu theo đúng luật vàng 3 (tự quay có đồng ý theo `RECORDING_SCRIPT.md`, hoặc CC0, CC BY,
   public domain): plank gối ít nhất 5 người, hông sụp sàn ít nhất 5 người, plank tay thẳng ít nhất 3 người. Báo hai phân bố góc
   vai–hông–gối và khoảng cách giữa chúng; chỉnh ngưỡng theo số đo. Lời an toàn không được mất ở clip hông sụp nào.
6. **Plank thấy quá ít khung.** Đặt mức sàn cho tỉ lệ khung thấy người trong một hiệp giữ; dưới mức đó nói "camera không thấy đủ" thay
   vì tính đủ giờ. Builder đề xuất mức sàn kèm số đo.
7. Hai lỗi nhẹ về mức hạn chế sau khi đau (buổi 1×3, đồng hồ lùi).
8. Sau khi sửa: một lượt phản biện độc lập nữa, chỉ trên phần sửa của R24. Cổng ổn định như mục 9 của R23.

## 6. Còn treo, không thuộc builder

- Anh Sơn xác nhận đã duyệt câu trung thực mới (builder ghi là đã duyệt).
- Anh Sơn thử bản web trên điện thoại thật: hành trình squat, 5 cái chống đẩy, plank 20 giây.
- Chữ tiếng Việt chờ duyệt: 18 tên cơ, 43 câu "vì sao", phụ lục A của R21.
- SQ-9: mời một huấn luyện viên có chứng chỉ và một người làm y tế xem bài học squat.
