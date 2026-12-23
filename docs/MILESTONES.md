# MILESTONES & tiêu chí nghiệm thu (AC)

Mỗi milestone gồm một hoặc nhiều round. Một round = một phiên Claude Code, kết thúc bằng round log.
QC chấm từng AC: `PASS` / `FAIL` / `BLOCKED` (có lý do khách quan). Milestone đóng khi mọi AC bắt buộc `PASS`.
AC đánh dấu 📱 cần anh Sơn thử trên điện thoại Android thật và báo lại.

Nguyên tắc chung cho mọi milestone: CI xanh (lint, typecheck, test, build Android, build iOS simulator), round log đầy đủ,
không vi phạm luật vàng trong `CLAUDE.md`.

---

## Cách nghiệm thu (chốt ở QC-R05)

Anh Sơn chỉ cài APK **một lần, ở M6-6**, khi app đã hoàn chỉnh. Mọi tiêu chí trước đó được nghiệm thu bằng máy:

- 🤖 = CI (Node, emulator, phát lại) và máy thật của Firebase Test Lab, QC đọc artifact;
- 🎧 = anh Sơn nghe tệp âm thanh, không cần cài app;
- 📱 = anh Sơn cài APK (chỉ M6-6).

**Dữ liệu dành riêng cho holdout (builder không được tải, xem hay trích):**

- Mendeley Multi-View Fitness: mọi người **ngoài** s001, s002, s003, s004, s007, s010, s013, s016;
- MM-Fit: các buổi w00, w12, w13.
- DVIDS (plank): video 871026, 832907, 773312 (thêm ở QC-R13);
- nhánh `data/holdout-v3` và mọi artifact của workflow "Holdout sheets (PM)".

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
| M0-8 🤖 | (Sửa ở QC-R05) APK arm64 cài và mở được trên **máy thật của Firebase Test Lab** (≥ 2 máy tầm trung–thấp), camera demo chạy 5 phút không crash, không ANR, không khung đứng > 700 ms (MT-5) — **PASS ở QC-R07** (OPPO A79 5G, OPPO A38, Test Lab run 47639604851) |

## M1 — TS core & fixture (branch `m1-core-engine`)

Mục tiêu: logic bài tập chuyển sang TS core có test bằng dữ liệu thật.

| # | Tiêu chí |
|---|---|
| M1-1 | Native (Swift/Kotlin) chỉ còn phát hiện tư thế và trả `PoseFrame` theo hợp đồng trong SPEC §5; map Apple Vision 19 khớp → chỉ số MediaPipe có test |
| M1-2 | TS core: làm mượt, cổng tư thế, máy trạng thái rep/hold, luật form (đủ 6 loại điều kiện SPEC §5), metrics SPEC §6 (trừ năng lượng, DTW) |
| M1-3 | 41 cấu hình upstream được chuyển sang JSON `ExerciseDef`; `yarn validate:content` kiểm tra JSON Schema |
| M1-4 | `tools/fixtures`: script tải video theo manifest, trích landmark bằng MediaPipe Pose Landmarker, xuất JSON đã bỏ điểm mặt chi tiết; manifest có URL, license, sha256 |
| M1-5 | (Sửa ở QC-R03) Fixture thật có nhãn cho **squat, push-up, lunge, sit-up, plank**, mỗi bài ≥ 2 clip từ ≥ 2 người; ≥ 4 clip âm tính thật; có holdout niêm phong khác người với dev. Các bài còn lại của catalog chuyển sang M2-9 |
| M1-6 | (Sửa ở QC-R06) Độ chính xác đếm rep (tổng rep, gồm cả rep thiếu biên độ), đo **trên bộ nhận dạng chạy trong app** (phát lại, trung vị 3 lần; sửa ở QC-R08: chấm thêm ở f_op của ADR-0006 bằng lấy mẫu thưa có seed, và rep ảo, thời gian giữ tính trên **lần xấu nhất**, không phải trung vị), trên **holdout v3 niêm phong** (đo một lần): ≥ 90% clip đếm đúng tuyệt đối; tổng sai số tuyệt đối ≤ 5% tổng rep; 0 rep ảo trên clip âm tính. Hold: sai số thời gian giữ ≤ 1,5 s. Ngưỡng chỉ tính trên clip quay đúng `camera.view`/`altViews` của bài; clip lệch góc báo cáo riêng. **Chấm theo từng bài** (xem "Đóng M1") |
| M1-7 | (Sửa ở QC-R06) Lỗi form: precision ≥ 0,8 và recall ≥ 0,7 trên holdout v3, **chỉ cho lỗi có trong `FAULT_TAXONOMY.md` với mức đo 2D = "đo được" và `speak: true`**, và chỉ nhãn mức **"rõ"** (nhãn mức "nhẹ" báo cáo riêng). Nhãn mức độ gắn bằng mắt theo tiêu chí viết sẵn trong bảng phân loại, trước khi chạy engine. Precision tính mọi lần một luật có giọng phát ra |
| M1-8 | Test coverage `packages/core` ≥ 80%; benchmark xử lý 1 frame < 2 ms trên Node |
| M1-9 🤖 | (Sửa ở QC-R08, bổ sung sau phản biện) Bộ nhận dạng chọn bằng ADR-0006 vòng 3 + ADR-0008: MediaPipe Pose Landmarker full trên cả Android và iOS, mọi mắt xích dự phòng tự đạt G2/G5, điểm cuối là chế độ hẹn giờ; ML Kit ra khỏi chuỗi. Dev đạt cổng G1–G5 của QC-R08 (mục "Bổ sung sau phản biện") và, từ QC-R09, G2 siết (lõi p10 ≥ max(43; G1 − 2)) cùng G6 (phát lại bỏ khung thật qua bộ nhận dạng) trước khi PM giao holdout v3. Chuỗi dự phòng rút gọn: `mp-full` GPU → `mp-full` CPU → chế độ hẹn giờ. Holdout v3 chấm cả ở tốc độ gốc, nhịp f_min và hồ sơ nhiễu G5 |

