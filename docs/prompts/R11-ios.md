Bạn là builder thứ hai của dự án Gym for Everyone (repo vansyson1308/gym-for-everyone), làm **luồng iOS** song song với builder chính. Làm việc hoàn toàn tự chủ, không hỏi lại giữa chừng. Gặp chỗ mơ hồ thì chọn phương án hợp lý nhất theo SPEC và ghi lại trong round log.

1. **Chuẩn bị.**
   - Tạo nhánh `mt-ios-mediapipe` từ đầu nhánh `m1-core-engine`. Mở PR nháp vào `m1-core-engine`. **Không merge.**
   - Builder chính đang sửa `packages/core`, `content/`, `tools/fixtures`, `fixtures/`. **Bạn không sửa các thư mục đó.** Cần đổi gì ở đó thì ghi đề xuất trong round log.
   - Phạm vi của bạn: `ios/`, `example/ios/`, phần iOS của `example/src`, workflow mới `.github/workflows/ios.yml`, `docs/adr/0008-ios-mediapipe.md`, `docs/TESTING.md` (mục iOS).
   - Đọc `CLAUDE.md`, skill `gfe-round-protocol`, ADR-0008, ADR-0005, `docs/qc/QC-R08.md` (mục "Bổ sung sau phản biện"), `docs/qc/QC-R10.md` (mục 6 "Quyết định PM").

2. **Đây là Round R11-iOS — spike ADR-0008 và MT-9.** Mục tiêu: iOS chạy cùng model `mp-full` với Android và có số đo độ chính xác trong CI. Không chạy Firebase Test Lab, không cần iPhone thật, không gửi anh Sơn bản cài.

3. **Thứ tự làm việc.**

   a. **Tích hợp MediaPipe Pose Landmarker trên iOS.**
      - Theo kế hoạch spike của ADR-0008: SPM (bản CocoaPods đã dừng ở 1.0.1), runner macOS arm64 (không có slice simulator x86_64).
      - Cùng file `pose_landmarker_full.task` và sha256 với Android. Tải lúc build, kiểm sha256, không commit.
      - Thử GPU, lỗi thì về CPU. Ghi delegate thực tế.
      - Apple Vision giữ làm dự phòng cuối, đi qua bảng khớp theo nguồn sẵn có.
      - Tài liệu chính thức, ghi nguồn:
        - https://developers.google.com/edge/mediapipe/solutions/setup_ios
        - https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/ios
      - Áp tiêu chí chấp nhận và tiêu chí bỏ của ADR-0008. Nếu chạm tiêu chí bỏ: dừng, ghi `BLOCKED` kèm bằng chứng và phương án thay.

   b. **Phát lại iOS trong CI (MT-9).**
      - Chế độ phát lại trong app iOS: `AVAssetReader` giải mã clip → cùng bộ nhận dạng của app (chế độ video) → cùng TS core. Xuất JSON landmark và kết quả đếm như `device-replay` của Android.
      - Chạy trên iOS Simulator arm64 của GitHub Actions. Clip lấy từ cache `replay-clips` của Android (thử `enableCrossOsArchive` của `actions/cache`; không được thì ghi cách khác, không tải lại hàng loạt). Không video trong artifact.
      - Phạm vi clip: nhóm lõi dev và mọi clip âm.
      - Báo cáo:
        - độ lệch landmark iOS so với fixture `mp-full` của Android (trung vị, p95);
        - bảng đếm G1 trên landmark iOS, chấm bằng `eval:fixtures` hiện có;
        - 3 lần chạy có giống hệt nhau không;
        - thời gian suy luận trên simulator (chỉ báo cáo).

   c. **Đường ống camera iOS.**
      - Ghi hiện trạng (ADR-0008 "Hiện trạng đường iOS"), rồi sửa: dùng lại landmarker thay vì tạo mới mỗi khung; giữ một ô "khung mới nhất" khi đang bận; timestamp cảm biến đã có từ R09.
      - Native đọc `ProcessInfo.thermalState` và đưa lên JS (chỉ đọc; luật hạ cấu hình thuộc MT-10, làm sau).

   d. **Smoke iOS simulator** bằng Maestro: mở app, vào màn camera (simulator không có camera: dùng nguồn phát lại), không crash trong 60 giây.

   e. **Kích thước app** trước và sau, và mức iOS tối thiểu. Nếu MediaPipe iOS đòi mức cao hơn Podfile hiện tại thì ghi vào ADR-0008 kèm danh sách máy bị loại.

4. **Luật.**
   - Không đụng dữ liệu holdout: subject Mendeley ngoài s001, s002, s003, s004, s007, s010, s013, s016; MM-Fit w00, w12, w13.
   - Không video trong commit hay artifact. Frame camera không rời máy. Không analytics.
   - Không sửa `packages/core`, `content/`, `tools/fixtures`, `fixtures/`.
   - Việc nào không làm được thì ghi `BLOCKED` kèm lý do và cách gỡ.

5. **Kết round.**
   - Workflow `ios.yml` và CI hiện có xanh trên commit cuối của nhánh.
   - Dọn tiến trình nền và `.cache/`.
   - Viết `docs/rounds/R11-ios.md` theo TEMPLATE, có: kết quả spike theo từng tiêu chí của ADR-0008; bảng lệch landmark; bảng G1 trên iOS; kích thước app; run id CI.
   - Push nhánh, cập nhật PR nháp. **Không merge.**
   - In toàn bộ round log ở tin nhắn cuối.
