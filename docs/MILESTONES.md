# MILESTONES & tiêu chí nghiệm thu (AC)

Mỗi milestone gồm một hoặc nhiều round. Một round = một phiên Claude Code, kết thúc bằng round log.
QC chấm từng AC: `PASS` / `FAIL` / `BLOCKED` (có lý do khách quan). Milestone đóng khi mọi AC bắt buộc `PASS`.
AC đánh dấu 📱 cần anh Sơn thử trên điện thoại Android thật và báo lại.

Nguyên tắc chung cho mọi milestone: CI xanh (lint, typecheck, test, build Android, build iOS simulator), round log đầy đủ,
không vi phạm luật vàng trong `CLAUDE.md`.

---

## M0 — Nền móng (branch `m0-foundation`)

Mục tiêu: repo thành dự án của mình, build được, CI đầy đủ, có khung app.

| # | Tiêu chí |
|---|---|
| M0-1 | Workflows `publish.yml`, `release.yml` của upstream bị tắt/xoá; `ci.yml` chạy trên PR vào `main` |
| M0-2 | CI có job: lint, typecheck, unit test, build Android APK (upload artifact), build iOS Simulator `.app` trên `macos-*` runner |
| M0-3 | App mẫu được đổi thành app "Gym for Everyone": app id `com.gymforeveryone.app`, tên hiển thị, icon tạm tự vẽ (vector), màn hình Home placeholder tiếng Việt, vẫn giữ màn hình camera demo của upstream trong mục "Thử nghiệm" |
| M0-4 | Khung workspace: `packages/core`, `packages/coach`, `content/`, `tools/`, `fixtures/` có README ngắn + test mẫu chạy được bằng Jest trên Node |
| M0-5 | i18n sẵn sàng (vi mặc định, en), không còn chuỗi UI hard-code trong màn hình mới |
| M0-6 | `README.md` tiếng Việt (giới thiệu, cách build, đóng góp), `NOTICE` ghi công upstream (MIT), `LICENSE` giữ MIT, `docs/ASSET_LICENSES.md` cập nhật |
| M0-7 | ADR-0002 chốt bố cục repo (đổi tên `example/` hay giữ), chiến lược storage, thư viện audio dự kiến |
| M0-8 📱 | APK từ CI cài và mở được trên điện thoại Android thật, camera demo chạy, không crash 5 phút |

## M1 — TS core & fixture (branch `m1-core-engine`)

Mục tiêu: logic bài tập chuyển sang TS core có test bằng dữ liệu thật.

| # | Tiêu chí |
|---|---|
| M1-1 | Native (Swift/Kotlin) chỉ còn phát hiện tư thế và trả `PoseFrame` theo hợp đồng trong SPEC §5; map Apple Vision 19 khớp → chỉ số MediaPipe có test |
| M1-2 | TS core: làm mượt, cổng tư thế, máy trạng thái rep/hold, luật form (đủ 6 loại điều kiện SPEC §5), metrics SPEC §6 (trừ năng lượng, DTW) |
| M1-3 | 41 cấu hình upstream được chuyển sang JSON `ExerciseDef`; `yarn validate:content` kiểm tra JSON Schema |
| M1-4 | `tools/fixtures`: script tải video theo manifest, trích landmark bằng MediaPipe Pose Landmarker, xuất JSON đã bỏ điểm mặt chi tiết; manifest có URL, license, sha256 |
| M1-5 | (Sửa ở QC-R03) Fixture thật có nhãn cho **squat, push-up, lunge, sit-up, plank**, mỗi bài ≥ 2 clip từ ≥ 2 người; ≥ 4 clip âm tính thật; có holdout niêm phong khác người với dev. Các bài còn lại của catalog chuyển sang M2-9 |
| M1-6 | Độ chính xác đếm rep (tổng rep, gồm cả rep thiếu biên độ) trên **holdout niêm phong** (nhánh `data/holdout-v2`, đo một lần): ≥ 90% clip đếm đúng tuyệt đối; tổng sai số tuyệt đối ≤ 5% tổng rep; 0 rep ảo trên clip âm tính. Hold: sai số thời gian giữ ≤ 1,5 s. Ngưỡng chỉ tính trên clip quay đúng góc `camera.view` của bài, cộng squat chính diện (ADR-0004); clip lệch góc hướng dẫn được báo cáo riêng, không tính vào ngưỡng (PM, chốt trước khi đo) |
| M1-7 | Lỗi form có nhãn trên các bài có nguồn clip lỗi thật (hiện: squat, push-up; plank và lunge chuyển M2-9 khi có dữ liệu): precision ≥ 0,8; recall ≥ 0,7 trên holdout niêm phong |
| M1-8 | Test coverage `packages/core` ≥ 80%; benchmark xử lý 1 frame < 2 ms trên Node |
| M1-9 📱 | Trên máy thật: squat và push-up đếm đúng ≥ 9/10 rep khi đặt máy theo hướng dẫn |

