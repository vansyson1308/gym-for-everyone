# ADR-0019: Chia sẻ dựng từ toạ độ khớp, không từ hình camera

- Trạng thái: **Chấp nhận** (R14-web, MS-15…MS-17).
- Liên quan: `docs/DESIGN.md` §6.11–6.13, ADR-0014 (avatar), ADR-0016 (PWA), luật vàng 4 (không mặt người thật) và 5
  (riêng tư), MS-3 (không kết nối ra ngoài nguồn của trang).
- Code: `packages/avatar/src/frame.ts`, `apps/web-demo/src/lib/share/` (`reel.ts`, `paint.ts`, `card.ts`, `clip.ts`,
  `share.ts`, `link.ts`), `apps/web-demo/src/components/SharePanel.tsx`, `InstallPrompt.tsx`.
- Test: `packages/avatar/src/__tests__/frame.test.ts`, `apps/web-demo/src/__tests__/share.test.ts`,
  `apps/web-demo/tests/{stage,share,viral,privacy,pwa}.spec.ts`.

## Bối cảnh

MS-16 muốn người tập khoe kết quả (ảnh, clip ngắn) mà không lộ mặt, không lộ nhà, và trang vẫn giữ cam kết "không gửi gì
ra ngoài". Có ba cách:

1. Quay màn hình camera rồi làm mờ mặt: vẫn lộ phòng, lộ dáng người; làm mờ hỏng là lộ mặt. Trái luật 4 và 5.
2. Dựng ảnh/clip trên máy chủ: trái MS-3, cần tài khoản, cần lưu trữ.
3. **Dựng lại từ dữ liệu đã có trên máy:** engine vốn đã có 33 toạ độ khớp mỗi khung và các sự kiện rep. Avatar vẽ từ
   toạ độ (ADR-0014) nên ảnh và clip chỉ cần toạ độ và con số.

## Quyết định

1. Chọn cách 3. Trong buổi tập, `ReelRecorder` giữ toạ độ khớp (không giữ frame) tối đa 90 s mỗi hiệp, chỉ trong bộ nhớ;
   rời trang là mất. Kiểu `ShareStats` chỉ có bài, số đếm, đạt form, giây giữ, nhịp, số hiệp, liên kết; `checkShareInput`
   từ chối mọi trường khác lúc chạy (test có `@ts-expect-error` cho đầu vào dạng video).
2. Thẻ PNG vẽ trên canvas, mã hoá bằng `toDataURL` đồng bộ. Lý do: trong Chromium chạy headless, `toBlob` và
   `convertToBlob` có lúc không bao giờ gọi lại ở thẻ thứ hai, làm test treo; `toDataURL` chậm hơn vài chục ms nhưng chắc chắn.
3. Clip ghi bằng `MediaRecorder` từ `canvas.captureStream`, vẽ theo thời gian thực. Chọn mp4 (H.264) nếu trình duyệt có
   (Chromium mới, Safari) vì dễ chia sẻ lên mạng xã hội, không thì webm. Không thêm thư viện mã hoá video.
4. Chia sẻ bằng Web Share API với file nếu `navigator.canShare({files})` đúng; không thì tải xuống. Không có nút "tải lên".
5. Liên kết thách đấu chỉ mang `bài-rep x hiệp`, kiểm theo giới hạn của buổi tập, mã lạ thì bỏ qua. Không mang tên người
   gửi, không mang mã định danh: không ai theo dõi được ai đã gửi cho ai.
6. Tự căn khung (MS-15) là hình học thuần trong `packages/avatar`, dùng chung cho màn tập, thẻ và clip.

## Hệ quả

- Ảnh và clip luôn sạch về riêng tư. Đổi lại chúng không "thật" như quay camera: là avatar, không phải người.
- Clip ghi theo thời gian thực nên mất đúng 5–8 s chờ; trong lúc đó nút clip báo đang làm và không bấm lại được. Trình duyệt không có `MediaRecorder` với
  `captureStream` thì không có clip, chỉ có thẻ.
- Gợi ý cài dựa vào sự kiện `beforeinstallprompt` (Chromium); Safari không có sự kiện này nên không hiện gợi ý.
