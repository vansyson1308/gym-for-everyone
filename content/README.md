# content/

Dữ liệu nội dung của app (không phải code):

| Thư mục | Nội dung | Từ milestone |
|---|---|---|
| `exercises/` | `ExerciseDef` JSON (SPEC §5), kiểm tra bằng JSON Schema qua `yarn validate:content` | M1 |
| `coach/<persona>/` | Câu thoại YAML theo `docs/COACH_BRAIN.md` | M3 |
| `motion/` | Motion clip JSON cho avatar (≤ 40 KB/clip) | M4 |

Không commit video. Nguồn dữ liệu phải đăng ký trong `docs/ASSET_LICENSES.md`.
Test mẫu (`content/__tests__`): thư mục bắt buộc tồn tại, mọi JSON parse được, không có file video.

## exercises/ (từ R02)

- `content/exercises/<id>.json`: một `ExerciseDef` mỗi bài, khớp `content/schema/exercise.schema.json`
  (bản JSON của kiểu `ExerciseDef` trong `packages/core/src/exercise.ts`).
- `catalog: "v1"` = 22 bài "Có sẵn" của `docs/EXERCISE_CATALOG.md`; `"hidden"` = giữ trong kho, không hiện trong app.
- `content/exercises/_cues.json`: concept → câu sửa ngắn `{vi, en}` (≤ 10 từ). Mỗi `cueConcept` của luật form phải có ở đây.
- 41 file được sinh một lần từ cấu hình upstream (MIT) bằng `tools/content/convert-upstream.ts`; từ nay sửa
  trực tiếp JSON theo skill `gfe-exercise-authoring`. `source.notes` ghi những gì đã đổi so với upstream.
- `yarn validate:content`: JSON Schema (ajv) + kiểm tra tham chiếu chéo (`checkExerciseDef`) + ROM khớp pha +
  đủ cue + danh sách v1 khớp catalog. Chạy trong job `test` của CI.
