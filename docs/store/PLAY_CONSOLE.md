# Đưa app lên Google Play: từng bước cho anh Sơn

App: **Gym for Everyone**, tên gói `com.gymforeveryone.web`. Các yêu cầu của Play dưới đây đọc từ trang trợ giúp chính thức ngày
02/01/2027 (mục 8). Chữ trên nút trong Play Console có thể khác chút ít; chưa bước nào được làm thử trong Console thật.

**Khoá và mật khẩu chỉ anh giữ.** Không gửi qua chat, không commit, không lưu trong thư mục của repo.

## 1. Trước khi bắt đầu

- [ ] App đã chạy tốt trên điện thoại thật (chưa xác nhận lúc viết trang này).
- [ ] Đã chốt cách kiếm tiền. **App đã phát hành miễn phí thì không đổi sang app trả phí được**; muốn bán app phải tạo app mới với tên gói
      khác (6334373).
- [ ] Đã duyệt câu chữ riêng tư cho bản Android (`data-safety.md` mục 1.3).

## 2. Tài khoản nhà phát triển

1. Mở https://play.google.com/console/signup, chọn tài khoản **cá nhân**.
2. Trả phí đăng ký **25 USD, một lần**, bằng thẻ tín dụng hoặc ghi nợ quốc tế (không nhận thẻ trả trước).
3. Xác minh danh tính: Google có thể đòi giấy tờ tuỳ thân và thẻ **cùng tên thật**. Khai sai thì không được hoàn phí.
4. Xác minh máy: cài app **Play Console** trên một điện thoại Android thật, từ Android 10, chưa root, rồi đăng nhập.

## 3. Khoá tải lên

Cần có Java (đi kèm Android Studio). Chạy ở một thư mục **ngoài repo**:

```bash
keytool -genkeypair -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

Lệnh hỏi mật khẩu rồi hỏi tên. Cất `upload.jks` và mật khẩu ở hai nơi an toàn.

Đổi tệp khoá thành chữ. Trên Windows (PowerShell), kết quả vào thẳng bộ nhớ tạm:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\upload.jks")) | Set-Clipboard
```

Trên macOS:

```bash
base64 -i upload.jks | pbcopy
```

Mở repo trên GitHub → **Settings → Secrets and variables → Actions → New repository secret**, tạo 4 secret:

| Tên                            | Giá trị                                                               |
| ------------------------------ | --------------------------------------------------------------------- |
| `GFE_UPLOAD_KEYSTORE_BASE64`   | chữ vừa chép ở trên                                                   |
| `GFE_UPLOAD_KEYSTORE_PASSWORD` | mật khẩu vừa đặt                                                      |
| `GFE_UPLOAD_KEY_ALIAS`         | `upload`                                                              |
| `GFE_UPLOAD_KEY_PASSWORD`      | **cùng mật khẩu đó** (`keytool` đời mới dùng một mật khẩu cho cả hai) |

## 4. Lấy tệp AAB đã ký

1. GitHub → **Actions → Android app → Run workflow**, nhánh `main`.
2. Xong thì mở lượt chạy, tải artifact `gfe-android-aab-signed-…`, giải nén ra tệp `gym-for-everyone-<số>.aab`.

Số phiên bản (versionCode) tự tăng theo số lượt chạy, nên mỗi lần tải lên Play phải dùng một lượt chạy mới. Artifact có tên
`gfe-android-aab-unsigned-…` là bản **chưa ký**, không tải lên được.

## 5. Tạo app và điền hồ sơ

1. **Create app**: tên `Gym for Everyone`, tên gói `com.gymforeveryone.web`, ngôn ngữ mặc định **Tiếng Việt**, loại **Ứng dụng**, **Miễn
   phí**, email liên hệ (người dùng sẽ thấy), rồi chấp nhận các tuyên bố và điều khoản Play App Signing.
2. **Nội dung ứng dụng** (App content): chép câu trả lời từ [`data-safety.md`](data-safety.md), gồm chính sách riêng tư, quảng cáo, quyền
   truy cập, đối tượng, Data safety, phân loại nội dung, Health apps.
3. **Trang thông tin chính**: chép chữ từ [`listing.vi.md`](listing.vi.md), thêm tiếng Anh từ [`listing.en.md`](listing.en.md), tải hình từ
   [`graphics/`](graphics/) theo thứ tự số.

## 6. Thử kín

1. Nên bắt đầu bằng **Thử nội bộ** (Internal testing): không đòi điều kiện gì. Tải tệp AAB, thêm email của anh, cài từ CH Play và tập thử.
   Lần tải đầu tiên tự bật Play App Signing: Google giữ khoá ký chính, khoá của anh chỉ để tải lên.
2. Tạo đợt **Thử kín** (Closed testing), tải AAB, dán ghi chú phát hành có sẵn trong tệp mô tả, thêm email người thử.
3. Tài khoản cá nhân tạo sau 13/11/2023 cần **ít nhất 12 người thử, tham gia liên tục ít nhất 14 ngày**. Nên mời dư, khoảng 15–20 người:
   ai rời giữa chừng thì không còn được tính là liên tục.

## 7. Phát hành chính thức

1. Đủ điều kiện thì vào **Dashboard → Apply for production**, trả lời ba phần: đợt thử kín, về app, mức sẵn sàng. Google thường xét trong 7
   ngày. Trong lúc thử nên ghi lại người thử góp ý gì và đã sửa gì, vì phần đầu hỏi về đợt thử.
2. Được duyệt thì tạo bản **Production**, chọn nước, gửi xét duyệt.

## 8. Trang Play đã đọc

- Thử kín, xin phát hành chính thức: [14151465](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).
- Phí, xác minh danh tính: [6112435](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en); xác minh máy:
  [14316361](https://support.google.com/googleplay/android-developer/answer/14316361?hl=en).
- Khoá tải lên (RSA từ 2048 bit), Play App Signing: [9842756](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en).
- Tạo app: [9859152](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en); miễn phí hay trả phí:
  [6334373](https://support.google.com/googleplay/android-developer/answer/6334373?hl=en).
- Mức API bắt buộc là 36 từ 31/08/2026: [11926878](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en). App đặt
  targetSdk 37, đạt.