### Đóng M1 (chốt ở QC-R06, trước khi đo holdout v3)

- M1 đóng khi nhóm lõi **squat + push-up + plank** đạt M1-6 trên holdout v3 (gộp ba bài cho tỉ lệ clip đúng; **từng bài** phải có 0 rep ảo và tổng sai số ≤ 5%), và push-up đạt M1-7.
- Bài khác (lunge, sit-up, lateral raise…) đạt thì gắn "chuẩn". Không đạt thì vào app với nhãn **"Thử nghiệm"** (M2-9), không chặn M1.
- Squat chưa có lỗi form nào "đo được" bằng 2D trên dữ liệu hiện có. Phản hồi form cho squat ở v1 gồm độ sâu (rep thiếu biên độ) và nhịp; lỗi tư thế squat là việc của v1.1 khi có dữ liệu lỗi rõ.
- M1 được đo holdout **tối đa hai lần**, mỗi lần một bộ niêm phong mới (v3, rồi v4). Sau lần thứ hai, bài ngoài nhóm lõi chưa đạt thì vào app với nhãn "Thử nghiệm". Nếu chính nhóm lõi chưa đạt, M1 không đóng và PM phải ra quyết định kỹ thuật mới bằng ADR (đổi model, đổi cách đặt máy…), không đo thêm trên cùng cách làm.

## MT — Phòng thử thiết bị (thêm ở QC-R04, làm trước khi đóng M0/M1; tiếp tục trên `m1-core-engine`)

Bối cảnh: APK R04 khựng rồi đơ ngay khi mở camera trên Oppo A6 Pro (MediaTek, Mali-G57), máy tầm trung–thấp phổ biến ở Việt Nam. PM đã đặt kiểm thử thiết bị quá muộn (M2-8, M6-1). Từ nay **không APK nào tới tay anh Sơn khi `device-smoke` và `device-replay` chưa xanh**.

