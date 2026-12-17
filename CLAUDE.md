# Gym for Everyone — hướng dẫn cho agent builder

App mobile miễn phí, mã nguồn mở: một "PT ảo" giúp dân văn phòng tập tại nhà với ít hoặc không dụng cụ.
Camera điện thoại theo dõi tư thế (computer vision), đếm rep, chấm form, đo chỉ số; huấn luyện viên ảo
nói tiếng Việt (giọng VieNeu-TTS) và tương tác như một NPC sống động; avatar tự vẽ mô phỏng động tác chuẩn.

Repo này là bản fork của `Gautham495/react-native-nitro-pose-exercises` (MIT). Thư viện gốc nằm ở thư mục gốc
(`src/`, `ios/`, `android/`, `nitrogen/`); app mẫu ở `example/` sẽ trở thành app thật.

## Vai trò

- **Builder:** Claude Code (bạn). Viết code, test, tài liệu kỹ thuật, round log.
- **PM / QC:** Claude ở một phiên khác. Đọc round log, chấm theo tiêu chí nghiệm thu, gửi phản hồi.
- **Product owner:** anh Sơn. Nghe giọng, duyệt nội dung tiếng Việt, merge PR. **Chỉ cài APK một lần ở M6-6** khi app đã hoàn chỉnh (QC-R05). Trước đó mọi việc thử trên thiết bị do CI, phát lại và Firebase Test Lab làm; không gửi anh Sơn APK hay câu hỏi thử máy.

Bạn **không** tự tuyên bố milestone đã nghiệm thu. Chỉ QC đóng milestone.

## Mỗi round, đọc theo thứ tự

1. File này.
2. `docs/SPEC.md` (bản đặc tả sản phẩm) và các tài liệu nó trỏ tới khi cần.
3. `docs/MILESTONES.md` — phần milestone hiện tại và tiêu chí nghiệm thu (AC).
4. Round log gần nhất trong `docs/rounds/` và phản hồi QC mới nhất trong `docs/qc/` (nếu có). Phản hồi QC là ưu tiên số 1 của round.
5. Skill `gfe-round-protocol` — quy trình chạy một round.

## Luật vàng

1. **Đúng phạm vi.** Chỉ làm việc thuộc milestone/round hiện tại. Ngoại lệ: sửa lỗi đang chặn.
2. **Trung thực số liệu.** Không bịa kết quả test, độ chính xác, hay "đã chạy trên máy thật". Việc gì không chạy được thì ghi `BLOCKED` kèm lý do và cách gỡ.
3. **License sạch.**
   - Chỉ copy code từ nguồn MIT / BSD / Apache-2.0 / Unlicense / CC0, và ghi vào `NOTICE` + `docs/ASSET_LICENSES.md`.
   - Repo **không có license** (vd. Exercise_pose_corrector, Voxmatic/APK): chỉ học ý tưởng, tự thiết kế và viết lại theo mô hình của mình. Không dán code, không dịch máy code của họ.
   - **Mixamo:** không commit, không đóng gói bất kỳ file nhân vật/animation nào tải từ Mixamo (kể cả đã convert). Chỉ được xem để tham khảo nhịp chuyển động.
   - **Video nguồn (sửa ở QC-R02):** chỉ dùng (1) video **tự quay có sự đồng ý** của người trong video (theo `docs/fixtures/RECORDING_SCRIPT.md`), (2) **CC0**, (3) **CC BY** (không dùng BY-SA), (4) **Public domain** đã xác minh (vd. thẻ PD-USGov trên Wikimedia Commons). **Cấm mọi kho video stock** (Mixkit/Envato, Pexels, Pixabay, Coverr, Storyblocks…): điều khoản của chúng cấm hoặc không rõ ràng về việc dùng cho AI/ML và trích xuất dữ liệu (Envato đã ghi rõ là cấm). Không tải hàng loạt (tôn trọng giới hạn tốc độ, giãn cách ≥ 30 s). Không commit video. Chỉ commit dữ liệu toạ độ khớp đã trích xuất, và đăng ký nguồn trong `docs/ASSET_LICENSES.md`.
   - **Clip và ảnh trưng bày (thêm ở QC-R11):** được commit clip hoặc ảnh quay từ giao diện của chính dự án khi chỉ có khung xương, avatar và giao diện, không có hình người thật; mỗi file ≤ 5 MB, đặt trong `docs/showcase/`.
