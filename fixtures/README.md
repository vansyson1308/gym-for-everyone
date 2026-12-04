# fixtures/

Dữ liệu tư thế để test hồi quy TS core trên Node. **Không chứa video**, chỉ toạ độ khớp đã trích xuất.

Định dạng một file (`fixtures/<bài>/<clip-id>.json`):

```json
{
  "meta": {
    "id": "squat-pexels-123-a",
    "exercise": "squat",
    "kind": "positive | negative | fault",
    "synthetic": false,
    "source": { "url": "...", "license": "Pexels License", "sha256": "..." },
    "fps": 30,
    "labels": { "reps": 8, "holds": [], "faults": [] }
  },
  "frames": [ { "t": 0, "lm": [ { "x": 0.5, "y": 0.4, "v": 0.98 } ], "src": "mediapipe", "width": 720, "height": 1280, "mirrored": false } ]
}
```

- Mỗi frame phải hợp lệ theo `validatePoseFrame` của `@gfe/core` (33 điểm).
- Điểm mặt chi tiết (mắt, tai, miệng — `DETAILED_FACE_LANDMARKS`) phải là `{ "x": 0, "y": 0, "v": 0 }`.
- Nguồn video đăng ký trong `docs/ASSET_LICENSES.md`.

`_synthetic/standing-still.json` là fixture tự dựng bằng tay (3 frame, không từ video) chỉ để kiểm tra bộ nạp ở M0.
