# App Gym for Everyone (`example/`)

Đây là app thật của dự án (giữ tên thư mục `example/` theo
[ADR-0002](../docs/adr/0002-repo-layout-storage-audio.md)). Workspace: `gym-for-everyone-app`.

- Mã nguồn: `src/` — `App.tsx` (điều hướng), `screens/`, `components/`, `i18n/` (vi mặc định, en),
  `camera-demo/` (demo camera nhận diện tư thế của thư viện gốc, trong mục "Thử nghiệm").
- Icon tạm (vector): `assets/icon/gfe-icon.svg`; Android dùng adaptive icon
  `android/app/src/main/res/drawable/ic_launcher_foreground.xml`, iOS dùng `AppIcon-1024.png` render từ SVG.
- App id: `com.gymforeveryone.app` (Android `applicationId`, iOS bundle id).

Lệnh (chạy từ thư mục gốc repo):

```bash
yarn example start
```

```bash
yarn example android
```

```bash
yarn example build:android
```

```bash
yarn example build:ios
```

Xem thêm README ở thư mục gốc.