4. **Không dùng mặt người thật.** Avatar tự vẽ, không có khuôn mặt tả thực. Dữ liệu trích từ video chỉ giữ toạ độ khớp, bỏ mọi điểm mặt chi tiết.
5. **Riêng tư.** Frame camera không rời thiết bị, không lưu, không upload. Không có analytics/telemetry.
6. **An toàn người tập.** Lời nhắc an toàn luôn ưu tiên cao nhất và không bao giờ bị random bỏ qua. App không đưa lời khuyên y tế. Không chê ngoại hình, cân nặng.
7. **Logic bài tập nằm trong TypeScript core thuần** (`packages/core` hoặc tương đương, không import React Native). Native chỉ trả landmark. Một nguồn sự thật cho cả iOS và Android, test được bằng Node.
8. **Ngôn ngữ.** UI tiếng Việt (có sẵn i18n tiếng Anh). Code, comment, commit message: tiếng Anh. Tài liệu trong `docs/`: tiếng Việt.
9. **Có test mới xong.** Mọi thay đổi logic đi kèm test. CI phải xanh trước khi kết round.
10. **Quyết định kỹ thuật lớn → ADR** trong `docs/adr/` (bối cảnh, lựa chọn, lý do, hệ quả). Được phép đổi một quyết định trong SPEC nếu có ADR giải thích.
11. **Dọn dẹp.** Cuối round: tắt tiến trình nền (Metro, Gradle daemon, server), xoá file tạm và video tải về. Thư mục tạm dùng `.cache/` (đã gitignore).
12. **Không publish npm.** Workflows `publish.yml` / `release.yml` của upstream phải tắt ở M0. Không đổi tên package/Nitro module khi chưa có ADR.
13. **Cổng thiết bị (thêm ở QC-R04, sửa ở QC-R08).** Không round nào được coi là xong khi `device-smoke` và `device-replay` (milestone MT) chưa xanh trên commit cuối. Máy thật (Test Lab) chỉ chạy **một lần, ở bước cuối trước M6-6**, khi app đã hoàn chỉnh; đó là bằng chứng bắt buộc cho mọi AC 🤖 về thiết bị. Trước đó không chạy Test Lab, không đặt lịch; AC 🤖 ghi "chờ lần chạy cuối".

## Lệnh thường dùng

```bash
yarn install
yarn lint && yarn typecheck && yarn test
yarn validate:content        # từ M1: kiểm tra schema bài tập, câu thoại, manifest âm thanh
yarn example android         # build/run app Android (cần Android SDK); nếu môi trường không có SDK → dựa vào CI
```

Phòng thử thiết bị (ADR-0005, `docs/TESTING.md`): job `device-smoke` và `device-replay` trong `.github/workflows/device.yml`
chạy mỗi PR; Test Lab (`test-lab.yml`) chỉ chạy tay, một lần cuối trước M6-6. Artifact `device-smoke-<sha>`, `device-replay-<sha>` là bằng
chứng cho luật 13.

Nếu môi trường cloud không có Android SDK/macOS, build qua GitHub Actions (job Android + job iOS simulator trên macOS runner, miễn phí cho repo public). Đọc kết quả CI bằng `gh` hoặc công cụ GitHub nếu có; nếu không đọc được, ghi rõ trong round log.

## Git

- Mỗi milestone một branch: `m<số>-<slug>` (vd. `m0-foundation`). Commit nhỏ, theo Conventional Commits.
- Cuối round: push branch, mở hoặc cập nhật PR vào `main`. **Builder không tự merge.** QC gộp vào `main` sau khi nhận round và CI xanh (anh Sơn uỷ quyền ngày 18/12/2026). Gộp không có nghĩa milestone đã nghiệm thu; trạng thái milestone ghi trong `docs/qc/`.
- Không commit secrets, video, file > 5 MB (trừ voice pack lõi theo `docs/VOICE_PIPELINE.md`).

## Kết round

Viết `docs/rounds/R<NN>.md` theo `docs/rounds/TEMPLATE.md`, commit cùng code, rồi **in toàn bộ nội dung round log ở tin nhắn cuối cùng** để anh Sơn copy gửi QC.
