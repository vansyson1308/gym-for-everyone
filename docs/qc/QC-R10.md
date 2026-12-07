# QC-R10 — nguyên nhân gốc của rep ảo push-up đã tìm ra; chốt điểm dừng cho việc chỉnh trên dev

- Người chấm: PM/QC · Ngày: 07/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `857dcf3`, cộng báo cáo giữa round của builder. **R10 chưa đóng**: builder còn 2 commit chưa đẩy và chưa có `docs/rounds/R10.md`. QC này chấm phần đã đẩy; phần còn lại chấm ở QC-R11.
- Cổng thiết bị: Device 47798925368 trên `857dcf3` xanh. CI 47798925675 còn chạy `build-ios` lúc QC viết.

## QC tự kiểm

1. **Chạy lại cổng tại `857dcf3`:** trùng báo cáo của builder. G1 46/48; G2 đạt ở 15, 10 và 7,5 khung/s, trượt ở 5 (f_min = 7,5); G3 100%; G5 đạt mọi ô σ 0,002, trượt mọi ô σ 0,004.
2. **Rep ảo ở σ 0,004 đến từ hai clip âm mới:**
   - `neg-mmfit-w20-down-supine` (push-up): tới 11 rep ảo;
   - `neg-mmfit-w20-chair-bends` (squat): 3 rep ảo, chỉ ở 1/10 seed.
3. **Builder giữ đúng giao thức:** tham số commit trước khi chạy G5, không chỉnh lại sau khi thấy kết quả.
4. **Nhãn `squat-mendeley-s003-bad-side`: QC đếm trên slit-scan** (artifact Label sheets của `857dcf3`, cột điểm ảnh qua hông, không dùng landmark).
   - Đếm được 7 + 7 + 7 = **21 đáy** trong cửa sổ, cách đều khoảng 1,4 s, không có đoạn nào nhanh gấp đôi. Cửa sổ 29,3 s không chứa nổi 22 chu kỳ 1,4 s.
   - **Quyết định: nhãn đúng là 21.** Builder sửa nhãn ở R11 theo quyết định này và cập nhật test phụ thuộc.
5. **Nhãn `pushup-mendeley-s016-good-side` (16): giữ.** Slit-scan cho thấy lần đẩy đầu chỉ lên khoảng nửa tầm. Theo quy tắc gắn nhãn thì đây là ca mơ hồ. QC không lật nhãn mơ hồ theo hướng có lợi cho engine; engine vẫn bị tính sai clip này.

## Phân tích của QC

### 1. Nguyên nhân gốc của rep ảo push-up: thiếu kiểm tra "đang chống tay"

- Cổng tư thế push-up (`horizontalProne`) chỉ hỏi "người có nằm ngang không". Người nằm ngửa hay nằm sấp đều qua.
- Tín hiệu đếm là độ cao vai so với cổ tay, tính **tương đối theo mức nghỉ**. Người nằm có mức nghỉ gần 0, nên ngưỡng tương đối co lại gần 0 và nhiễu nào cũng thành "chu kỳ".
- Số đo của QC trên dev (`mp-full`), độ cao vai trên cổ tay chia cho chiều dài tay của chính người đó:

  | Nhóm | Giá trị ở đỉnh (p90 trong clip) |
  |---|---|
  | 24 hiệp push-up thật | 0,96–1,00 ở **mọi** hiệp |
  | Người nằm ngửa (`w20-down-supine`) | 0,18 |

- **Thử của QC** (không commit): thêm một dòng vào cổng tư thế, đòi vai cao hơn cổ tay ít nhất 0,25 lần chiều dài thân. Kết quả: rep ảo push-up về **0 ở mọi ô, kể cả σ 0,006** (trước là 6–12). G1, G2, G3 không đổi một clip nào.
- Kết luận: không cần thêm trọng số bằng chứng cho ca này. Cần một kiểm tra vật lý: **tư thế bắt đầu phải hợp lý theo kích thước cơ thể của chính người tập.**

### 2. Hướng mà cả Google lẫn nghiên cứu mới đều đi: nhận tư thế toàn thân

- Tài liệu chính thức của Google (ML Kit / MediaPipe) đếm rep bằng cách phân loại **tư thế toàn thân** "lên" và "xuống", chuẩn hoá theo kích thước thân: https://developers.google.com/ml-kit/vision/pose-detection/classifying-poses
- PoseRAC (2023) đại diện mỗi động tác bằng **hai tư thế nổi bật** và đếm khi chúng xuất hiện lần lượt: https://arxiv.org/abs/2303.08450
- Bộ đếm của ta mạnh về thời điểm, ROM và nhịp, nhưng chỉ nhìn **một con số**. Lớp còn thiếu là kiểm tra tư thế toàn thân theo đơn vị cơ thể. Mục 1 là bản tối thiểu của lớp đó.

### 3. Ca squat `chair-bends` là loại khác: chuyển động thật gần giống bài tập