| AC | Tiêu chí |
|---|---|
| MT-1 | Nguyên nhân gốc của lỗi đơ khi mở camera được chứng minh bằng log/trace (emulator, Test Lab hoặc máy anh Sơn) và đã sửa; ghi trong ADR hoặc round log |
| MT-2 | CI job `device-smoke`: Android emulator x86_64 có KVM trên `ubuntu-latest`, build release x86_64; Maestro mở Home → Thử nghiệm → Camera demo → cấp quyền → chọn squat → Bắt đầu → chạy 5 phút → quay lại. Đạt khi: không crash, không ANR, UI còn phản hồi ở cuối. Artifact: logcat, ảnh chụp mỗi màn chính và mỗi phút, video màn hình, `gfxinfo`, `meminfo` đầu/cuối, `device-report.md` |
| MT-3 | Chế độ **phát lại** (chỉ có trong bản test, người dùng không thấy): nạp MP4 từ bộ nhớ riêng của app → **cùng bộ phát hiện native của app (ML Kit)** → cùng TS core → báo cáo JSON (rep, rep thiếu biên độ, dòng thời gian tư thế, fps phát hiện, thời gian suy luận, độ trễ JS). CI job `device-replay` tải clip CC BY lúc chạy (cache theo sha256, xoá sau job, không commit), chạy phát lại, in bảng rep app đếm so với nhãn và so với bộ đếm trên landmark MediaPipe |
| MT-4 | Ngân sách hiệu năng có số đo ở cả camera và phát lại: fps phát hiện, suy luận p50/p95, độ trễ JS p95, khung hình đứng > 700 ms, tăng bộ nhớ sau 5 phút. Emulator chỉ báo cáo; ngưỡng tuyệt đối áp trên máy thật (MT-5, MT-7) |
| MT-5 | Workflow Firebase Test Lab (chỉ chạy tay; sửa ở QC-R08: không có lịch hằng đêm, chạy máy thật một lần cuối trước M6-6): cùng smoke + phát lại trên ≥ 2 máy thật tầm trung–thấp. Khi chưa có secrets thì `BLOCKED`, kèm hướng dẫn tiếng Việt từng bước cho anh Sơn |
| MT-6 | Nhật ký chẩn đoán trong app: log xoay vòng cục bộ ≤ 1 MB (không ảnh, không frame), gồm model máy, Android, định dạng camera đã chọn, fps, lỗi, các lần JS đứng > 2 s; nút "Chia sẻ nhật ký" qua share sheet do người dùng bấm. Không gửi tự động |
| MT-7 🤖 | (Sửa ở QC-R08) Trên máy thật, **chạy một lần ở bước cuối trước M6-6** (ma trận MT-11): camera 5 phút không đơ + phát lại đếm khớp CI ±1 rep; f_op (khung/s camera đưa vào core) ≥ f_min của ADR-0006 vòng 3 trên mọi máy, hoặc app tự chuyển chế độ hẹn giờ đúng luật; độ trễ timestamp cảm biến → sự kiện p95 ≤ 250 ms; độ trễ JS p95 ≤ 100 ms; 0 khung đứng > 700 ms; bộ nhớ tăng ≤ 30 MB sau 5 phút; lần chạy xấu nhất 0 rep ảo; mọi máy từ tầng A38 trở lên chạy chế độ đếm (không "đạt" nhờ chế độ hẹn giờ). Trước lần chạy cuối: "chờ lần chạy cuối", không tính FAIL |
| MT-8 | `docs/TESTING.md`: tháp kiểm thử (Node → eval fixture → emulator smoke → phát lại → Test Lab → máy anh Sơn), mỗi tầng bắt lỗi gì, QC đọc artifact ở đâu. `CLAUDE.md` thêm luật cổng thiết bị |
| MT-9 | (Thêm ở QC-R08) iOS ngang Android trong phòng thử: phát lại iOS (AVAssetReader → cùng bộ nhận dạng của app → cùng TS core) chạy trong CI trên runner macOS arm64, có bảng đếm so nhãn và số hiệu năng; smoke iOS simulator. Fixture theo nguồn của app iOS được chấm bằng `eval:fixtures` |
| MT-10 | (Thêm ở QC-R08) Vùng hỗ trợ đo được: core biết khớp của từng nguồn và chặn/tắt bài hoặc luật không đo được; app thăm dò máy lần đầu (khởi tạo GPU, kiểm GPU bằng ảnh avatar có sẵn so với CPU, f_op), theo dõi f_op và nhiệt (Android `PowerManager` thermal status, iOS `ProcessInfo.thermalState`), hạ cấu hình giữa hai hiệp, ngoài vùng thì chuyển chế độ hẹn giờ. Mọi đo đạc ở cục bộ, không gửi đi |
| MT-11 | (Thêm ở QC-R08) Ma trận máy thật cho lần chạy cuối: Android mỗi họ GPU ít nhất một máy (Mali, Adreno, PowerVR/IMG, Xclipse), có máy RAM ≤ 3 GB và máy Android 8–10; iOS máy yếu nhất mà mức iOS tối thiểu cho cài (hiện iOS 16, gồm A11), hoặc nâng mức tối thiểu bằng ADR; thêm A13 và một đời mới. Danh sách model id cụ thể kiểm bằng `gcloud firebase test android|ios models list` ngay trước khi chạy; chia nhiều ngày theo hạn mức Spark |