## MT — Phòng thử thiết bị (thêm ở QC-R04, làm trước khi đóng M0/M1; tiếp tục trên `m1-core-engine`)

Bối cảnh: APK R04 khựng rồi đơ ngay khi mở camera trên Oppo A6 Pro (MediaTek, Mali-G57), máy tầm trung–thấp phổ biến ở Việt Nam. PM đã đặt kiểm thử thiết bị quá muộn (M2-8, M6-1). Từ nay **không APK nào tới tay anh Sơn khi `device-smoke` và `device-replay` chưa xanh**.

| AC | Tiêu chí |
|---|---|
| MT-1 | Nguyên nhân gốc của lỗi đơ khi mở camera được chứng minh bằng log/trace (emulator, Test Lab hoặc máy anh Sơn) và đã sửa; ghi trong ADR hoặc round log |
| MT-2 | CI job `device-smoke`: Android emulator x86_64 có KVM trên `ubuntu-latest`, build release x86_64; Maestro mở Home → Thử nghiệm → Camera demo → cấp quyền → chọn squat → Bắt đầu → chạy 5 phút → quay lại. Đạt khi: không crash, không ANR, UI còn phản hồi ở cuối. Artifact: logcat, ảnh chụp mỗi màn chính và mỗi phút, video màn hình, `gfxinfo`, `meminfo` đầu/cuối, `device-report.md` |
| MT-3 | Chế độ **phát lại** (chỉ có trong bản test, người dùng không thấy): nạp MP4 từ bộ nhớ riêng của app → **cùng bộ phát hiện native của app (ML Kit)** → cùng TS core → báo cáo JSON (rep, rep thiếu biên độ, dòng thời gian tư thế, fps phát hiện, thời gian suy luận, độ trễ JS). CI job `device-replay` tải clip CC BY lúc chạy (cache theo sha256, xoá sau job, không commit), chạy phát lại, in bảng rep app đếm so với nhãn và so với bộ đếm trên landmark MediaPipe |
| MT-4 | Ngân sách hiệu năng có số đo ở cả camera và phát lại: fps phát hiện, suy luận p50/p95, độ trễ JS p95, khung hình đứng > 700 ms, tăng bộ nhớ sau 5 phút. Emulator chỉ báo cáo; ngưỡng tuyệt đối áp trên máy thật (MT-5, MT-7) |
| MT-5 | Workflow Firebase Test Lab (chạy tay + hằng đêm, không chạy mỗi PR để giữ hạn mức miễn phí): cùng smoke + phát lại trên ≥ 2 máy thật tầm trung–thấp. Khi chưa có secrets thì `BLOCKED`, kèm hướng dẫn tiếng Việt từng bước cho anh Sơn |
| MT-6 | Nhật ký chẩn đoán trong app: log xoay vòng cục bộ ≤ 1 MB (không ảnh, không frame), gồm model máy, Android, định dạng camera đã chọn, fps, lỗi, các lần JS đứng > 2 s; nút "Chia sẻ nhật ký" qua share sheet do người dùng bấm. Không gửi tự động |
| MT-7 📱 | Trên Oppo A6 Pro của anh Sơn: camera demo chạy 5 phút không khựng/đơ (đóng M0-8), rồi bộ câu hỏi thử của QC-R04 |
| MT-8 | `docs/TESTING.md`: tháp kiểm thử (Node → eval fixture → emulator smoke → phát lại → Test Lab → máy anh Sơn), mỗi tầng bắt lỗi gì, QC đọc artifact ở đâu. `CLAUDE.md` thêm luật cổng thiết bị |

