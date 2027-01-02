# Trang cửa hàng Google Play — tiếng Việt (vi-VN)

R35. Chép từng khối `text` vào Play Console → Phát triển số người dùng → Trang thông tin trên Cửa hàng → Trang thông tin chính
(ngôn ngữ mặc định tiếng Việt). Số ký tự và các luật kiểm được bằng máy (độ dài, không emoji, không lời xếp hạng hay khuyến mãi,
có câu miễn trừ y tế) do `apps/web-demo/src/__tests__/store.test.ts` giữ. Nguồn của từng câu: [README.md](README.md) mục 3.

## Tên ứng dụng (tối đa 30 ký tự)

<!-- play:title -->

```text
Gym for Everyone
```

Trùng tên trên máy (`apps/android-shell/android/app/src/main/res/values/strings.xml:3`). Không thêm "miễn phí" hay "không quảng
cáo" vào tên: Play coi đó là lời khuyến mãi, không được đặt trong tên (Play Console Help 13393723).

## Mô tả ngắn (tối đa 80 ký tự)

<!-- play:short -->

```text
Tập tại nhà: camera đếm rep, nhắc tư thế, huấn luyện viên nói tiếng Việt.
```

## Mô tả đầy đủ (tối đa 4000 ký tự)

<!-- play:full -->

```text
Gym for Everyone là huấn luyện viên tập tại nhà, mã nguồn mở, cho người bận rộn muốn tập với ít hoặc không cần dụng cụ. Đặt điện thoại theo hình chỉ dẫn: camera theo dõi tư thế, đếm rep và nhắc tư thế, huấn luyện viên ảo nói tiếng Việt.

Ứng dụng làm được gì
• Buổi tập có hướng dẫn: chọn bài và số hiệp, xem hình đặt máy, kiểm tra khung hình, đếm ngược 3-2-1, tập, nghỉ giữa hiệp, tổng kết.
• Đếm rep squat và push-up, tính thời gian giữ plank. Mỗi lúc chỉ một lời nhắc, lời nhắc an toàn luôn đi trước; lời sửa tư thế ghi số đo và mức nên đạt.
• Giọng huấn luyện viên tiếng Việt đếm từng rep, nhắc giữa hiệp, báo nghỉ. Ứng dụng mở bằng tiếng Việt, đổi sang tiếng Anh ở đầu trang; khi dùng tiếng Anh, lời huấn luyện viên hiện bằng chữ, không có giọng nói.
• Bài học squat trước khi tập: động tác mẫu do avatar vẽ lại từ bốn phía, nhóm cơ, và camera nhìn được gì. Động tác mẫu dựng bằng hình học, chưa được huấn luyện viên duyệt.
• Hai bài gối một chân (squat một chân, bước xuống bục) ở mức thử nghiệm.
• Xem buổi tập mẫu 5 squat mà không cần camera.
• Tạm dừng, nghỉ thêm, dừng sớm hoặc báo đau lúc nào cũng được; phần đã tập không mất.
• Thẻ kết quả và clip avatar vẽ từ vị trí các khớp, không có hình camera; bạn tự chọn chia sẻ hay lưu.
• Lịch sử buổi tập chỉ lưu trên điện thoại, và chỉ khi bạn chọn lưu.

Riêng tư
• Không tài khoản, không đăng nhập, không quảng cáo, không analytics.
• Hình camera chỉ được xử lý trong bộ nhớ của điện thoại để tìm vị trí các khớp: không được lưu, không được gửi đi đâu.
• Chạy không cần mạng: giao diện, giọng đọc và mô hình nhận dạng tư thế nằm sẵn trong ứng dụng.
• Không sao lưu lên đám mây. Nút "Xoá mọi dữ liệu của bạn trên trang này" ở trang Riêng tư xoá hết những gì ứng dụng giữ trên máy.
• Miễn phí, mã nguồn mở theo giấy phép MIT.

Sức khoẻ
Gym for Everyone không phải thiết bị y tế và không chẩn đoán, điều trị, chữa khỏi hay phòng ngừa bất kỳ bệnh nào. Số rep, thời gian giữ và lời nhắc là ước tính từ camera và có thể sai, nhất là khi thiếu sáng, bị che hoặc đặt máy lệch góc. Trước buổi tập camera đầu tiên, ứng dụng hỏi vài câu về sức khoẻ. Hãy hỏi ý kiến bác sĩ trước khi bắt đầu nếu bạn có bệnh đang theo dõi, đang mang thai, mới bị chấn thương hoặc mới phẫu thuật. Dừng ngay nếu thấy đau, chóng mặt, tức ngực hay khó thở, và tìm trợ giúp y tế nếu các dấu hiệu đó không hết khi nghỉ. Ứng dụng dành cho người từ 16 tuổi.

Cần gì
Android 8.0 trở lên và Android System WebView bản 100 trở lên. Camera trước để đếm khi tập; máy không có camera vẫn xem được buổi mẫu và bài học. Một khoảng sàn trống, đứng cách điện thoại khoảng 2–3 m.
```

## Ghi chú phát hành 0.9.0 (tối đa 500 ký tự)

Dán giữa hai thẻ `<vi-VN>` và `</vi-VN>` trong ô ghi chú phát hành (Play Console Help 9859348).

<!-- play:releaseNotes -->

```text
Bản thử đầu tiên trên Android.
• Buổi tập có hướng dẫn cho squat, push-up và plank; hai bài gối một chân ở mức thử nghiệm.
• Camera đếm rep và nhắc tư thế, xử lý ngay trên điện thoại.
• Giọng huấn luyện viên tiếng Việt.
• Chạy không cần mạng, không tài khoản.
• Chia sẻ hoặc lưu thẻ kết quả, không có hình camera.
```

## Danh mục và liên hệ

| Mục trong Play Console    | Điền                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| Loại                      | Ứng dụng (không phải trò chơi)                                                             |
| Danh mục                  | **Sức khỏe và thể hình** (Health & Fitness)                                                |
| Thẻ                       | chọn trong danh sách của Play những thẻ về tập luyện tại nhà, thể dục; không chọn thẻ y tế |
| Trang web                 | https://vansyson1308.github.io/gym-for-everyone/                                           |
| Email liên hệ (bắt buộc)  | anh Sơn điền địa chỉ muốn công khai trên cửa hàng                                          |
| Điện thoại                | để trống                                                                                   |
| Chính sách quyền riêng tư | https://vansyson1308.github.io/gym-for-everyone/privacy.html                               |

## Hình ảnh

Tệp trong [`graphics/`](graphics/), sinh bằng `apps/web-demo/scripts/store-graphics.ts` (xem [README.md](README.md) mục 4):
biểu tượng `icon-512.png`, hình nổi bật `feature-vi.png`, ảnh chụp màn hình điện thoại `phone-vi-*.png` (tải lên theo thứ tự số).
