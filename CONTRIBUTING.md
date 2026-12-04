# Đóng góp cho Gym for Everyone

Cảm ơn bạn đã muốn góp sức! Mọi đóng góp đều quý, lớn hay nhỏ. Vui lòng đọc
[Quy tắc ứng xử](./CODE_OF_CONDUCT.md) trước khi tham gia.

## Chuẩn bị

- Node.js theo [`.nvmrc`](./.nvmrc), Yarn 4 (có sẵn trong repo; không dùng `npm install`).
- `yarn install` ở thư mục gốc.
- Android: JDK 17 + Android SDK. iOS: macOS + Xcode + CocoaPods.

Repo là monorepo Yarn workspaces:

- Thư mục gốc: thư viện native nhận diện tư thế (Nitro Modules). Sửa `*.nitro.ts` → chạy `yarn nitrogen`.
- `example/`: app Gym for Everyone.
- `packages/core`, `packages/coach`: TypeScript thuần, không import React Native.
- `content/`, `tools/`, `fixtures/`: dữ liệu, công cụ, dữ liệu test.

## Kiểm tra trước khi gửi PR

```bash
yarn lint && yarn typecheck && yarn test
```

- Mọi thay đổi logic phải có test (Jest chạy trên Node).
- Chuỗi giao diện thêm vào `example/src/i18n/vi.ts` và `en.ts`, không viết thẳng trong JSX (có test chặn).
- CI phải xanh (lint, typecheck, test, build Android, build iOS Simulator).

## Commit và PR

- Commit theo [Conventional Commits](https://www.conventionalcommits.org/), viết tiếng Anh (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `chore:`...).
- Code và comment tiếng Anh; tài liệu trong `docs/` tiếng Việt.
- Quyết định kỹ thuật lớn → viết ADR trong `docs/adr/`.
- PR nhỏ, một mục đích. Mô tả cách bạn đã kiểm tra.

## License và nội dung

- Chỉ đưa vào code/dữ liệu có license MIT, BSD, Apache-2.0, Unlicense hoặc CC0, và đăng ký trong
  [`docs/ASSET_LICENSES.md`](./docs/ASSET_LICENSES.md) (code chép vào repo ghi thêm trong [`NOTICE`](./NOTICE)).
- Không commit video, không dùng file nhân vật/animation từ Mixamo, không dùng ảnh/mặt người thật.
- Không thêm analytics, telemetry hay gửi dữ liệu camera ra khỏi máy.
- Nội dung không đưa lời khuyên y tế, không chê ngoại hình/cân nặng.

## Báo lỗi

Mở issue kèm: phiên bản app, dòng máy + phiên bản Android/iOS, các bước tái hiện, ảnh chụp màn hình nếu có.
