# content/

Dữ liệu nội dung của app (không phải code):

| Thư mục | Nội dung | Từ milestone |
|---|---|---|
| `exercises/` | `ExerciseDef` JSON (SPEC §5), kiểm tra bằng JSON Schema qua `yarn validate:content` | M1 |
| `coach/<persona>/` | Câu thoại YAML theo `docs/COACH_BRAIN.md` | M3 |
| `motion/` | Motion clip JSON cho avatar (≤ 40 KB/clip) | M4 |

Không commit video. Nguồn dữ liệu phải đăng ký trong `docs/ASSET_LICENSES.md`.
Test mẫu (`content/__tests__`): thư mục bắt buộc tồn tại, mọi JSON parse được, không có file video.
