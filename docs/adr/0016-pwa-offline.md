# ADR-0016: Bản demo web cài được và chạy offline (service worker tự viết)

- Trạng thái: **Chấp nhận** (R13, MS-13).
- Liên quan: `docs/DESIGN.md`, ADR-0015 (gói giọng), luật vàng 5 (riêng tư), MS-3 (không kết nối ra ngoài nguồn của trang).
- Code: `apps/web-demo/sw/sw.js` (mẫu), `apps/web-demo/src/lib/precache.ts` (danh sách file), plugin `gfe-sw` và `gfe-head`
  trong `apps/web-demo/vite.config.ts`, `apps/web-demo/src/lib/pwa.ts`, `apps/web-demo/src/components/UpdateBanner.tsx`,
  `apps/web-demo/brand/` (icon, manifest, ảnh chia sẻ; vẽ bằng `scripts/brand.ts`).
- Test: `apps/web-demo/src/__tests__/precache.test.ts` (Node), `apps/web-demo/tests/pwa.spec.ts` (Playwright, Chromium).

## Bối cảnh

MS-13 yêu cầu trang cài được lên màn hình chính, chạy offline sau lần tải đầu, vẫn kiểm sha256 của model và wasm, và có
cách cập nhật phiên bản. Trang có hai nhóm file rất khác nhau:

- phần lõi (HTML, JS, CSS, dữ liệu khớp của bản xem thử, gói giọng, icon): khoảng 2,4 MB;
- phần camera (model `pose_landmarker_full.task` 9,4 MB và hai bộ wasm MediaPipe, mỗi bộ khoảng 11 MB): khoảng 32 MB trong `dist`, nhưng một trình duyệt chỉ tải model, một bộ wasm (bản SIMD hoặc bản không SIMD) và file JS của nó: khoảng 21 MB.

Thư viện có sẵn (Workbox, vite-plugin-pwa) là Apache-2.0/MIT, dùng được về license, nhưng kéo thêm nhiều phụ thuộc và sinh
mã khó soát cho một trang có cam kết "không gửi gì ra ngoài". Đề bài R13 cũng yêu cầu service worker tự viết.

## Quyết định

1. **Service worker tự viết, không thư viện.** Mẫu ở `sw/sw.js` (khoảng 130 dòng). Sau `vite build`, plugin `gfe-sw` duyệt
   toàn bộ `dist`, tính sha256 từng file, dựng danh sách bằng `buildPrecache` và dán vào mẫu thành `dist/sw.js`.
2. **Hai tầng.**
   - *core*: tải và cache ngay khi cài. Mỗi file tải lại không qua cache HTTP (`cache: 'no-cache'`) rồi so sha256; lệch
     một file thì việc cài thất bại và bản cũ vẫn chạy. Như vậy một lần deploy dở dang (CDN của Pages còn giữ file cũ) không
     thể ghép hai phiên bản vào cùng một cache.
   - *camera*: không tải khi cài (khoảng 21 MB thực tải, người chỉ xem thử không cần). Lần đầu chế độ camera xin model/wasm, worker tải,
     so sha256, đúng mới cache; sai thì trả lỗi 502 và không cache. Trang vẫn kiểm sha256 của model lần nữa như R12.
     Cache camera đặt khoá theo sha256 nên bản mới dùng cùng model/wasm không tải lại model và wasm.
   - *bỏ qua*: `sw.js`, `measure.html` và script riêng của nó (trang đo trong CI, không liên kết), `og.png` (chỉ trình xem
     trước liên kết tải).
3. **Chỉ trả lời yêu cầu GET trong phạm vi của nó.** Yêu cầu khác đi thẳng ra mạng như không có worker. Worker không gọi
   mạng ngoài việc tải file của chính trang (test `precache.test.ts` đếm đúng 2 lời gọi `fetch` trong mẫu).
4. **Phiên bản** = 12 ký tự đầu sha256 của danh sách "đường dẫn sha256" đã sắp xếp. File nào đổi thì `sw.js` đổi, trình duyệt
   cài bản mới song song. Trang hiện thanh "Có bản mới của trang. [Tải lại]"; bấm thì trang gửi `SKIP_WAITING`, worker mới
   nhận quyền và trang tải lại đúng một lần. Thanh này ẩn khi đang ở màn hình tập (không cắt ngang một hiệp). Trang hỏi bản
   mới khi được mở lại (`visibilitychange`).
   Lần chạm vào thanh cập nhật không mở khoá âm thanh: trong Chromium, nếu cùng một lần chạm vừa tạo `AudioContext`, tải
   và giải mã gói giọng, vừa gửi `SKIP_WAITING`, worker mới đứng mãi ở trạng thái `installed` (tái hiện được trong
   `pwa.spec.ts`; gửi lệnh 2 giây sau lần chạm khác thì chạy đúng). Lần chạm đó tải lại trang nên không cần âm thanh.
5. **Chỉ đăng ký ở bản build** (`import.meta.env.PROD`): máy chủ dev phục vụ file nguồn mà danh sách không biết.
6. **Manifest và icon:** `manifest.webmanifest` tĩnh trong `brand/`, đường dẫn tương đối (chạy được ở `./` lẫn
   `/gym-for-everyone/`), `display: standalone`, icon 192/512, icon maskable 512 (hình nằm trong vùng an toàn 80%),
   `apple-touch-icon` 180, favicon SVG, `orientation: portrait` (màn dọc là màn chính; chỉ khoá khi chạy như app đã cài, tab trình duyệt vẫn xoay được). Mọi hình tự vẽ: avatar không mặt trên nền tối, vòng đếm màu xanh.
7. **Ảnh chia sẻ `og.png`** 1200×630 chụp từ chính trang (bản xem thử `pushup-hips`, rep 7/14, thẻ sửa form), chỉ có avatar
   và giao diện. `og:image` là URL tuyệt đối khi build biết nơi đăng (`GFE_BASE`, gốc `GFE_ORIGIN`), nếu không thì tương đối.

## Hệ quả

- Mở trang một lần khi có mạng là dùng được bản xem thử, buổi tập theo dữ liệu khớp, trang nghe giọng ở chế độ máy bay.
  Chế độ camera chạy offline **sau khi đã mở camera một lần khi có mạng** (lúc đó model và wasm mới được cache). Ghi rõ
  điều này trong README.
- Cache Storage giữ file của trang (không có khung hình, không có dữ liệu người dùng). Test riêng tư MS-3 vẫn kiểm cookie,
  localStorage, sessionStorage bằng 0.
- Nếu một file deploy hỏng (sha256 lệch), bản mới không được cài; người dùng tiếp tục ở bản cũ cho tới lần deploy sau.
- Playwright: `pwa.spec.ts` chỉ chạy trên Chromium (dự án có camera giả). WebKit và Firefox vẫn chạy `cross.spec.ts` với
  service worker được phép, nên một lỗi đăng ký worker ở hai trình duyệt đó sẽ hiện thành lỗi trang.
