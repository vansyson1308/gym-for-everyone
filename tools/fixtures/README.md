# tools/fixtures

Pipeline offline: video công khai có license → landmark MediaPipe → fixture trong `fixtures/`. Chỉ chạy trên máy dev,
không đóng gói vào app. Quy trình chi tiết: skill `gfe-fixture-pipeline`.

## Cài đặt (một lần)

```bash
python3 -m venv tools/fixtures/.venv
tools/fixtures/.venv/bin/pip install -r tools/fixtures/requirements.txt
```

Linux không có GPU/màn hình: MediaPipe cần `libEGL.so.1`, `libGLESv2.so.2` (Ubuntu: `apt-get install libegl1 libgles2`).

Phiên bản ghim: `mediapipe==1.3.0`, model `pose_landmarker_full.task` bản `/1/` với sha256 trong `manifest.yaml`.

## Chạy

```bash
tools/fixtures/.venv/bin/python tools/fixtures/download.py <id>            # model + video vào .cache/, kiểm sha256
tools/fixtures/.venv/bin/python tools/fixtures/extract.py <id> --preview 0.25  # landmark + ảnh xem trước tạm
yarn eval:fixtures
```

- `manifest.yaml`: model (URL, sha256) và danh sách video (`id`, `url`, `license_page`, `platform`, `license`,
  `author`, `exercise`, `view`, `trim`, `sha256`). `exercise: _negative` cho clip không thuộc bài nào.
  `crop: [rộng, cao, x, y]` (tuỳ chọn) lấy một người trong hình đông người, phóng gấp đôi trước khi đọc khớp.
- `reserved.json`: nguồn dành cho holdout niêm phong (`docs/MILESTONES.md`). **Đọc danh sách này trước khi mở trang của bất kỳ nguồn
  nào.** `download.py` và `extract.py` từ chối, `fixtures.test.ts` kiểm tra manifest.
- `restAngle.ts`: hai phân bố góc vai, hông, gối (chống gối, hông chạm sàn) và lời an toàn theo từng ngưỡng (ADR-0033).
- `download.py`: tải về `.cache/` (gitignore), dừng nếu sha256 không khớp. Video chưa có sha256 thì in ra để ghi vào
  manifest.
- `extract.py`: MediaPipe Pose Landmarker (chế độ VIDEO, 1 người) → `fixtures/<exercise>/<id>.landmarks.json`. Xoá
  điểm mặt chi tiết, làm tròn 4 chữ số, không lưu ảnh. `--preview S` ghi ảnh JPEG mỗi S giây vào `.cache/preview/<id>/`
  để gắn nhãn; xoá sau khi gắn nhãn, không commit.
- `evalLib.ts` / `eval.ts`: chạy mọi fixture có nhãn (và clip tổng hợp trong `synthetic.ts`) qua `ExerciseEngine`, so
  với nhãn, in bảng theo bài.

## Gắn nhãn

1. Chạy `extract.py <id> --preview 0.25`, ghép ảnh thành contact sheet, xem từng khung (ảnh gốc từ video, không phải
   khung xương: nhãn không được dựa vào chính detector đang đo).
2. Đếm rep, ghi thời điểm kết thúc từng rep (khung đầu tiên về lại tư thế bắt đầu), khoảng thời gian lỗi form theo
   `ruleId`, hoặc thời gian giữ.
3. Ghi cách làm vào `method`, `labeledBy`, `reviewed: false` (QC kiểm tra ngẫu nhiên rồi đổi thành `true`).

## Chỉ số trong bảng

| Cột | Nghĩa |
|---|---|
| Rep nhãn / Rep đếm | Tổng rep người đếm / tổng `REP_DONE` của engine (mọi outcome) |
| Khớp | Rep đếm khớp rep nhãn trong ±700 ms (nếu nhãn có `repEndsMs`; không có thì lấy min) |
| Rep ảo / Sót | Rep đếm không khớp nhãn / rep nhãn không được đếm |
| Clip đếm đúng | Số clip có số rep đếm = số rep nhãn |
| Lệch thời điểm TB | Trung bình \|thời điểm REP_DONE − thời điểm kết thúc rep theo nhãn\| |
| Rep ảo trên clip âm | Rep đếm được trên clip `negative` (phải = 0) |
| Sai số giữ TB | Trung bình \|thời gian giữ đo − nhãn\| |
| Lỗi form P / R | Precision = đợt lỗi phát hiện nằm trong nhãn / mọi đợt phát hiện (chỉ trên clip `faultsComplete`); Recall = khoảng lỗi nhãn được phát hiện / mọi khoảng lỗi nhãn. Phát hiện cùng luật cách nhau < 1,5 s gộp thành một đợt; dung sai ±500 ms |
