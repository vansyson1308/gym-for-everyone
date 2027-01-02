# Khai báo trong Play Console: Data safety, phân loại nội dung (IARC), Health apps

R35. Câu trả lời cho các mục trong Play Console → Chính sách → **Nội dung ứng dụng** (App content), mỗi câu kèm bằng chứng trong mã
(`tệp:dòng`, trên nhánh `m5-r33-android-shell` + R35). Một test (`apps/web-demo/src/__tests__/store.test.ts`) báo lỗi khi một
`tệp:dòng` dưới đây trỏ tới tệp không có hoặc dòng không có, để bảng không âm thầm cũ đi. Nếu mã đổi (thêm quyền, thêm thư viện,
thêm kết nối mạng), các câu trả lời này phải xem lại trước lần tải lên sau.

Chính sách Play đã đọc (xem 01–02/01/2027):

- Data safety: Play Console Help [10787469](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
  (định nghĩa "thu thập", "chia sẻ", xử lý tạm thời, WebView và SDK).
- Health apps declaration: [14738291](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en);
  chính sách Health Content and Services: [16679511](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en).
- Phân loại nội dung: [9859655](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en).
- Đối tượng mục tiêu: [9867159](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en).

## 1. Data safety

Theo 10787469: "thu thập" là **truyền dữ liệu từ app ra khỏi máy**; dữ liệu chỉ được xử lý trên máy và không gửi đi thì không phải
khai. Dữ liệu do thư viện/SDK trong app gửi đi cũng tính là app thu thập; WebView do app điều khiển cũng tính. "Chia sẻ" là chuyển dữ
liệu đã thu thập cho bên thứ ba; việc người dùng tự bấm để gửi đi (user-initiated) không tính là chia sẻ.

### 1.1 Các câu hỏi của biểu mẫu

| Câu hỏi                                                                                                                                        | Trả lời                                                                 | Bằng chứng                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| App có thu thập hoặc chia sẻ loại dữ liệu người dùng bắt buộc nào không? (Does your app collect or share any of the required user data types?) | **Không**                                                               | mục 1.2                                                                               |
| Mọi dữ liệu thu thập có được mã hoá khi truyền không?                                                                                          | Không hiện ra: chỉ hỏi khi trả lời "Có" ở câu trên                      | không có gì được truyền ra khỏi máy                                                   |
| Có cách để người dùng yêu cầu xoá dữ liệu không?                                                                                               | Không hiện ra (như trên). Trong app vẫn có nút xoá mọi dữ liệu trên máy | `apps/web-demo/src/pages/Privacy.tsx:20-29`, `apps/web-demo/src/lib/localData.ts:503` |
| Đường dẫn chính sách quyền riêng tư                                                                                                            | `https://vansyson1308.github.io/gym-for-everyone/privacy.html`          | `apps/web-demo/public/privacy.html` (sinh từ `apps/web-demo/src/lib/legal.ts:73`)     |

Kết quả Play hiện trên trang cửa hàng: "Không thu thập dữ liệu", "Không chia sẻ dữ liệu với bên thứ ba".

### 1.2 Vì sao "Không": từng đường dữ liệu có thể rời máy

| Đường                                                                    | Trên máy                                                     | Có rời máy không                                                                                                                                                                                | Bằng chứng                                                                                                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hình camera                                                              | xử lý trong bộ nhớ của WebView để tìm vị trí khớp, không lưu | không                                                                                                                                                                                           | `apps/web-demo/src/lib/legal.ts:84`; quyền CAMERA: `apps/android-shell/android/app/src/main/AndroidManifest.xml:53`                                                                  |
| Kết nối mạng của trang                                                   | trang do chính app phục vụ tại `https://localhost`           | không: CSP chỉ cho kết nối tới chính nguồn đó                                                                                                                                                   | `apps/android-shell/capacitor.config.json:6`, `apps/web-demo/src/lib/csp.ts:9`; INTERNET chỉ cho WebView nạp `https://localhost`: `AndroidManifest.xml:57-60`                        |
| Bản web (cùng mã trang)                                                  | test tự động ghi mọi yêu cầu mạng ở mọi chế độ               | không: test đỏ nếu có yêu cầu ra ngoài nguồn hoặc có cookie                                                                                                                                     | `apps/web-demo/tests/privacy.spec.ts:32`, `apps/web-demo/tests/privacy.spec.ts:237`                                                                                                  |
| Số liệu dùng WebView của Android System WebView                          | —                                                            | không: app tắt gửi số liệu WebView                                                                                                                                                              | `AndroidManifest.xml:18-20` (`android.webkit.WebView.MetricsOptOut = true`)                                                                                                          |
| Thư viện gửi số liệu (Google datatransport, của ML Kit/MediaPipe native) | —                                                            | không có trong APK: CI đỏ nếu có                                                                                                                                                                | `.github/workflows/android-shell.yml:116` (`tools/device/check-no-telemetry.sh`)                                                                                                     |
| Quyền khác (vị trí, danh bạ, mã quảng cáo `AD_ID`, bộ nhớ…)              | —                                                            | app không xin: CI đỏ nếu APK có quyền ngoài danh sách                                                                                                                                           | `tools/device/shellLib.ts:170-174`, `.github/workflows/android-shell.yml:115`                                                                                                        |
| Sao lưu đám mây, chuyển sang máy mới                                     | —                                                            | không: tắt sao lưu, loại mọi thư mục                                                                                                                                                            | `AndroidManifest.xml:7-9`, `apps/android-shell/android/app/src/main/res/xml/data_extraction_rules.xml:4-19`                                                                          |
| Câu trả lời hỏi sức khoẻ                                                 | chỉ trên màn hình hỏi; chỉ lưu **ngày** hoàn thành           | không                                                                                                                                                                                           | `apps/web-demo/src/lib/healthCheck.ts:9`, `apps/web-demo/src/lib/healthCheck.ts:72-86`                                                                                               |
| Lịch sử buổi tập                                                         | bộ nhớ của trang trên máy, chỉ khi người dùng chọn lưu       | không                                                                                                                                                                                           | `packages/session/src/history.ts:38`, `apps/web-demo/src/lib/localData.ts:2`                                                                                                         |
| Video chọn để chấm                                                       | xử lý trên máy, không lưu                                    | không                                                                                                                                                                                           | `apps/web-demo/src/modes/VideoScore.tsx:147-148`, `apps/web-demo/src/lib/legal.ts:84`                                                                                                |
| "Chia sẻ" / "Tải về" thẻ kết quả, clip avatar; xuất lịch sử (JSON)       | thẻ vẽ từ toạ độ khớp, không có hình camera                  | chỉ khi người dùng bấm, tới nơi họ chọn: theo 10787469 đó là hành động do người dùng khởi xướng, không phải "chia sẻ". Trong app Android đi qua bảng chia sẻ hoặc màn lưu tệp của chính Android | `apps/android-shell/android/app/src/main/java/com/gymforeveryone/web/FilesPlugin.java:77`, `apps/android-shell/android/app/src/main/java/com/gymforeveryone/web/FilesPlugin.java:105` |
| Số liệu của Capacitor CLI                                                | công cụ lúc **dựng** app trên máy dựng, không nằm trong app  | đã tắt khi dựng                                                                                                                                                                                 | `apps/android-shell/package.json:10`, `.github/workflows/android-shell.yml:28` (`CAP_TELEMETRY_DISABLED`)                                                                            |

Không quảng cáo, không tài khoản, không analytics: `apps/web-demo/src/lib/legal.ts:103-107`.

### 1.3 Còn mở

- Trang `privacy.html` viết cho bản trình duyệt (GitHub Pages, "bộ nhớ của trình duyệt"). Nội dung về dữ liệu vẫn đúng cho app (không
  thu thập, không gửi), nhưng chưa có đoạn riêng cho app Android: R33 mục 6.5 ghi cần anh Sơn duyệt câu chữ. Nên thêm trước khi gửi
  duyệt chính thức.
- Nút "Xoá mọi dữ liệu của bạn trên trang này" xoá dữ liệu của trang và các bản sao tệp đã chia sẻ trong bộ đệm của app, không xoá tệp của chính app; gỡ app thì xoá hết.

## 2. Các mục khác trong "Nội dung ứng dụng"

| Mục                                              | Trả lời                                                                                                   | Bằng chứng                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Quảng cáo (Ads)                                  | App **không** chứa quảng cáo                                                                              | `apps/web-demo/src/lib/legal.ts:107`; không quyền `AD_ID`: `tools/device/shellLib.ts:170-174` |
| Quyền truy cập ứng dụng (App access)             | Mọi chức năng dùng được không cần đăng nhập hay quyền đặc biệt                                            | không có tài khoản: `apps/web-demo/src/lib/legal.ts:103-107`                                  |
| Mã nhận dạng quảng cáo (Advertising ID)          | Không dùng                                                                                                | `tools/device/shellLib.ts:170-174`                                                            |
| Đối tượng mục tiêu (Target audience)             | **16–17** và **18 trở lên**; không chọn nhóm dưới 13 (chọn nhóm đó kéo theo chính sách Gia đình, 9867159) | Điều khoản: app dành cho người từ 16 tuổi, `apps/web-demo/src/lib/legal.ts:243-246`           |
| Ứng dụng chính phủ, tính năng tài chính, tin tức | Không                                                                                                     | —                                                                                             |
| Data safety                                      | mục 1                                                                                                     | —                                                                                             |
| Phân loại nội dung                               | mục 3                                                                                                     | —                                                                                             |
| Health apps                                      | mục 4                                                                                                     | —                                                                                             |

## 3. Bảng câu hỏi phân loại nội dung (IARC)

Trang 9859655 chỉ nói cách làm (nhập email liên hệ với IARC, chọn danh mục, trả lời, xem kết quả, gửi) và cảnh báo khai sai có thể bị gỡ
app; trang không liệt kê từng câu. Bảng dưới theo các chủ đề bảng câu hỏi hỏi; anh Sơn chọn câu trả lời đúng với chữ hiện trong Console.

- **Email:** địa chỉ anh Sơn dùng để IARC liên hệ (không ghi ở đây).
- **Danh mục:** "Tất cả các loại ứng dụng khác" (All Other App Types): app không phải trò chơi, không phải mạng xã hội, không phải cửa
  hàng hay dịch vụ phát nội dung.

| Chủ đề                                                                                            | Trả lời | Bằng chứng                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bạo lực, máu, hình ảnh đáng sợ                                                                    | Không   | hình duy nhất là avatar tự vẽ không mặt và khung xương: `CLAUDE.md` luật 4; biểu tượng `apps/android-shell/android/app/src/main/res/drawable/ic_launcher_foreground.xml:1-5` |
| Tình dục, khoả thân                                                                               | Không   | như trên                                                                                                                                                                     |
| Ngôn ngữ thô tục                                                                                  | Không   | câu thoại: `content/coach/session/lines.json` (HLV không chê ngoại hình, cân nặng: `CLAUDE.md` luật 6)                                                                       |
| Chất cấm, rượu, thuốc lá                                                                          | Không   | —                                                                                                                                                                            |
| Hài tục                                                                                           | Không   | —                                                                                                                                                                            |
| Cờ bạc, mô phỏng cờ bạc                                                                           | Không   | —                                                                                                                                                                            |
| Người dùng tương tác hoặc trao đổi nội dung với nhau (chat, diễn đàn, nội dung do người dùng tạo) | Không   | không tài khoản, không máy chủ: `apps/web-demo/src/lib/legal.ts:103-107`                                                                                                     |
| Chia sẻ vị trí của người dùng                                                                     | Không   | không quyền vị trí: `tools/device/shellLib.ts:170-174`                                                                                                                       |
| Mua hàng số trong app                                                                             | Không   | không thư viện thanh toán; giấy phép classpath release kiểm ở `.github/workflows/android-shell.yml` (`shell-check.ts deps`)                                                  |
| Truy cập Internet không giới hạn (trình duyệt)                                                    | Không   | WebView chỉ nạp trang trong APK, CSP chỉ cho chính nguồn đó: `apps/web-demo/src/lib/csp.ts:9`                                                                                |
| Chia sẻ thông tin cá nhân của người dùng với bên thứ ba                                           | Không   | mục 1                                                                                                                                                                        |

Kết quả dự kiến là mức thấp nhất của mỗi hệ thống phân loại, nhưng con số do IARC tính và cơ quan phân loại có thể sửa; không ghi trước
con số nào ở đây.

## 4. Health apps declaration

Theo 14738291, mọi app trên Play (cả khi đang thử kín) phải điền biểu mẫu này.

| Câu hỏi                                                                                         | Trả lời                                                                                      | Lý do và bằng chứng                                                                                                 |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Tính năng sức khoẻ                                                                              | **Sức khỏe và thể hình → Hoạt động và thể hình** (Health and fitness → Activity and Fitness) | app đếm rep, tính thời gian giữ, dẫn buổi tập: `apps/web-demo/src/lib/legal.ts` (Điều khoản, mục "Ứng dụng làm gì") |
| Thiết bị y tế (Medical Device Apps)                                                             | **Không chọn**                                                                               | "không phải thiết bị y tế": `apps/web-demo/src/lib/legal.ts:54`                                                     |
| Vật lý trị liệu và phục hồi chức năng, quản lý bệnh, hỗ trợ quyết định lâm sàng… (nhóm Medical) | **Không chọn**                                                                               | hai bài gối là bài tập thử nghiệm; số đo gối ghi rõ "không phải chẩn đoán": `apps/web-demo/src/lib/i18n.ts:332`     |
| Dinh dưỡng, giấc ngủ, căng thẳng, chu kỳ kinh nguyệt                                            | Không chọn                                                                                   | app không có các tính năng đó                                                                                       |
| Nghiên cứu trên người (Health subjects research)                                                | Không chọn                                                                                   | —                                                                                                                   |
| Health Connect                                                                                  | Không dùng                                                                                   | không quyền Health Connect: `tools/device/shellLib.ts:170-174`                                                      |

Chính sách Health Content and Services (16679511) đòi hỏi, và bản R35 đã đáp ứng:

- App sức khoẻ không phải thiết bị y tế phải có trong **mô tả** câu miễn trừ "not a medical device and does not diagnose, treat, cure,
  or prevent any medical condition": có nguyên văn trong `docs/store/listing.en.md`, bản dịch trong `docs/store/listing.vi.md`; test
  `store.test.ts` giữ cả hai.
- Nhắc người dùng hỏi chuyên gia y tế: có trong mô tả và trong app (`apps/web-demo/src/lib/legal.ts:54`, phần hỏi sức khoẻ).
- App dùng cảm biến của máy cho tính năng sức khoẻ phải nêu máy tương thích trong mô tả: mục "Cần gì" của mô tả (Android 8.0, minSdk 26
  ở `apps/android-shell/android/variables.gradle:2`; WebView ≥ 100 ở `apps/android-shell/capacitor.config.json:10`; camera không bắt
  buộc ở `AndroidManifest.xml:55-56`).
- Chỉ xin quyền cần cho chức năng chính: CAMERA và INTERNET (`tools/device/shellLib.ts:170-174`).