## M2 — Trình tập MVP (branch `m2-workout-player`)

Mục tiêu: dùng được app để tập một buổi thật (chưa có giọng).

| # | Tiêu chí |
|---|---|
| M2-1 | Đủ 32 bài trong `docs/EXERCISE_CATALOG.md` có `ExerciseDef` đầy đủ (gồm `references`, `avoidIf`, `progressions`), tên và cue tiếng Việt |
| M2-2 | Màn hình tập: hướng dẫn đặt máy theo từng bài (minh hoạ), kiểm tra khung hình, đếm ngược 3-2-1, khung xương + khớp lỗi đổi màu, thanh biên độ, số rep/thời gian lớn dễ nhìn từ 2–3 m |
| M2-3 | Hiệp và nghỉ: mục tiêu rep/giây, đồng hồ nghỉ có nút bỏ qua, rung khác nhau cho rep chuẩn / rep lỗi |
| M2-4 | Tổng kết buổi: rep hợp lệ, điểm form từng rep (biểu đồ), lỗi hay gặp + mẹo sửa, ROM, tempo, TUT, cân đối trái/phải |
| M2-5 | Lưu lịch sử cục bộ; xuất JSON và xoá toàn bộ dữ liệu |
| M2-6 | Hiệu chỉnh tư thế cá nhân (vd. bài kiểm tra tư thế ngồi bàn làm việc so với dáng chuẩn của chính người dùng) |
| M2-7 📱 | Anh Sơn tập trọn một buổi 15 phút (≥ 6 bài) không crash, số liệu tổng kết hợp lý |
| M2-8 | CI có job Android emulator chụp ảnh màn hình các màn chính (Home, chọn bài, màn tập với dữ liệu pose giả lập từ fixture, tổng kết, cài đặt) và upload artifact, để QC xem giao diện mỗi round |
| M2-9 | (Thêm ở QC-R03) Mỗi bài trong catalog v1 có ≥ 2 clip thật từ ≥ 2 người, đạt ngưỡng M1-6 (và M1-7 nếu có luật lỗi `warn`/`danger`). Bài chưa đạt phải hiện nhãn **"Thử nghiệm"** trong app kèm lời nhắc số đếm có thể chưa chuẩn |

## M3 — Coach Brain & giọng nói (branch `m3-coach-voice`)

Mục tiêu: HLV ảo sống động, nói tiếng Việt, có tương tác.

| # | Tiêu chí |
|---|---|
| M3-1 | `packages/coach`: kho dữ kiện, khớp luật "cụ thể nhất thắng" + ngẫu nhiên có trọng số, cooldown, ký ức trong buổi và giữa các buổi, đạo diễn nhịp, chuỗi thoại nhiều bước, ngắt lời theo độ ưu tiên — đúng `docs/COACH_BRAIN.md`, có test |
| M3-2 | Nội dung: ≥ 45 concept; persona mặc định ≥ 800 câu, 2 persona còn lại ≥ 400 câu mỗi người; mỗi concept phổ biến ≥ 5 biến thể; mỗi persona ≥ 3 mạch truyện × ≥ 6 chương |
| M3-3 | Mô phỏng headless: chạy 5 buổi liên tiếp trên fixture → transcript. Trong một buổi 20 phút, không câu nào (trừ đếm số và an toàn) lặp lại; buổi sau có ít nhất 2 câu gợi nhắc buổi trước; khoảng lặng hợp lý (không nói đè, không im quá 45 s khi đang nghỉ) |
| M3-4 | Câu an toàn luôn được phát khi có lỗi `danger` hoặc bấm "Tôi thấy đau" — test chứng minh không bị cooldown/random chặn |
| M3-5 | Cử chỉ: giơ tay phải = "có/tiếp", giơ hai tay = "không/nghỉ"; trên fixture cử chỉ: precision ≥ 0,9; recall ≥ 0,85; không kích hoạt nhầm khi đang tập bài có giơ tay (jumping jack, shoulder press) |
| M3-6 | `tools/voice`: pipeline VieNeu theo `docs/VOICE_PIPELINE.md` (chuẩn hoá chữ số tiếng Việt, kiểm tra độ hợp lý, nhiều take, chuẩn hoá âm lượng, manifest sha256, sinh tăng dần theo hash). Pack lõi ≤ 15 MB nằm trong app |
| M3-7 | Audio engine: hàng đợi ưu tiên, ghép slot số liệu, giảm tiếng hiệu ứng khi nói, fallback TTS hệ thống khi thiếu clip |
| M3-8 📱 | Anh Sơn nghe thử và duyệt: phát âm, ngắt nghỉ, tính cách 3 persona; danh sách câu cần sửa → round sau xử lý |

