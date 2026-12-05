# QC-R02 — Milestone M1 phần 1 (TS core)

- Người chấm: PM/QC · Ngày: 05/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `392e54c`, CI run 47470210230 (build thật) và 47472790689.

## Cách kiểm tra

- Kéo nhánh về, chạy lại `yarn install --immutable`, `lint`, `typecheck`, `test`, `validate:content`, `eval:fixtures`.
- Đọc ADR-0003, cấu trúc fixture, manifest và sổ license.
- Kiểm ngẫu nhiên nhãn fixture: so thời điểm kết thúc rep trong nhãn với đường cong góc gối tính từ landmark.
- Tra cứu điều khoản của các nguồn video.

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M1-1 | PASS | Native chỉ trả landmark. Có test đọc thẳng bảng map trong Swift/Kotlin. Phát hiện và sửa đúng lỗi map `neck`/`root` của upstream |
| M1-2 | PASS | Engine đủ 6 loại luật form, cổng tư thế, rep/hold, metrics |
| M1-3 | PASS | `validate:content`: 41 bài (22 v1), 70 luật — QC chạy lại khớp |
| M1-4 | PASS có điều kiện | Pipeline tốt. Phải gỡ toàn bộ dữ liệu Mixkit (xem R02-1) |
| M1-5 → M1-8 | Chuyển R03 | Đúng kế hoạch |
| M1-9 📱 | Chờ anh Sơn | Gộp chung với M0-8 |

**Số liệu round log lần này khớp 100% với kết quả QC chạy lại:**

- test: 23 suite / 199 test;
- `validate:content`: 41 bài / 70 luật;
- `eval:fixtures`: bảng ra giống hệt round log.

Lỗi R01-1 đã được sửa đúng, giải thích nguyên nhân rõ ràng (`.gitignore`).

**Kiểm ngẫu nhiên nhãn:** với `squat-mixkit-52106`, thời điểm kết thúc rep trong nhãn (2,9 / 5,9 / 9,2 s) đều nằm khoảng
1 s sau đáy góc gối (1,8 / 4,9 / 8,1 s). Nhãn hợp lý.

**ADR-0003: duyệt**, trạng thái chuyển thành "Chấp nhận". Lập luận chọn JS thread để giữ core là TS thuần là đúng
tinh thần luật 7. Cơ chế giới hạn luồng gửi (backpressure) và watchdog thiết kế cẩn thận.

## Lỗi phải sửa

**R02-1 (license, mức cao — lỗi gốc nằm ở harness do PM soạn, không phải lỗi của builder).**
`CLAUDE.md` bản cũ cho phép Mixkit. Khi QC tra điều khoản thì thấy:

- Mixkit buộc người dùng tuân theo Acceptable Use Policy của Envato.
- Chính sách đó cấm dùng tài sản của Envato để huấn luyện, phát triển hoặc cải thiện mô hình AI hay thuật toán
  machine learning, kể cả gián tiếp.

Dùng clip để trích landmark rồi tinh chỉnh bộ đếm rep có rủi ro rơi vào điều cấm này. Repo lại là public. Yêu cầu:

- Xoá toàn bộ 10 fixture gốc Mixkit (`*-mixkit-*`) và mục tương ứng trong `manifest.yaml`.
- Trong `docs/ASSET_LICENSES.md`: chuyển các dòng Mixkit sang mục "Đã gỡ (QC-R02)" kèm lý do. Không giữ dữ liệu.
- PR #3 sẽ được merge kiểu **Squash and merge** ở cuối M1, rồi xoá nhánh, để lịch sử `main` không chứa dữ liệu Mixkit.
- `CLAUDE.md` luật 3 và skill `gfe-fixture-pipeline` đã được PM sửa:
  - nguồn hợp lệ: tự quay có đồng ý, CC0, CC BY, Public domain đã xác minh;
  - cấm mọi kho video stock.

## Trả lời câu hỏi PM

1. **Public domain:** cho phép, với điều kiện trang Commons có thẻ PD rõ ràng (vd. PD-USGov). Ghi thẻ đó vào manifest.
   **Vẫn cấm CC BY-SA**: dữ liệu trích ra có thể bị coi là tác phẩm phái sinh, buộc phải cùng license, xung đột với MIT.
2. **Lunge:**
   - Clip lunge lùi hoặc tại chỗ: tính vào M1-5/M1-6.
   - Lunge đi bộ: chỉ là "ca khó", báo riêng, không tính vào ngưỡng.