## MS — Bản trưng bày (thêm ở QC-R11, branch `ms-showcase`)

Mục tiêu: người ngoài mở một đường link là thấy và thử được lõi của app, không cần cài gì. Dùng chung TS core với app mobile.
Không thay cho M2–M6 và không thay cho lần cài APK ở M6-6.

| # | Tiêu chí |
|---|---|
| MS-1 | `packages/session` (TS thuần, có test): từ sự kiện của engine ra trạng thái hiển thị của một hiệp: số rep / mục tiêu / còn lại, số tạm, pha, nhịp rep vừa xong, biên độ, điểm từng rep, đường tín hiệu, cảnh báo chậm dần, một lời sửa ưu tiên, tổng kết hiệp, đồng hồ nghỉ. Web dùng ngay; app mobile dùng lại ở M2 |
| MS-2 | Demo web chạy engine thật trong trình duyệt, ba chế độ: xem thử (dữ liệu khớp đã có, không có hình người thật), tập thử bằng camera, chấm video của chính người dùng. Cùng model `pose_landmarker_full` với app |
| MS-3 🤖 | Riêng tư có bằng chứng: sau khi tải trang, không có yêu cầu mạng nào đi ra ngoài; test tự động ghi lại mọi yêu cầu mạng trong cả ba chế độ. Không analytics, không cookie theo dõi |
| MS-4 | Kiểm tra trước khi tập: cả người trong khung, khoảng cách, ánh sáng, tư thế bắt đầu. Ngưỡng ánh sáng rút từ số đo video suy giảm của R11. Chỉ cảnh báo, không chặn |
| MS-5 | Lời HLV tiếng Việt dạng chữ: đếm số kèm một ý theo ngữ cảnh, mỗi rep tối đa một câu, lời an toàn luôn ưu tiên. Chỉ đọc số đã xác nhận |
| MS-6 | Clip trưng bày dọc 9:16, 15–25 giây, quay tự động từ chế độ xem thử (chỉ khung xương và giao diện), kèm ảnh màn hình ở cỡ điện thoại thật; README tiếng Việt và tiếng Anh có phần trưng bày, link demo, tình trạng dự án ghi trung thực |
| MS-7 🤖 | Độ chính xác của bộ nhận dạng trên web được đo: cho bản web chạy nhóm clip lõi trong CI, báo độ lệch landmark so với fixture `mp-full` và bảng G1. Chỉ báo cáo |
| MS-8 | Demo tự báo khi máy ngoài vùng hỗ trợ: hiện khung/s thật; dưới f_min thì chuyển chế độ hẹn giờ và nói rõ |
| MS-9 | Anh Sơn mở link trên điện thoại và máy tính, xem và thử. Đây không phải lần cài APK |
| MS-10 | (Thêm ở QC-R12) Màn tập toàn màn hình: hình camera hoặc avatar chiếm trọn màn, giao diện đè lên trên; avatar thân người tự vẽ (không mặt) thay khung xương mảnh, khớp lỗi đổi màu |
| MS-11 | (Thêm ở QC-R12) Buổi tập thử có hướng dẫn trên web: chọn bài, hướng dẫn đặt máy, kiểm tra trước khi tập, đếm ngược, 2–3 hiệp có nghỉ, tổng kết buổi. Chạy tốt trên trình duyệt điện thoại (camera trước, soi gương, giữ màn hình sáng) |
| MS-12 🎧 | (Thêm ở QC-R12) HLV có tiếng trong demo: gói giọng nhỏ VieNeu cho số đếm và các câu của hiệp, hoặc giọng tạm của trình duyệt nếu chưa tạo được; có trang nghe thử từng câu để anh Sơn duyệt |
| MS-13 | (Thêm ở QC-R12) Cài được lên màn hình chính từ trình duyệt và chạy không cần mạng sau lần tải đầu; test riêng tư MS-3 vẫn xanh |
| MS-14 | (Thêm ở QC-R12) Clip trưng bày bản 2 (dọc 1080×1920, 20–30 giây, có tiếng nếu MS-12 đạt) quay từ màn tập mới; README cập nhật |
| MS-15 | (Thêm ở QC-R13) Sân khấu và tự căn khung: avatar đứng cao 60–75% màn hình, avatar nằm dài ≥ 80% bề ngang; vạch sàn, bóng đổ; hình "Đặt máy" đúng tư thế trên vạch sàn; bộ mẫu chính dùng dữ liệu có nhãn form đã kiểm, quay đúng góc của bài |
| MS-16 | (Thêm ở QC-R13) Khoe kết quả không lộ mặt: thẻ kết quả PNG và clip phát lại bằng avatar, dựng trong máy từ toạ độ khớp, chia sẻ qua Web Share hoặc tải về; không tải lên đâu; test riêng tư phủ cả bước này |
| MS-17 | (Thêm ở QC-R13) Vào tập trong một chạm ("Thử ngay 5 squat") và link thử thách `?c=<bài>-<rep>x<hiệp>` không chứa dữ liệu cá nhân; đo thời gian từ chạm tới rep đầu tiên |
| MS-18 🎧 | (Thêm ở QC-R13) Gói giọng qua cổng nghe máy: mỗi clip có lời chép khớp câu gốc, hoặc nằm trong danh sách "còn nghi" để anh Sơn nghe; góp ý nghe của anh Sơn được sửa |

