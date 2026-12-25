# fixtures/

Dữ liệu tư thế để đo độ chính xác và test hồi quy TS core trên Node. **Không chứa video, không chứa ảnh**, chỉ toạ độ
khớp đã trích xuất và nhãn do người gắn.

Mỗi clip gồm hai file cùng tên trong `fixtures/<bài>/` (hoặc `_negative/`, `_synthetic/`):

- `<id>.landmarks.json`: do `tools/fixtures/extract.py` sinh ra.

  ```json
  {
    "meta": {
      "id": "squat-wmc-fitnessscape-a", "exercise": "squat", "view": "oblique", "synthetic": false,
      "source": { "url": "...", "licensePage": "...", "license": "CC BY 3.0", "author": "...", "sha256": "...", "trim": null },
      "extractor": { "tool": "mediapipe", "version": "1.3.0", "model": "pose_landmarker_full.task", "modelSha256": "..." },
      "fps": 30
    },
    "frames": [ { "t": 0, "lm": [ { "x": 0.5, "y": 0.4, "z": -0.1, "v": 0.98 } ], "src": "mediapipe", "width": 1280, "height": 720, "mirrored": false } ]
  }
  ```

- `<id>.labels.json`: nhãn ground truth do người gắn (xem `tools/fixtures/README.md`, mục "Gắn nhãn").

  ```json
  {
    "id": "squat-wmc-fitnessscape-a",
    "evaluate": [
      { "exercise": "squat", "kind": "positive", "reps": 2, "repEndsMs": [3500, 6500],
        "faults": [ { "ruleId": "squat.kneesCaving", "fromMs": 1200, "toMs": 2400 } ], "faultsComplete": true }
    ],
    "method": "cách gắn nhãn", "labeledBy": "builder (R02)", "reviewed": false
  }
  ```

  - `kind`: `positive` (làm đúng), `fault` (có lỗi form đã gắn nhãn), `negative` (không phải bài này: phải đếm 0 rep).
    Một clip có thể được chấm như nhiều bài (vd. clip jumping jack là clip âm cho squat và lunge).
  - `reps` + `repEndsMs` (bài rep): số rep người đếm và thời điểm kết thúc từng rep (về lại tư thế bắt đầu).
    `repEndsMs` có thể bỏ nếu quy ước bắt đầu/kết thúc của clip khác định nghĩa bài (ghi lý do trong `method`).
  - `holdMs` (bài giữ): tổng thời gian giữ đúng tư thế.
  - `faults`: lỗi form theo `ruleId` của `content/exercises/<bài>.json` và khoảng thời gian.
    `faultsComplete: true` nghĩa là mọi lỗi trong clip đều đã gắn nhãn, nên phát hiện ngoài nhãn là báo ảo.

  - `split: study` (R24, `_prone/`): các đoạn tư thế nằm sấp để đo một góc (ADR-0033). `evaluate` rỗng, thay vào đó là
    `postures` (`knees`, `sunk`, `sagging`, `straight-arm`, từ `fromMs` tới `toMs`). Không cổng nào chấm chúng.

Ràng buộc (kiểm tra bởi `fixtures/__tests__/fixtures.test.ts`):

- Mỗi frame hợp lệ theo `validatePoseFrame` của `@gfe/core` (33 điểm), `t` tăng dần.
- Điểm mặt chi tiết (mắt, tai, miệng — `DETAILED_FACE_LANDMARKS`) là `{ "x": 0, "y": 0, "v": 0 }`. Mũi được giữ làm
  mốc đầu thô.
- Fixture thật có sha256 của video nguồn và của model. Nguồn video đăng ký trong `docs/ASSET_LICENSES.md`.
- Chỉ có file `.landmarks.json` / `.labels.json` và `.<bộ nhận dạng>.landmarks.json.gz`, mỗi file < 5 MB.

`_synthetic/standing-still` là fixture tự dựng bằng tay (3 frame, không từ video). Các clip tổng hợp khác được sinh lúc
chạy bởi `tools/fixtures/synthetic.ts` (không commit) và được báo cáo riêng: chúng kiểm tra khung đo, **không** đo độ
chính xác thật.

**Landmark của bộ nhận dạng trong app (R07, ADR-0006):** `<id>.<mlkit|mp-lite|mp-full>.landmarks.json.gz` là toạ độ
khớp mà bộ nhận dạng của app thấy khi phát lại clip trên emulator (job `device-replay`, artifact
`replay-fixtures-<sha>`, lệnh `tools/device/replay.ts fixtures`). Cùng dạng fixture, cùng thời gian nhãn
(`meta.extractor.offsetMs`), điểm mặt chi tiết bằng 0, chỉ toạ độ khớp (không ảnh). Mỗi lượt lấy **lần chạy trung vị**
theo số rep trong 3 lần (`meta.extractor.replayRun`). Nén gzip mọi file (không chỉ file > 5 MB) để repo không phình
thêm ~250 MB JSON. `meta.extractor.commit` là sha merge ref của PR mà workflow chạy.

Chạy đánh giá: `yarn eval:fixtures` (bảng markdown theo bài) hoặc `yarn eval:fixtures --json` (kết quả từng clip). Thêm
`--detector <mediapipe|mlkit|mp-lite|mp-full>` để chạy trên landmark của một bộ nhận dạng (mặc định `mediapipe` = fixture
Python); `yarn noise:fixtures --detector <id>` đo nhiễu tương ứng.
