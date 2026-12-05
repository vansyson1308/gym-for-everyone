# tools/

Công cụ chạy trên máy dev/CI (không đóng gói vào app).

| Thư mục | Mục đích | Từ milestone |
|---|---|---|
| `lib/` | Hàm dùng chung (vd. `sha256` cho manifest) | M0 |
| `i18n/` | Phát hiện chuỗi giao diện hard-code trong `example/src` (TypeScript compiler API) | M0 |
| `fixtures/` | Tải video có license → MediaPipe Pose Landmarker → landmark JSON + nhãn | M1 |
| `voice/` | Pipeline VieNeu-TTS → voice pack (`docs/VOICE_PIPELINE.md`) | M3 |
| `motion/` | World landmarks → motion clip cho avatar (`docs/VIRTUAL_BODY.md`) | M4 |

Video tải về và môi trường Python đặt trong `.cache/` hoặc `tools/**/videos/`, `tools/**/.venv/` (đã gitignore).
Test: `yarn test --selectProjects tools`.