## M4 — Virtual body (branch `m4-virtual-body`)

| # | Tiêu chí |
|---|---|
| M4-1 | `tools/motion`: video có license → world landmarks → làm mượt → chuẩn hoá xương → cắt một rep sạch, lặp mượt → motion clip JSON (≤ 40 KB/clip) có kiểm tra chất lượng tự động (độ dài xương, trượt chân, giới hạn góc khớp giải phẫu) |
| M4-2 | Đủ 32 bài có motion clip; nguồn đăng ký trong `docs/ASSET_LICENSES.md` |
| M4-3 | Avatar tự vẽ bằng Skia theo `docs/VIRTUAL_BODY.md`: 2 dáng người, không mặt tả thực, xoay 360°, tô cơ chính/phụ, xem 0,5× và 1×, đếm nhịp khớp với giọng |
| M4-4 | Bản đồ cơ (react-native-body-highlighter hoặc tương đương MIT) cho từng bài và cho tuần |
| M4-5 | Điểm "giống mẫu" bằng DTW; test trên fixture: rep chuẩn > rep lỗi một cách nhất quán |
| M4-6 📱 | Avatar chạy mượt (không giật thấy được) trên điện thoại anh Sơn |

## M5 — Giáo án & tiến bộ (branch `m5-program`)

| # | Tiêu chí |
|---|---|
| M5-1 | Onboarding + sàng lọc sức khoẻ theo SPEC §11 |
| M5-2 | Bộ sinh giáo án theo luật, test với ≥ 10 hồ sơ người dùng mẫu (đáp ứng WHO, tránh bài theo `avoidIf`, lũy tiến/giảm tải đúng luật) |
| M5-3 | Buổi giải lao văn phòng 3–5 phút + nhắc giờ bằng notification cục bộ |
| M5-4 | Màn hình tiến bộ: lịch sử, kỷ lục, chuỗi ngày, vòng tuần WHO, bản đồ cơ tuần |
| M5-5 | Coach Brain dùng dữ kiện giáo án/tiến bộ (kỷ lục, chuỗi ngày, quay lại sau thời gian nghỉ) |
| M5-6 📱 | Anh Sơn dùng app 3 ngày liền theo giáo án được sinh |

## M6 — Hoàn thiện & phát hành v1.0 (branch `m6-release`)

| # | Tiêu chí |
|---|---|
| M6-1 | E2E (Maestro hoặc tương đương) trên Android emulator trong CI cho các luồng chính (camera giả lập) + ảnh chụp màn hình đính kèm artifact |
| M6-2 | Hiệu năng: pipeline pose ≥ 24 fps trên máy tầm trung; không rò rỉ bộ nhớ sau 30 phút |
| M6-3 | Trợ năng: cỡ chữ lớn, tương phản, nhãn cho trình đọc màn hình |
| M6-4 | APK release ký số, đăng GitHub Release kèm voice pack và checksum; iOS simulator build xanh |
| M6-5 | Tài liệu người dùng & người đóng góp (cách thêm bài tập, câu thoại, persona) |
| M6-6 📱 | Anh Sơn nghiệm thu tổng thể |
