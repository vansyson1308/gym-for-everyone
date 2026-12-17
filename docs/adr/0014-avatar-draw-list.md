# ADR-0014: Avatar thân người dạng danh sách hình vẽ (`packages/avatar`)

- Trạng thái: **Chấp nhận** (R13, MS-10).
- Liên quan: `docs/DESIGN.md` §6.3, `docs/VIRTUAL_BODY.md`, luật vàng 4 (không mặt người thật), luật vàng 7 (logic trong TS thuần).
- Code: `packages/avatar/src/{body,parts,smooth}.ts`; test `packages/avatar/src/__tests__/avatar.test.ts`.

## Bối cảnh

Màn tập R12 vẽ khung xương bằng các đường mảnh. QC-R12 yêu cầu một hình thân người dễ nhìn hơn đè lên người tập: tay,
chân thành khối bo tròn, có thân và đầu, phần nào lỗi thì đổi màu, phần nào máy không thấy thì không bịa. Web demo vẽ
bằng canvas 2D; app mobile (M2) sẽ vẽ bằng Skia. Hai nơi phải ra cùng một hình.

## Các lựa chọn

1. **Vẽ thẳng trong từng nền tảng** (canvas ở web, Skia ở app). Đơn giản lúc đầu, nhưng hình học (độ dày, thứ tự trước
   sau, ẩn phần khuất) viết hai lần và không test được bằng Node.
2. **Mô hình 3D có rig** (glTF, three.js / Filament). Đẹp hơn nhưng nặng, cần ước lượng xoay khớp từ landmark 2D (dễ
   sai), và tài sản 3D phải tự làm hoặc kiểm license; Mixamo bị cấm (luật vàng 3).
3. **Gói TS thuần trả về danh sách hình đã sắp theo độ sâu** (chọn). Mỗi nền tảng chỉ việc tô đa giác theo thứ tự.

## Quyết định

1. **Đầu vào:** 33 landmark chuẩn hoá `{x, y, z?, v}` (cùng dạng `@gfe/core`), tỉ lệ khung, kích thước vùng vẽ, chế độ
   `contain`/`cover`, lật gương, khung cắt (tuỳ chọn), ngưỡng hiện rõ `minVis` của bài, bản đồ tô lỗi.
2. **Đầu ra:** `DrawList = { shapes, unit }`. Mỗi `shape` có `kind` (`capsule` cho tay chân và cổ, `torso` là tứ giác
   bo góc, `head` là elip), toạ độ pixel, `path` là đường viền khép kín đã tính sẵn (canvas và Skia đều tô được bằng
   `moveTo/lineTo`), `depth`, `fill`, `stroke`, `alpha`, `tone` (`body`/`attention`/`danger`) và khoá phần (`left:thigh`…).
   Danh sách đã sắp **xa trước, gần sau**.
3. **Tỉ lệ thân:** đơn vị `T` = độ dài thân (giữa hai vai → giữa hai hông) đo trên chính landmark. Bán kính mỗi đoạn là
   một hệ số nhân `T` (`RADII`). Không dùng độ rộng vai làm đơn vị vì khi người quay nghiêng độ rộng vai chiếu xuống gần
   0. Bề ngang thân lấy độ rộng vai/hông chiếu lên pháp tuyến của trục thân, tối thiểu `0,21·T` (vai) và `0,19·T`
   (hông), nên người nghiêng không thành một sợi chỉ.
4. **Độ sâu:** nếu ≥ 80% landmark thân có `z` thì dùng `z` (MediaPipe: nhỏ hơn là gần camera). Nếu không có `z` (dữ
   liệu xem thử R12, `synth`), suy từ độ hiện rõ: hai bên lệch nhau > 0,1 là đứng nghiêng, bên rõ hơn là bên gần
   (−0,3), bên kia xa (+0,3), thân 0, đầu −0,05; đứng chính diện thì thân ở sau cùng, rồi chân, tay, đầu.
5. **Đầu:** một elip `0,17T × 0,21T` phía trên vai theo trục thân, kéo nhẹ về phía mũi (chỉ dùng điểm mũi, đúng như
   detector đã bỏ các điểm mặt chi tiết). Không mắt, không miệng, không tóc: không có khuôn mặt.
6. **Không bịa:** phần có một đầu mút hiện rõ < 0,15 (`DEFAULT_HIDE_VIS`) hoặc toạ độ không hữu hạn thì không vẽ; phần
   có hiện rõ < `minVis` vẽ mờ (`alpha` 0,35). Không có vai hoặc hông thì không vẽ gì.
7. **Tô lỗi:** `partsForRule(def, ruleId, side?)` đọc định nghĩa luật trong `content/exercises` và đi theo cây khung
   xương để ra các phần liên quan (vd. `pushup.hipSag` → thân, đùi, cẳng chân). `highlightFor` gộp nhiều lỗi, `danger`
   thắng `attention`, `info` bỏ qua.
8. **Làm mượt:** `AvatarSmoother` (bộ lọc One-Euro) chỉ dùng ở lớp vẽ, trả mảng mới, khởi động lại sau khoảng trống
   > 500 ms. Engine vẫn nhận landmark gốc.
9. **Không phụ thuộc:** gói không import React, React Native hay `@gfe/core` lúc chạy (chỉ kiểu cấu trúc), test bằng Node.

## Hệ quả

- Web (`apps/web-demo`) và app M2 dùng chung hình học; Skia chỉ cần một hàm tô `path` tương tự canvas.
- Hình là khối phẳng, không phải 3D thật: tay chân bị che được thể hiện bằng thứ tự vẽ và màu nhạt hơn của bên xa,
  không bằng ánh sáng.
- Khi không có `z`, thứ tự trước sau dựa trên giả định "bên rõ hơn là bên gần". Với dữ liệu R12 (camera đặt nghiêng)
  giả định này đúng với cách MediaPipe trả độ hiện rõ; ở góc 45° có thể sai một chút, chỉ ảnh hưởng thứ tự vẽ.
- Hệ số `RADII`, `HEAD`, `TORSO_MIN_HALF` là lựa chọn thẩm mỹ của dự án (tỉ lệ người lớn làm tròn), không phải số đo
  nhân trắc.
