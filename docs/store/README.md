# Hồ sơ cửa hàng Google Play (R35)

Mọi thứ cần để điền trang Google Play của app Android (`com.gymforeveryone.web`, 0.9.0, R33, ADR-0037). Chưa có gì được tải lên
Play; tài khoản Play Console và khoá tải lên do anh Sơn làm (R33 mục 6).

## 1. Tệp

| Tệp | Nội dung |
|---|---|
| [`listing.vi.md`](listing.vi.md) | tên app, mô tả ngắn, mô tả đầy đủ, ghi chú phát hành 0.9.0, danh mục, liên hệ (tiếng Việt, ngôn ngữ mặc định) |
| [`listing.en.md`](listing.en.md) | như trên, tiếng Anh |
| [`data-safety.md`](data-safety.md) | Data safety, các mục "Nội dung ứng dụng", bảng câu hỏi IARC, Health apps declaration; mỗi câu kèm bằng chứng `tệp:dòng` |
| [`graphics/`](graphics/) | biểu tượng 512×512, hình nổi bật 1024×500 (vi, en), ảnh chụp màn hình điện thoại 1080×1920 (vi, en) |

## 2. Thứ tự điền trong Play Console

1. Tạo app: tên "Gym for Everyone", ngôn ngữ mặc định tiếng Việt, loại **Ứng dụng**, **Miễn phí**.
2. **Nội dung ứng dụng**: chính sách quyền riêng tư, quảng cáo, quyền truy cập ứng dụng, đối tượng mục tiêu, Data safety, phân loại nội
   dung, Health apps, theo [`data-safety.md`](data-safety.md).
3. **Trang thông tin chính**: chép các khối `text` trong `listing.vi.md`, thêm bản dịch tiếng Anh từ `listing.en.md`; tải hình trong
   `graphics/` (ảnh điện thoại theo thứ tự số).
4. **Thử kín**: tải AAB (`gfe-android-aab-signed-<sha>`, R33 mục 6.2), ghi chú phát hành trong thẻ `<vi-VN>` / `<en-US>`; tài khoản
   cá nhân mới cần ít nhất 12 người thử trong 14 ngày liên tục trước khi xin phát hành chính thức (R33 mục 6.6).

## 3. Nguồn của từng câu trong mô tả

| Câu trong mô tả | Nguồn |
|---|---|
| Buổi tập có hướng dẫn: đặt máy, kiểm tra khung hình, 3-2-1, hiệp, nghỉ, tổng kết | `README.md` "Ba điểm mạnh" 1; `apps/web-demo/src/modes/Guided.tsx:1-8` |
| Đếm squat, push-up, giữ plank; hai bài gối một chân thử nghiệm | `apps/web-demo/src/lib/content.ts:29-43`; `catalog: beta` ở `content/exercises/single-leg-squat.json:7`, `step-down.json:7` |
| Mỗi lúc một lời nhắc, an toàn trước; lời sửa ghi số đo và mức nên đạt | `README.md` "Ba điểm mạnh" 2; `CLAUDE.md` luật 6 |
| Giọng HLV tiếng Việt; giao diện vi/en; giọng chỉ tiếng Việt | `README.md` mục "Tình trạng dự án" |
| Bài học squat, động tác mẫu chưa được huấn luyện viên duyệt | `README.md` "Ba điểm mạnh" 1 |
| Buổi mẫu 5 squat không cần camera | `apps/web-demo/src/pages/Home.tsx:123-131` |
| Tạm dừng, nghỉ thêm, dừng sớm, báo đau | `README.md` "Ba điểm mạnh" 1 |
| Lịch sử chỉ lưu trên máy, khi chọn lưu | `apps/web-demo/src/lib/localData.ts:2`; `apps/web-demo/src/lib/legal.ts` (Riêng tư, "Những gì được giữ") |
| Không tài khoản, quảng cáo, analytics; hình camera không lưu, không gửi | [`data-safety.md`](data-safety.md) mục 1.2 |
| Chạy không cần mạng | R33 mục 3 và 5 (trang nạp từ APK, không tải gì từ mạng), ADR-0037 (b) |
| Không sao lưu đám mây; nút xoá mọi dữ liệu | `AndroidManifest.xml:7-9`; `apps/web-demo/src/pages/Privacy.tsx:20-29` |
| MIT | `LICENSE` |
| Câu miễn trừ y tế, hỏi bác sĩ, dừng khi đau, từ 16 tuổi | `apps/web-demo/src/lib/legal.ts` (`DISCLAIMER`, Điều khoản mục "Tuổi"); câu tiếng Anh nguyên văn theo Play Console Help 16679511 |
| Ước tính có thể sai khi thiếu sáng, bị che, lệch góc | `apps/web-demo/src/lib/legal.ts:55` |
| Android 8.0, WebView ≥ 100, camera không bắt buộc | `apps/android-shell/android/variables.gradle:2`, `apps/android-shell/capacitor.config.json:10`, `AndroidManifest.xml:55-56` |
| Đứng cách máy 2–3 m | `README.md` "Ba điểm mạnh" 2 |
| Chia sẻ, lưu thẻ kết quả và clip | `apps/web-demo/src/lib/share/androidFiles.ts`, R33 "Sau soát độc lập"; bài thử máy ảo chia sẻ và lưu thẻ (clip đi cùng đường, chưa thử riêng) |