## MV — Nhìn cơ (thêm ở QC-R20, branch `m4-muscle-view`)

Từ phản hồi người dùng ngày 22/12/2026: lúc tập phải thấy nhóm cơ nào đang làm việc. Kéo phần "tô cơ" (M4-3) và "bản đồ cơ" (M4-4)
lên làm trước cho bản web và các gói dùng chung; phần còn lại của M4 giữ nguyên. Ngưỡng chi tiết: `docs/qc/QC-R20.md` mục 5.
**Trạng thái (QC-R21, 23/12/2026): nhận.** MV-3 nhận ở dạng "ước tính", xem QC-R21 mục 4.

| # | Tiêu chí |
|---|---|
| MV-1 | Bảng bằng chứng cơ trong `content`: mức 1–4 theo %MVIC, hạng bằng chứng A/B/C, nguồn có DOI hoặc PMID; 6 bài lõi (squat, push-up, plank, lunge, sit-up, cầu mông) có số đo cho mọi cơ được tô; `yarn validate:content` kiểm tự động |
| MV-2 | `packages/core`: mức hoạt động 0..1 của từng nhóm cơ theo pha và tiến độ ROM; đạt các ngưỡng về đỉnh, nghỉ, không nhấp nháy, clip âm, bài giữ tư thế trên fixture dev |
| MV-3 | Tải ước tính theo tư thế (tĩnh học, góc quay ngang): chống đẩy ra % trọng lượng dồn lên tay, squat ra cân bằng tải gối ↔ hông; chỉ bật khi khớp với số đo đã công bố |
| MV-4 | Hiển thị: bản đồ cơ trước/sau tự vẽ cho mọi bài; cơ sáng trên avatar lúc tập; màu lỗi form luôn thắng; đạt ngưỡng tương phản, mù màu, giảm chuyển động, hiệu năng; ảnh trưng bày |
| MV-5 | Sau mỗi hiệp: "Cơ đã làm việc" (tỉ lệ theo nhóm cơ, 3 nhóm đứng đầu) |
| MV-6 | Engine đếm rep không đổi: G1–G7, `scan-count-ux`, `device-smoke`, `device-replay` bằng `main` |

## SQ — Bài squat trọn vẹn (builder đề xuất ở R21, PM chốt ở QC-R21, branch `m4-squat-experience`)