3. **Điểm đếm rep:** đồng ý. Thêm trường `countAt` vào `ExerciseDef`.
   - Mặc định `cycleEnd`.
   - Bài mà người ta quen đếm lúc chạm đỉnh (shoulder press, sit-up, calf raise, lateral raise, knee raise…): đếm khi
     vào pha đỉnh. Rep kế tiếp vẫn phải có chu kỳ quay về.
   - Lý do: HLV ảo đếm đúng nhịp người tập cảm nhận, và rep cuối không bị mất khi người tập dừng ở đỉnh.
   - Builder chọn `countAt` cho từng bài, liệt kê trong round log.

## Quyết định PM khác cho R03

- **Nguồn fixture chính chuyển sang video tự quay** theo `docs/fixtures/RECORDING_SCRIPT.md`: 32 clip đúng tình huống
  dùng thật (máy đặt cố định ở nhà), gồm cả clip âm tính và clip lỗi form có chủ đích.
  - Anh Sơn quay. PM trích landmark ngay trên máy anh Sơn rồi commit vào nhánh `m1-core-engine` (thư mục
    `fixtures/<bài>/self-*`).
  - Builder không cần tự xử lý video tự quay. Nếu chưa có các fixture này khi bắt đầu R03 thì làm các phần không phụ
    thuộc trước.
- **Commons** (CC0 / CC BY / PD) vẫn là nguồn phụ. Tải từng file, giãn cách ≥ 30 s, dừng ngay khi gặp HTTP 429.
- **Chống khớp quá mức:**
  - chia fixture thành tập `dev` (dùng để tinh chỉnh) và tập `holdout` (không nhìn khi tinh chỉnh), theo nguồn/clip, ghi
    trong manifest;
  - M1-6/M1-7 báo trên **cả hai** tập; ngưỡng nghiệm thu tính trên **holdout**.
- **Phát hiện sai góc máy:** khi người tập đặt máy chính diện cho bài cần góc nghiêng (như các clip push-up chính diện
  ở R02), app không được im lặng mà không đếm. Phải phát hiện góc nhìn (vd. từ tỉ lệ độ rộng vai so với chiều cao thân)
  và nhắc "Hãy đặt máy nhìn nghiêng". Có test.
- **`yarn bench:core`** thành script chính thức, chạy trong CI (chỉ in số, không làm job fail).
- Kích thước fixture: được làm tròn toạ độ còn 4 chữ số thập phân. Giữ `z` vì M4 cần.

## Cập nhật sau QC (05/12/2026)

Anh Sơn quyết định không tự quay mà dùng dataset công khai có license hợp lệ, để động tác chuẩn hơn. PM đã làm:

- Nhập **34 clip MM-Fit** (CC BY 4.0, Zenodo doi:10.5281/zenodo.7672767), tất cả quay trong phòng, máy đặt cố định, góc nghiêng cho push-up/lunge/sit-up:
  - buổi w16 là tập **dev** (19 clip), buổi w19 là tập **holdout** (15 clip);
  - gồm squat, push-up, lunge, sit-up, lateral raise và 4 đoạn nghỉ làm clip âm;
  - số rep lấy từ nhãn của chính dataset. PM đếm bằng mắt kiểm tra một hiệp squat: 10/10 khớp.
- Sửa `tools/fixtures/extract.py`: tua thẳng tới khung bắt đầu của trim thay vì giải mã từ đầu video (video MM-Fit dài 29 phút). Kết quả trích không đổi.
- Đăng ký nguồn Mendeley (lỗi form) và jumping jack MM-Fit; ghi công trong `docs/ASSET_LICENSES.md` và `NOTICE`.

`eval:fixtures` lần đầu trên dữ liệu MM-Fit (chưa tinh chỉnh), điểm chính cho builder:

- Lunge, push-up, sit-up, lateral raise: nhiều hiệp đếm 9/10. Có vẻ hệ thống sót đúng một rep (rep đầu hoặc rep cuối của hiệp), cần xem quy tắc bắt đầu chu kỳ và `countAt`.
- Squat quay gần chính diện, tay đưa ra trước: đếm 0–5/10. Đây là lỗi lớn nhất.
- `pushup-mmfit-w16-s1`, `situp-mmfit-w16-s1/s2`, `lateral-raise-mmfit-w19-s1`: đếm 0. Cần xem cổng tư thế.
- 1 rep ảo (đánh giá như push-up) trên đoạn nghỉ `neg-mmfit-w19-rest1`.