Không viết trong mô tả: số độ chính xác (chưa đo trên điện thoại thật; holdout chỉ đo một lần), "AI PT", "chính xác", chấm video (chưa
thử trong app Android).

## 4. Hình ảnh

Sinh bằng `apps/web-demo/scripts/store-graphics.ts`; CI chạy ở job `store-graphics` (`.github/workflows/ci.yml`) và tải lên artifact
`store-graphics-<sha>`. Tại máy (cần `node_modules` và Chromium của Playwright):

```bash
GFE_SHELL=android yarn workspace @gfe/web-demo build
GFE_SHELL=android yarn workspace @gfe/web-demo store-graphics
```

| Tệp | Cách làm | Yêu cầu của Play (Help 9866151) |
|---|---|---|
| `icon-512.png` | vẽ từ icon thích ứng của app: `res/drawable/ic_launcher_foreground.xml` trên màu `ic_launcher_background` (`#0B1220`), lấy 81 dp giữa của lớp 108 dp; Play tự bo góc | PNG 32-bit có alpha, 512×512, ≤ 1024 KB |
| `feature-vi.png`, `feature-en.png` | biểu tượng, tên app và một câu mô tả, không lời xếp hạng hay giá | JPEG hoặc PNG 24-bit không alpha, 1024×500 |
| `phone-<vi\|en>-NN-*.png` | trang mà APK mang theo (bản dựng `GFE_SHELL=android`), khung 360×640, tỉ lệ điểm ảnh 3, theo thứ tự: đang tập, trang chủ, tổng kết, đặt máy, bài học squat, hỏi sức khoẻ | 2–8 ảnh, PNG/JPEG 24-bit không alpha, cạnh 320–3840 px, cạnh dài ≤ 2,3 lần cạnh ngắn, 9:16 |

**Không có hình camera hay người thật:** trình duyệt chạy không có camera (không có camera giả), `getUserMedia` bị thay bằng hàm từ chối
trước khi trang chạy, và mỗi ảnh hỏng nếu trên trang có thẻ `<video>` đang giữ luồng camera hay tệp video tải từ địa chỉ nào đó (clip avatar do chính trang vẽ thì được). Cảnh đang tập và tổng kết là
buổi mẫu không camera (toạ độ khớp vẽ thành avatar của dự án), chạy từng khung bằng `drive=1`. Ảnh đặt máy và hỏi sức khoẻ dừng trước khi mở
camera.

Script kiểm từng tệp bằng `assetProblems` (`scripts/storeLib.ts`) trước khi ghi; `store.test.ts` kiểm lại các tệp đã commit.

## 5. Chính sách Play đã đọc (01–02/01/2027)

- Metadata: [9898842](https://support.google.com/googleplay/android-developer/answer/9898842?hl=en) — tên ≤ 30 ký tự; không emoji,
  không viết hoa toàn bộ trừ tên thương hiệu; không lời xếp hạng ("#1", "App of the year"), giá hay khuyến mãi, chương trình của Play;
  mô tả đúng chức năng, không nhồi từ khoá, không lời chứng thực ẩn danh; ảnh phản ánh đúng trải nghiệm trong app.
- Store listing best practices: [13393723](https://support.google.com/googleplay/android-developer/answer/13393723?hl=en) — mô tả ngắn
  ≤ 80, đầy đủ ≤ 4000 ký tự; "Free", "No Ads" là lời khuyến mãi, không đặt trong tên.
- Preview assets: [9866151](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en) — kích thước ở mục 4.
- Release notes: [9859348](https://support.google.com/googleplay/android-developer/answer/9859348?hl=en) — ≤ 500 ký tự mỗi ngôn ngữ.
- Health Content and Services: [16679511](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en) — câu miễn trừ
  bắt buộc trong mô tả, nhắc hỏi chuyên gia y tế, nêu máy tương thích khi dùng cảm biến.
- Data safety [10787469](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en), Health apps declaration
  [14738291](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en), phân loại nội dung
  [9859655](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en), đối tượng mục tiêu
  [9867159](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en): xem [`data-safety.md`](data-safety.md).