Từ yêu cầu của anh Sơn ngày 22/12/2026 (bản hướng dẫn nâng cấp app): làm **một** bài thật tử tế từ lúc học tới buổi sau, rồi mới mở rộng.
PM chốt SQ-1…SQ-8 và thêm SQ-9 ở `docs/qc/QC-R21.md`. Trạng thái: SQ-1, 3, 4, 6, 7, 8 đạt; SQ-2, SQ-5 đạt phần máy kiểm được; SQ-9 chưa có, nên milestone chưa đóng.

| # | Tiêu chí |
|---|---|
| SQ-1 | Avatar: bàn chân luôn nối cổ chân, chân bị che vẽ nhạt thay vì vẽ chắc chắn, không đổi lớp trước/sau liên tục; `yarn workspace @gfe/web-demo avatar-audit` = 0 khung rời chân trên 6 bộ xem thử; không sửa chuyển động của người tập |
| SQ-2 | Bài học squat: mục đích, động tác mẫu xem được từ 4 phía và dừng ở điểm thấp nhất, đặt chân vừa với mình, cơ chính/cơ phụ, camera nhìn được gì, khi nào dừng; mỗi câu dạy có mã trong sổ bằng chứng; ghi rõ "chưa được huấn luyện viên duyệt" |
| SQ-3 | Phân biệt "đếm được" và "quan sát đủ"; không có nhận xét không được nói thành "đúng form"; màn hình nói phần nào chưa thấy rõ |
| SQ-4 | Tạm dừng, nghỉ thêm, "chưa sẵn sàng", dừng sớm, báo đau; không hiệp nào tự chạy khi không có người; tập không cần camera ghi rõ "tự ghi" |
| SQ-5 | Hỏi cảm nhận (có "Không chắc") và gợi ý buổi sau có lý do; không dùng cân nặng, không thử sức tối đa, không đẩy thêm sau khi báo đau |
| SQ-6 | Lịch sử trên máy: chỉ lưu khi chọn, cứu buổi dở, không nhân đôi, báo khi hỏng hoặc đầy, tải về, xoá hết và kiểm lại |
| SQ-7 | Engine đếm rep không đổi: như MV-6 |
| SQ-8 | Cả hành trình chạy bằng test trình duyệt ở Chromium, WebKit, Firefox; test riêng tư xanh; không tràn ngang ở 320 px |
| SQ-9 🎓 | (Thêm ở QC-R21) Một huấn luyện viên có chứng chỉ duyệt động tác mẫu, bài học và luật gợi ý squat; một nhân viên y tế duyệt lời an toàn và màn báo đau. Tên và ngày duyệt ghi vào sổ bằng chứng; dòng "chưa được huấn luyện viên duyệt" chỉ gỡ khi có mục này |

## M2 — Trình tập MVP (branch `m2-workout-player`)

Mục tiêu: dùng được app để tập một buổi thật (chưa có giọng).

| # | Tiêu chí |
|---|---|
| M2-0 | (Thêm ở QC-R05) Trước khi code màn hình: `docs/DESIGN.md`, gồm hệ thiết kế (màu, chữ, khoảng cách, thành phần, chế độ tối), sơ đồ luồng màn và bản vẽ từng màn chính. QC duyệt qua ảnh chụp emulator ở **độ phân giải điện thoại thật** (1080×2400, 420 dpi) và một máy màn nhỏ. Không chữ chồng chữ, không nút đè nút, chữ đọc được từ 2–3 m ở màn tập |
| M2-1 | Đủ 32 bài trong `docs/EXERCISE_CATALOG.md` có `ExerciseDef` đầy đủ (gồm `references`, `avoidIf`, `progressions`), tên và cue tiếng Việt |
| M2-2 | Màn hình tập: hướng dẫn đặt máy theo từng bài (minh hoạ), kiểm tra khung hình, đếm ngược 3-2-1, khung xương + khớp lỗi đổi màu, thanh biên độ, số rep/thời gian lớn dễ nhìn từ 2–3 m |
| M2-3 | Hiệp và nghỉ: mục tiêu rep/giây, đồng hồ nghỉ có nút bỏ qua, rung khác nhau cho rep chuẩn / rep lỗi |
| M2-4 | Tổng kết buổi: rep hợp lệ, điểm form từng rep (biểu đồ), lỗi hay gặp + mẹo sửa, ROM, tempo, TUT, cân đối trái/phải |
| M2-5 | Lưu lịch sử cục bộ; xuất JSON và xoá toàn bộ dữ liệu |
| M2-6 | Hiệu chỉnh tư thế cá nhân (vd. bài kiểm tra tư thế ngồi bàn làm việc so với dáng chuẩn của chính người dùng) |
| M2-7 🤖 | (Sửa ở QC-R05) Maestro chạy trọn một buổi 15 phút (≥ 6 bài, dữ liệu phát lại) trên emulator và Test Lab, không crash, số liệu tổng kết khớp báo cáo phát lại |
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
| M3-8 🎧 | Anh Sơn nghe thử và duyệt giọng qua **trang nghe thử/tệp âm thanh** (không cần cài APK): phát âm, ngắt nghỉ, tính cách 3 persona; danh sách câu cần sửa → round sau xử lý |