- Người cúi gập hông trên ghế, gối gập tới 112–139°. Bộ đếm tính 3 rep "chưa đủ tầm" ở 1/10 seed.
- QC đo hai ứng viên phân biệt, **chưa cái nào sạch**:
  - Tỉ lệ hông hạ / vai hạ: trung vị từng clip squat quay ngang (Mendeley) 0,55–0,69, cúi ghế 0,13. Phép đo của QC không dùng được cho góc chính diện; cần chuẩn hoá theo chiều dài chân lúc đứng.
  - Độ đồng pha giữa tín hiệu chính và tín hiệu phụ (cửa sổ 3 s, σ 0,004): đa số hiệp thật > 0,9, nhưng có ngoại lệ (push-up s016-bad 0,25; squat MM-Fit w20 0,55). Chỉ dùng được làm bằng chứng mềm.
- Trong app, bộ đếm chỉ chạy sau hiệu lệnh của HLV (ADR-0009), nên ca này hiếm và ít hại. Không được đổi độ chính xác của rep thật lấy ca này.

### 4. Chi phí người dùng: con số đầu tiên hiện ở rep thứ 3

- Builder đo: trung vị 3 rep, xấu nhất 5. Lý do: lúc bắt đầu hiệp chưa đo được nhiễu, mỗi chu kỳ đầu chỉ được 0,8 điểm.
- Không nên hạ ngưỡng để hiện sớm hơn. Có hai cách không tốn độ chắc:
  - trong app, người tập giữ tư thế bắt đầu 1 giây trước hiệu lệnh, nên nhiễu đã đo xong khi hiệp bắt đầu;
  - engine phát sự kiện "rep đang chờ xác nhận" để màn hình hiện số tạm ngay từ rep 1.

### 5. Mức nhiễu σ 0,004 là số đặt tay

- Mức này do vòng phản biện R08 chọn, ngang nhiễu ML Kit. Chưa ai đo nhiễu thật của `mp-full` khi phòng tối hay hình mờ.
- Cùng lỗi với ngưỡng C3 cũ: ngưỡng phải rút từ số đo.

### 6. Rủi ro lớn nhất hiện nay là chỉnh mãi trên dev

- Dev đã bị nhìn qua 4 round. Mỗi luật thêm vào để diệt một clip âm làm chậm con số đầu tiên và tăng nguy cơ khớp quá mức.
- Chỉ holdout v3 mới cho biết bộ đếm tốt thật hay không.

## Quyết định PM

1. **Thêm lớp "tư thế bắt đầu hợp lý theo đơn vị cơ thể"** (R11, ADR-0011).
   - Chiều dài xương của người tập được ước lượng ngay trong phiên.
   - Mỗi bài khai tư thế bắt đầu theo đơn vị cơ thể. Push-up: vai cao hơn cổ tay gần bằng chiều dài tay.
   - Mức nghỉ của tín hiệu phải nằm trong khoảng đó thì chu kỳ mới được giữ.
   - Rà mọi tín hiệu đang tính tương đối theo mức nghỉ.
2. **Ca `chair-bends`:** thử hai ứng viên ở mục 3 theo đúng giao thức R10. Có **luật dừng**: không ứng viên nào bỏ được rep ảo mà không mất clip dương trong LOSO thì báo cáo và dừng, không chồng thêm luật.
3. **Số tạm và đo nhiễu sớm** (mục 4): engine phát sự kiện rep chờ xác nhận và sự kiện huỷ; báo lại độ trễ con số đầu khi có 1 giây giữ tư thế.
4. **Hiệu chuẩn nhiễu bằng video suy giảm thật** (chỉ báo cáo ở R11): làm tối, thêm nhiễu cảm biến, làm mờ chuyển động các clip dev rồi cho bộ nhận dạng thật chạy. Đo nhiễu landmark thật và số rep. Từ R12, mức σ của G5 lấy từ số đo này.
5. **R11 là round chỉnh dev cuối cùng cho bộ đếm.** Sau R11, PM giao holdout v3 nếu đạt đủ:
   - G1, G2, G3, G4, G6;
   - G5 ở σ 0,002: 0 rep ảo;
   - G5 ở σ 0,004: 0 rep ảo push-up (lớp tư thế bắt đầu phải làm được). Rep ảo squat ở `chair-bends` được phép còn, có ghi rõ.

   Holdout v3 có clip âm khó và nhiễu riêng; nó quyết định M1.
6. **Mở luồng iOS song song** (không bắt buộc): một phiên builder thứ hai làm ADR-0008 và MT-9 trên nhánh riêng `mt-ios-mediapipe`, theo `docs/prompts/R11-ios.md`. Hai luồng đụng các thư mục khác nhau.

## Trạng thái AC

| AC | Kết quả QC |
|---|---|
| M0-1 … M0-8, M1-1 … M1-5, M1-8 | PASS (giữ) |
| M1-6 (dev) | G1, G2 đạt; G5 σ 0,004 trượt. Holdout chưa đo |
| M1-7 (dev) | Đạt trên `mp-full` |
| M1-9 🤖 | Chưa đạt: G5 ✗; G6 chờ `R10.md` |
| MT-1 … MT-6, MT-8 | PASS (giữ) |
| MT-7 🤖, MT-11 | Chờ lần chạy cuối |
| MT-9 | Chưa làm (luồng iOS) |
| MT-10 | Một phần |