## M4 — Virtual body (branch `m4-virtual-body`)

| # | Tiêu chí |
|---|---|
| M4-1 | `tools/motion`: video có license → world landmarks → làm mượt → chuẩn hoá xương → cắt một rep sạch, lặp mượt → motion clip JSON (≤ 40 KB/clip) có kiểm tra chất lượng tự động (độ dài xương, trượt chân, giới hạn góc khớp giải phẫu) |
| M4-2 | Đủ 32 bài có motion clip; nguồn đăng ký trong `docs/ASSET_LICENSES.md` |
| M4-3 | Avatar tự vẽ bằng Skia theo `docs/VIRTUAL_BODY.md`: 2 dáng người, không mặt tả thực, xoay 360°, tô cơ chính/phụ, xem 0,5× và 1×, đếm nhịp khớp với giọng |
| M4-4 | Bản đồ cơ (react-native-body-highlighter hoặc tương đương MIT) cho từng bài và cho tuần |
| M4-5 | Điểm "giống mẫu" bằng DTW; test trên fixture: rep chuẩn > rep lỗi một cách nhất quán |
| M4-6 🤖 | (Sửa ở QC-R05) Avatar ≥ 30 fps, không khung đứng > 100 ms trên máy thật Test Lab; QC duyệt video màn hình |

## M5 — Giáo án & tiến bộ (branch `m5-program`)

| # | Tiêu chí |
|---|---|
| M5-1 | Onboarding + sàng lọc sức khoẻ theo SPEC §11 |
| M5-2 | Bộ sinh giáo án theo luật, test với ≥ 10 hồ sơ người dùng mẫu (đáp ứng WHO, tránh bài theo `avoidIf`, lũy tiến/giảm tải đúng luật) |
| M5-3 | Buổi giải lao văn phòng 3–5 phút + nhắc giờ bằng notification cục bộ |
| M5-4 | Màn hình tiến bộ: lịch sử, kỷ lục, chuỗi ngày, vòng tuần WHO, bản đồ cơ tuần |
| M5-5 | Coach Brain dùng dữ kiện giáo án/tiến bộ (kỷ lục, chuỗi ngày, quay lại sau thời gian nghỉ) |
| M5-6 🤖 | (Sửa ở QC-R05) Mô phỏng 3 ngày dùng liên tiếp (đổi giờ hệ thống trên emulator) theo giáo án được sinh: thông báo, lịch sử, tiến bộ, coach nhắc buổi trước đúng |

## M6 — Hoàn thiện & phát hành v1.0 (branch `m6-release`)

| # | Tiêu chí |
|---|---|
| M6-1 | E2E (Maestro hoặc tương đương) trên Android emulator trong CI cho các luồng chính (camera giả lập) + ảnh chụp màn hình đính kèm artifact |
| M6-2 | Hiệu năng: pipeline pose ≥ 24 fps trên máy tầm trung; không rò rỉ bộ nhớ sau 30 phút |
| M6-3 | Trợ năng: cỡ chữ lớn, tương phản, nhãn cho trình đọc màn hình |
| M6-4 | APK release ký số, đăng GitHub Release kèm voice pack và checksum; iOS simulator build xanh |
| M6-5 | Tài liệu người dùng & người đóng góp (cách thêm bài tập, câu thoại, persona) |
| M6-6 📱 | Anh Sơn nghiệm thu tổng thể: **lần đầu tiên anh cài APK**, chỉ khi M0–M6 đã đạt hết bằng máy (QC-R05) |
