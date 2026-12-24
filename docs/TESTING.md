# Kiểm thử — tháp kiểm thử và phòng thử thiết bị

Quyết định và lý do: `docs/adr/0005-device-lab.md`. Luật cổng (CLAUDE.md luật 13): **không giao APK cho anh Sơn khi
`device-smoke` và `device-replay` chưa xanh trên đúng commit đó.**

## Tháp kiểm thử

| Tầng | Ở đâu | Khi nào | Bắt lỗi gì | QC đọc ở đâu |
|---|---|---|---|---|
| 1. Node | `ci.yml` → `test` | mỗi PR | logic TS core, luật form, nội dung, i18n, công cụ CI | log job `test` |
| 2. Eval fixture | `ci.yml` → `yarn eval:fixtures` | mỗi PR | độ chính xác đếm/chấm trên **landmark MediaPipe** của clip có nhãn | Summary của job `test` |
| 3. `device-smoke` | `device.yml`, emulator API 34 x86_64 | mỗi PR | crash, ANR, đơ UI, luồng màn hình, quyền camera, bộ nhớ tăng bất thường | artifact `device-smoke-<sha>` (phần đo: `device-report.md`, `logcat.txt`, gfxinfo, meminfo), `device-smoke-screens-<sha>` (phần ảnh chụp 1080×2400: `screens/`, `video/`) và Summary |
| 4. `device-replay` | `device.yml`, cùng emulator | mỗi PR | độ chính xác của **app thật** (ML Kit trên máy) so với nhãn và so với MediaPipe | artifact `device-replay-<sha>` (`device-report.md`, `replay-rows.json`, `run-<n>/replay-*.json`) và Summary |
| 5. Test Lab | `test-lab.yml`, máy thật | chạy tay, **một lần cuối** trước M6-6 (ma trận MT-11) | lỗi riêng hãng/chip (MediaTek, Mali), hiệu năng thật | artifact `test-lab-<sha>` |
| 6. Máy anh Sơn | APK arm64 `gym-for-everyone-android-apk` từ `ci.yml` | sau khi tầng 3–4 xanh | trải nghiệm thật, người tập thật | phản hồi của anh Sơn, "Chia sẻ nhật ký" |

Giới hạn cần nhớ:

- Emulator chạy trên CPU của runner, GPU giả lập: **số hiệu năng chỉ để so giữa các commit**, không phải số máy thật.
- Camera emulator là cảnh ảo không có người: smoke kiểm tra độ ổn định, không kiểm tra đếm rep.
- Phát lại giải mã video rồi đưa vào ML Kit: **không** đi qua camera HAL/ISP của hãng. Lỗi đơ do camera của một hãng
  chỉ lộ ở tầng 5–6.

## Chạy ở máy dev

```bash
yarn lint && yarn typecheck && yarn test && yarn validate:content
yarn eval:fixtures
```

Tư thế bắt đầu của hiệp (ADR-0021): `yarn tsx tools/fixtures/startStudy.ts <replay-fixtures> [--web <web-detector>]` in
phân bố của đại lượng trên dev, ngưỡng theo luật, kết quả bỏ-một-người và rep ảo khi tắt/bật. `<replay-fixtures>` và
`<web-detector>` là hai artifact cùng tên của một lần chạy Device (tải bằng `gh run download`, để trong `.cache/`).

Khái quát hoá qua người (ADR-0024, R16): `yarn tsx tools/fixtures/r16Study.ts faults|phantom|counting` (chẩn đoán: LOSO lỗi
push-up, rep ảo trên clip âm × 4 bài dưới nhiễu và bỏ khung, nhóm lõi dưới nhiễu loạn hình học và nhịp) và `phantom-check`
(rep ảo của engine hiện tại trên mọi điều kiện đó). Chỉ dùng fixture dev. Hai lưới chọn của ADR-0024 chạy ở commit `2b68665`.

Mất hiệp và mất rep đầu (ADR-0026, R17): `yarn tsx tools/fixtures/r17Study.ts f2-floor|f2-windows|f4-pause|f4-slow|f4-demo|positives|phantom`
(bộ P của ADR-0024, cửa sổ của mức nhiễu, khoảng nghỉ 2–5 s chèn trước rep 2, nhịp chậm, hai demo gối, mọi lượt dương dev dưới
các điều kiện cổng, rep ảo). `--shard i/n` chia việc cho nhiều tiến trình. Hai lưới chọn chạy ở commit `638155a`.

Rep ảo khi chấm squat (ADR-0027, R18): `yarn tsx tools/fixtures/r18Study.ts parts|hard|sum|a8`. `hard` chấm bài squat trên bộ clip âm khó
(`hardNegatives.ts`: đổi nhịp, cỡ, khung, soi gương, ghép đoạn cúi/ngồi) sạch và có nhiễu; `sum` cộng các mảnh `--shard`. Job
`hard-negatives` của `device.yml` chạy cùng bộ trên `dark` / `blur` / `lowres`, chỉ báo cáo. Ứng viên đã loại ở commit `f9c2e59` (F3) và
`301665d` (A8, ADR-0029).

Squat phải có hông hạ (ADR-0030, R19): `yarn tsx tools/fixtures/r19Study.ts dist|loso|loso-sum|lifts|march`. `dist` đo tỉ lệ hông hạ ÷
chân của mọi rep đã đếm trên các lượt squat dev (sạch và nhiễu σ 0,002 / 0,004 / 0,006 × 30 seed) và in ngưỡng theo luật của ADR;
`loso` chạy từng lượt khi tắt cơ chế, với ngưỡng của lần bỏ người đó ra và với ngưỡng trên mọi người (`loso-sum` cộng các mảnh);
`lifts` là người mô phỏng đứng nhấc chân ở góc chính diện; `march` là dậm chân ở góc ngang (chỉ báo cáo).

Nhìn cơ (ADR-0031, R20): `yarn muscles:fixtures [--deg <web-detector>] [--check] [--reps]` đo MV-2 trên mọi clip dev; `yarn loads:fixtures [--check]
[--reps]` đo MV-3 trên tư thế dựng bằng số và clip dev; cả hai chạy với `--check` trong job `dev-gates (mp-full)`. `yarn tsx
tools/design/muscleColors.ts` in độ sáng, tương phản và sắc độ của màu cơ. `yarn workspace @gfe/web-demo muscle-showcase` vẽ lại ảnh trưng bày.

Emulator cần Android SDK và KVM. Có máy Linux có KVM:

```bash
cd example/android && ./gradlew assembleRelease -PreactNativeArchitectures=x86_64 -PgfeTestBuild=true
bash tools/device/smoke.sh example/android/app/build/outputs/apk/release/app-release.apk .cache/device-smoke 300 measure
yarn tsx tools/device/report.ts smoke .cache/device-smoke
```

## device-smoke

Maestro (`tools/device/maestro/`): Home → Thử nghiệm → Camera nhận diện tư thế → hộp thoại quyền camera (quyền bị thu
hồi trước khi chạy để thấy hộp thoại thật) → Squat → Bắt đầu → 5 phút → Dừng → Tổng kết → Quay lại.

Từ R07 (QC-R06 mục 6, ADR-0005 "Smoke tách hai phần") job chạy hai phần trên hai emulator:
`screens` (1080×2400, có quay màn hình, 2 phút, số hiệu năng không dùng) và `measure` (AVD mặc định, camera giả lập
đơn giản `emulated`, không cảnh 3D, không quay màn hình, 5 phút; số hiệu năng báo cáo lấy từ phần này). Tham số thứ
tư của `smoke.sh` chọn phần.

Đạt khi (cả hai phần): không có `FATAL EXCEPTION` của app, không `ANR in com.gymforeveryone.app`, tiến trình còn sống mỗi phút và
không bị khởi động lại, bước Maestro cuối chạy được (UI còn phản hồi).

Khi có ANR (của app hay của tiến trình khác), tệp trace của hệ thống trong `/data/anr` nằm ở thư mục `anr/` của artifact; mở tệp, tìm
`com.gymforeveryone.app`, rồi đọc luồng `main` để biết nó đang đứng ở đâu. Shell thường không đọc được các tệp này nên `tools/device/anr-traces.sh`
chuyển adb sang root ở cuối lượt chạy. Log của job luôn có một dòng `ANR traces: …`: mấy tệp sinh ra trong lượt chạy, mấy tệp có từ trước (lúc máy ảo khởi động, không phải của app), và đã lưu mấy tệp.

Ảnh chụp tên ổn định để so giữa các round: `01-home`, `02-experiments`, `03-permission`, `04-camera-setup`,
`05-camera-active`, `minute-01` … `minute-05`, `10-camera-after-run`, `11-results`, `12-back-to-experiments`.

## device-replay

- Từ R06: **mọi clip dev có video tải được** (`tools/device/replay-clips.json`: tập, số shard, số lần chạy). URL,
  sha256, `trim` lấy từ `tools/fixtures/manifest.yaml`, đoạn chấm `window` từ nhãn; chỉ chấp nhận CC0, CC BY,
  public domain.
- Job `replay-clips`: tải mỗi nguồn một lần (cách nhau ≥ 30 s), kiểm tra sha256, cắt bằng ffmpeg (vừa 640×640),
  cache clip đã cắt theo khoá băm, xoá nguồn. Video không bao giờ thành artifact.
- Job `device-replay-shard` (16 shard): đẩy clip của shard vào bộ nhớ riêng của app
  (`/sdcard/Android/data/com.gymforeveryone.app/files/device-lab/`), mở app với extra `gfeReplay=manifest.json`
  (chỉ bản test đọc extra này), chờ `replay-done.json`, kéo `replay-<id>.json` về `run-<n>/`; lặp 3 lần; xoá clip.
- Job `device-replay`: gom báo cáo, chấm bằng cùng `scoreClip` với eval, in bảng M1-6/M1-7 của MediaPipe và ML Kit
  (trung vị 3 lần, kèm min–max), bảng từng lượt (nhãn, MediaPipe, ML Kit min / trung vị / max, tỉ lệ khung có
  người) và hiệu năng. Đỏ khi thiếu báo cáo, không thấy người, crash hoặc ANR. Chi tiết: ADR-0005 mục "Phát lại toàn
  bộ dev (R06)".
- Chạy lại cục bộ phần chấm: tải artifact `device-replay-<sha>` rồi `yarn tsx tools/device/replay.ts table <thư mục>`.
- R08 (ADR-0006 vòng 2 chốt `mlkit`, ADR-0007): `detectors` chỉ còn `mlkit`. R09: `detectors` là `mp-full`, APK phòng thử
  build `all`. **Từ R10** (ADR-0006 vòng 4, ADR-0007 mục "R10"): bản phát hành chỉ mang MediaPipe full, nên khi
  `detectors` chỉ có `mp-full`/`mp-full-gpu`/`mp-full-r07` thì `replay.ts gradle-detectors` trả `mpfull` và APK phòng thử
  build giống bản phát hành. Muốn đo lại ứng viên khác (`mlkit`, `mp-lite`…): thêm id vào `detectors` (hoặc vào stage
  Test Lab); lệnh khi đó trả `all` và workflow build với `-PgfeDetectors=all`.
- G6 (R10, ADR-0006 vòng 4): `replay-clips.json` `g6Levels` thêm cho mỗi clip G6 (nhóm lõi đúng setup, mọi clip âm) một
  lượt mỗi mức 15/10/7,5 khung/s; app giải mã mọi khung nhưng chỉ đưa cho bộ nhận dạng các khung `pipelineFrames` chọn
  (`example/src/replay/frameSkip.ts`). Fixture `<clip>.mp-full-g6-<mức>.landmarks.json.gz` chỉ dùng cho bảng G6
  (`eval:fixtures --g6`), kèm sha256 landmark từng lần chạy để chứng minh tất định.

## Cache của Device (R23, ADR-0036)

- Job `avd` tạo **một AVD dùng chung**; mỗi job emulator lấy nó từ cache rồi tự chụp nhanh với màn hình và camera của mình (khoảng 2 phút).
- Job `caches` in bảng cache của repo vào job summary: khoá, ref, dung lượng, lần truy cập cuối, tổng so với đích 8 GB.
- Shard báo **"Bộ clip … đã bị xoá khỏi cache của GitHub, cần chạy lại toàn bộ workflow"** thì bấm *Re-run all jobs*, không bấm *Re-run failed
  jobs*: chỉ job `replay-clips` cắt lại được bộ clip.
- `cache-cleanup.yml` xoá cache của PR khi PR đóng. Chạy tay một workflow trên nhánh của PR sẽ lưu thêm một bộ cache mà PR không đọc được; lượt Device sau dọn bản trùng. Máy macOS không cache `node_modules`. Từ máy của builder không gọi được API cache; xem bảng trong job summary.

## Tải về trong job (R23)

- Mọi thứ job phải tải (ảnh Android 1,5 GB, Maestro, trình duyệt của Playwright, `ffmpeg`) đi qua `tools/device/retry.sh`: hỏng thì thử lại tối đa 3 lần,
  cách nhau 10, 30, 60 giây, lần nào cũng có dòng cảnh báo trong log. Lý do: run 51419761477 đỏ chỉ vì một kết nối tới Google bị đứt ("Premature EOF").
- **Chỉ dùng cho việc tải.** Test, build và phép đo không bao giờ được chạy lại tự động; `downloads.test.ts` giữ danh sách này.

## replay-decoder (R23)

Test chạy trên emulator (`android/src/androidTest/.../ReplayDecoderTest.kt`): 300 lần mở, đọc, đóng ở một luồng khác trong lúc `next()` đang chạy
(lần chạy 51381862736: 300/300 lần đóng đúng lúc đang đọc). Trên code cũ cả 3 test trượt (run 51381862736, job 158753452166). Log có dòng `decoder restarts in the log: N`: số lần dịch vụ
giải mã của emulator chết và được mở lại; đó là lỗi của emulator, không làm job đỏ.

## camera-pipeline (R10)

Job `camera-pipeline` trong `device.yml` (ADR-0006 vòng 4, phần C của R10) đo đường ống camera Android trên cùng
emulator với phần `measure` của device-smoke (camera trước `emulated`, không camera sau). Kịch bản game loop 1 đọc
`tools/device/pipeline-loop.json`: sáu đoạn 60 s mp-full GPU (emulator rơi về CPU), ba đoạn cách cũ `hold` (khung
CameraX bị giữ tới khi nhận dạng xong) và ba đoạn cách mới `worker` (chuyển ảnh, trả khung ngay, nhận dạng ở luồng
riêng với ô chờ sâu 1), mỗi cách với bộ nhận dạng bận thêm 0, 60, 120 ms (`setCameraPipeline`, chỉ dùng để đo).
`tools/device/pipeline.sh` chạy, `tools/device/pipeline.ts` in bảng: khung tới frame processor mỗi giây, khoảng cách
timestamp cảm biến giữa hai khung liên tiếp, f_op, khung bị từ chối và bị thay, tách độ trễ cảm biến → sự kiện. Bỏ 5 s
đầu mỗi đoạn. Đỏ khi thiếu đoạn hoặc một đoạn không có kết quả nào tới JS. Đây là số emulator: cho biết đường ống cư xử
thế nào, không suy ra tốc độ máy thật. Artifact `camera-pipeline-<sha>`.

## Máy đo holdout (R14, mọi phiên bản từ R17)

`.github/workflows/holdout.yml` đo bộ holdout theo giao kèo QC-R13. Chỉ PM/QC bấm chạy (workflow_dispatch); builder
không chạy với nhánh `data/holdout-*`, không tải, xem hay trích nội dung nhánh đó. Khi push, workflow chỉ đăng ký, mọi
job bỏ qua.

- Đầu vào (đều bắt buộc):
  - `holdout_ref`: nhánh dữ liệu đã niêm phong;
  - `holdout_version`: phiên bản bộ holdout, dạng `v<số>` (`v3`, `v4`, `v5`…), kiểm bằng `^v[0-9]+$` trước khi tải gì;
  - `engine_ref`: commit/nhánh mã máy chấm;
  - `qc_round`: vòng QC của PM chạy lần đo, dạng `R<số>` (vd. `R17`), kiểm bằng `^R[0-9]+$`;
  - `confirm`: phải đúng từng ký tự `PM-QC-<qc_round>` (vd. `PM-QC-R17`). Sai một trong hai là job `check` dừng, không
    job nào khác chạy.
- Từ nhánh holdout chỉ lấy đúng hai đường dẫn của phiên bản đã chọn: `tools/fixtures/manifest.holdout-<phiên bản>.yaml`
  và `holdout/<phiên bản>/labels` (`tools/device/holdout-fetch.sh <ref> <thư mục> <phiên bản>`, `git archive`; hàm
  `holdoutPaths` trong `tools/device/holdout.ts` dựng cùng hai đường dẫn). Phiên bản không có trên nhánh thì `git
  archive` báo lỗi và lần đo dừng. Bộ mới (v4, v5…) chạy được mà không phải sửa mã; v3 chạy với `holdout_version=v3`.
  `holdout.ts merge <thư mục> <phiên bản>` từ chối id đã có trong manifest dev, tệp đã có, mục không phải
  `split: holdout`.
- Tải mỗi nguồn một lần, cách nhau ≥ 30 s, kiểm sha256. Thế hệ A cắt trong image đã ghim (như `device-replay`); thế hệ
  B mã hoá lại clip sạch của thế hệ A thêm một lần bằng ffmpeg của runner, cùng thông số (`GEN_B_DIR` trong
  `prepare-clips.sh`), như một lần tải lên lại. Lần tập dượt R14 cho thấy runner ubuntu26 có đúng bản ffmpeg của image đã
  ghim, nên cắt lại từ nguồn cho ra cùng byte với thế hệ A ở 20/24 clip; bản mã hoá thế hệ hai không lặp lại byte của
  A (số clip trùng byte với A được in trong `cut-tools-B.txt` và log của job `clips`). Mỗi thế hệ phát lại 3 lần trên 16
  shard. Clip và APK chuyển giữa các job qua cache gắn số lần chạy, job `cleanup` xoá cache khi xong.
- Báo cáo (`holdoutReport.ts`, nhận phiên bản làm đối số thứ sáu): tiêu đề `# Máy đo holdout <phiên bản>`, dòng nguồn
  ghi bộ holdout, commit dữ liệu và engine; phần mô phỏng ghi phiên bản. Ngưỡng M1-6 giữ nguyên như R14 (clip đúng
  ≥ 90%, sai số rep ≤ 5% từng bài, 0 rep ảo từng bài, giữ lệch ≤ 1,5 s). Nội dung:
  tốc độ gốc, f_min (lấy mẫu thưa có seed), hồ sơ nhiễu G5, ba hồ sơ suy giảm (chỉ báo
  cáo); bảng riêng trong khung / ngoài khung (`inView`) / ngoài lõi / âm (`squatLike`). Số đếm mỗi thế hệ lấy trung vị
  3 lần; mỗi ngưỡng lấy thế hệ kém hơn; rep ma và thời gian giữ lấy lần chạy tệ nhất của mọi lần. Thế hệ không có lần
  chạy nào thì clip tính sai. Báo cáo không in id clip.
- Cách chấm từ R19 theo giao kèo PM viết trước khi đo v4, `docs/qc/PREREG-R19.md` mục 3 và mục 4 (báo cáo ghi tên luật
  ở đầu bảng 1 và bảng 2):
  - **Clip cắt giữa động tác** (`isEdgeCut`): nhãn có ít nhất một người gắn nhãn (`labellers.<tên>`) ghi
    `startsAtTop: false` hoặc `endsAtTop: false`. Chỉ dựa vào trường người gắn nhãn ghi trước khi đo, không dùng đầu ra
    engine. Nhãn không có `labellers`, hoặc có mà thiếu hai trường đó (bộ lấy nhãn sẵn của dataset), không phải clip cắt
    giữa động tác.
  - **Clip đúng (M1-6, mục 3):** số đếm của lần trung vị bằng `reps` hoặc thuộc `repsAlt` (như cũ); hoặc clip là clip
    cắt giữa động tác và |số đếm − `reps`| ≤ 1 (so với `reps`, không so với `repsAlt`). Clip không cắt giữa động tác vẫn
    phải bằng `reps`/`repsAlt`. Nới ±1 chỉ đổi việc clip có được tính đúng hay không: sai số rep, rep ảo trên clip âm và
    thời gian giữ tính như trước.
  - Bảng 1 (từng bài) và bảng 1b (squat + push-up gộp, từng thế hệ và thế hệ kém hơn) in cạnh nhau ba con số: đúng theo
    PREREG-R19 mục 3, đúng theo **luật cũ** (`reps`/`repsAlt`, không nới ±1), đúng theo **luật chặt** (chỉ `reps`), kèm
    số clip cắt giữa động tác. Dòng kết luận M1-6 dùng luật mới và ghi thêm kết quả theo luật cũ để so sánh.
  - **M1-7 (mục 4):** chỉ luật có `speak: true`, clip push-up đúng góc, lần trung vị. Mỗi thế hệ đạt khi precision ≥ 80%
    **hoặc** tổng số lần báo sai của các luật được nói trên cả bộ ≤ 1; cả hai thế hệ phải đạt. Recall chỉ báo cáo. Bảng 2
    in precision, số lần báo đúng, số lần báo sai, recall, nhánh nào của luật quyết định, và kết quả theo luật cũ
    (precision ≥ 80% và recall ≥ 70%). Lần báo sai đếm như mẫu số của precision: chỉ trên clip đã gắn đủ nhãn lỗi
    (`faultsComplete`); lần báo ngoài nhãn trên clip chưa gắn đủ nhãn được in riêng, không chấm. Nhánh "≤ 1 lần báo
    sai" chỉ dùng được khi mọi clip push-up đúng góc có lần chạy ở thế hệ đó (thiếu lần chạy thì chưa đo cả bộ).
  - Dòng "Kết luận M1 trên holdout theo PREREG-R19" gộp M1-6 nhóm lõi và M1-7 push-up theo luật mới. Đó là số của máy
    đo; chỉ PM/QC đóng milestone.
  - Bảng 3, 4 và ba hồ sơ suy giảm chỉ để báo cáo, cột "clip đúng" ở đó vẫn theo luật cũ.
- Artifact chỉ có báo cáo và landmark (`holdout-report-<run_id>`, `holdout-replay-<gen>-<shard>-<run_id>`,
  `holdout-digests-<run_id>`), không video, không ảnh.
- Diễn tập: nhánh `data/rehearsal` (6 clip dev đổi id: 2 squat, 2 push-up, 1 plank, 1 âm; theo đường dẫn v3, nên chạy
  với `holdout_version=v3`), kết quả phải bằng số dev của cùng mã máy chấm.

## Nhật ký chẩn đoán trong app

Cài đặt → "Nhật ký chẩn đoán" → "Chia sẻ nhật ký". Nhật ký ≤ 1 MB, chỉ có số và chuỗi ngắn (máy, Android, cấu hình
camera, định dạng khung phân tích, fps, lỗi, lần JS đứng > 2 s). Không có ảnh hay frame. Không gửi tự động. Khi app có
vấn đề trên máy anh Sơn, gửi tệp này kèm mô tả.

## Test Lab

`test-lab.yml` chạy trên máy thật của Firebase Test Lab bằng loại test **game loop**. Từ R08 (QC-R07, ADR-0006 vòng 2):

- **Một execution mỗi máy** gộp hai kịch bản (`--scenario-numbers=1,2`): một lần chạy trên 2 máy tốn **2 lượt** máy thật.
  - Kịch bản 1: camera thật, màn camera demo, squat; các đoạn camera (bộ nhận dạng × số giây) lấy từ `loop.json`.
    Mỗi đoạn ghi `camera-<n>-<bộ nhận dạng>.json` (mẫu `GFE_PERF` từng giây, gồm thời gian từng bước).
  - Kịch bản 2: phát lại bộ clip máy thật (`tools/device/replay-clips.json` `testLab.clips`: Mendeley dev + DVIDS,
    squat, push-up có 1 clip lỗi hông, plank; **không MM-Fit**), đẩy bằng `--other-files`.
- Máy mặc định: `model=OP573DL1,version=34 model=OP5759L1,version=34` (OPPO A79 5G, OPPO A38). Ghi đè bằng ô
  `devices` khi chạy tay hoặc biến `GFE_TESTLAB_DEVICES`.
- Ô `stage`: `screen` (mọi ứng viên, 60 s camera + 1 clip; cần bản `-PgfeDetectors=all`, workflow tự chọn) hoặc
  `final` (300 s camera + cả bộ clip; từ R08 chỉ `mlkit`, bản build như bản phát hành). Kế hoạch:
  `replay.ts plan-test-lab`, `loop-test-lab`; thời gian ước lượng phải ≤ 45 phút (giới hạn của Test Lab, có test).
- **Không video**: tắt quay màn hình (`--no-record-video`); khi kéo kết quả, `gsutil rsync -x` bỏ mọi `*.mp4` (clip
  đã đẩy lên máy); một bước kiểm tra làm job đỏ nếu còn `*.mp4`; artifact loại `*.mp4`.
- Bucket kết quả lấy từ link console trong log gcloud (gcloud không in `gs://`): `replay.ts bucket run.log`. Thư mục
  đích được tạo trước khi chép.
- Báo cáo mỗi máy `device-report.md` (artifact `test-lab-<sha>-<lần>`): camera (khung phát hiện/giây, suy luận
  p50/p95, JS p95, khung đứng, khoảng trống lớn nhất, delegate, rơi về CPU), thời gian từng bước, phát lại từng clip,
  độ lệch landmark GPU so với CPU, kết luận C3, rồi bảng đếm theo nhãn như `device-replay`.
- Clip được cache trên Actions. Từ R23 (ADR-0036) repo giữ dưới 8 GB cache để GitHub không xoá bộ clip. Nếu bộ clip vẫn mất thì
  workflow tải lại nguồn. Nguồn nào vẫn lỗi sau 6 lần thử cách nhau 60 s thì **bỏ qua**: clip của nguồn đó không phát, danh sách
  nằm ở `missing-sources.txt`; bộ clip thiếu không được cache.

**Từ QC-R08 (luật 13): máy thật chỉ chạy một lần, ở bước cuối trước M6-6**, khi app đã hoàn chỉnh. Không có lịch
hằng đêm (`schedule:` đã gỡ ở R09), không chạy mỗi PR. Trước lần đó, các AC 🤖 ghi "chờ lần chạy cuối".
Lần chạy cuối theo ma trận MT-11:

- Android: mỗi họ GPU ít nhất một máy (Mali, Adreno, PowerVR/IMG, Xclipse), có máy RAM ≤ 3 GB và máy Android 8–10.
- iOS: máy yếu nhất mà mức iOS tối thiểu cho cài (hiện iOS 16, gồm A11: iPhone 8/X), hoặc nâng mức tối thiểu bằng ADR;
  thêm một máy A13 và một máy đời mới. iOS thật cần IPA ký (có thể phải có Apple Developer Program); anh Sơn quyết khi
  tới bước đó.
- Danh sách model id cụ thể kiểm bằng `gcloud firebase test android models list` / `gcloud firebase test ios models list`
  ngay trước khi chạy, ghi ô `devices`. Chia nhiều ngày theo hạn mức Spark (mỗi máy × mỗi lần chạy = 1 lượt).
- Mọi máy từ tầng A38 trở lên phải chạy **chế độ đếm**; không máy nào "đạt" nhờ rơi về chế độ hẹn giờ (MT-7).
- **Dải màu camera (QC-R13, quyết định PM 4; ADR-0017):** mỗi máy ghi dải màu khung camera khai báo
  (`full`/`limited`/không khai báo, cùng ma trận) và tỉ lệ điểm Y < 16 (và Y > 235) đo theo luật lấy mẫu của ADR-0017
  (mỗi 4 hàng/cột, cửa sổ 30 khung), kèm dải mà luật chọn. Đây là bằng chứng cho việc máy thật khai báo đúng và luật
  không khai báo chọn đúng; số này chỉ có ở lần chạy cuối.

Chạy tay: Actions → Test Lab → Run workflow. Không chạy mỗi PR để giữ hạn mức
miễn phí (gói Spark: 5 lượt máy thật mỗi ngày; xem https://firebase.google.com/docs/test-lab/usage-quotas-pricing).
Không dùng gói trả phí; `--results-bucket` cần billing nên không dùng.

Chưa có secrets thì job tự bỏ qua và ghi `BLOCKED`. Trên PR có sửa `test-lab.yml` hoặc `tools/device/test-lab.sh`, chỉ bước
kiểm tra secrets chạy (không tốn lượt máy thật) để thấy trạng thái `BLOCKED`/sẵn sàng.

### Hướng dẫn từng bước cho anh Sơn (một lần, ~15 phút)

1. **Tạo Firebase project (miễn phí).** Vào https://console.firebase.google.com → "Create a project" → đặt tên, ví dụ
   `gym-for-everyone-lab` → có thể tắt Google Analytics → Create. Project mới ở gói **Spark** (miễn phí), không cần
   thẻ thanh toán. Ghi lại **Project ID** (dạng `gym-for-everyone-lab` hoặc có hậu tố số), xem ở Project settings.
2. **Mở Test Lab một lần.** Trong Firebase console, menu trái → Release & Monitor → Test Lab → bấm "Get started" nếu
   có. Việc này tạo bucket lưu kết quả mặc định.
3. **Bật hai API.** Vào https://console.cloud.google.com (cùng tài khoản), chọn đúng project ở thanh trên → APIs &
   Services → Library → tìm và bấm **Enable** cho:
   - "Cloud Testing API"
   - "Cloud Tool Results API"
4. **Tạo service account.** Google Cloud console → IAM & Admin → Service Accounts → "Create service account":
   - Tên: `github-test-lab`.
   - Bước "Grant this service account access to project", thêm các vai trò:
     - **Firebase Test Lab Admin** (`roles/cloudtestservice.testAdmin`) — chạy test.
     - **Firebase Analytics Viewer** (`roles/firebase.analyticsViewer`) — tài liệu CI của Firebase yêu cầu để đọc
       kết quả.
     - **Storage Object Admin** (`roles/storage.objectAdmin`) — `gcloud` **tải APK lên** bucket kết quả mặc định
       (`test-lab-…`) trước khi chạy, rồi workflow tải logcat và báo cáo về. Cần `storage.objects.create` và
       `storage.objects.list`; vai trò "Storage Object Viewer" (bản R05 của hướng dẫn này) **không đủ** — lần chạy
       R07 dừng ở lỗi 403 `storage.objects.create` đúng vì thế.
   - Done.
   - Nếu vẫn báo thiếu quyền (`PERMISSION_DENIED` / 403), tài liệu chính thức
     https://firebase.google.com/docs/test-lab/android/continuous chỉ nêu một vai trò cho service account chạy từ CI:
     **Editor**. Khi đó thay các vai trò trên bằng Editor.
   - **Đã tạo service account rồi, chỉ cần thêm quyền:** IAM & Admin → IAM → tìm dòng `github-test-lab@…` → bút chì
     (Edit principal) → "Add another role" → **Storage Object Admin** → Save. Không cần tạo khoá mới hay sửa secret.
5. **Tạo khoá JSON.** Bấm vào service account vừa tạo → tab Keys → Add key → Create new key → JSON → Create. Một tệp
   `.json` được tải về máy. Tệp này là mật khẩu: **không** gửi qua chat, không commit vào repo.
6. **Thêm secrets vào GitHub.** Mở https://github.com/vansyson1308/gym-for-everyone → Settings → Secrets and variables
   → Actions → "New repository secret":
   - Tên `GCP_SA_KEY`, giá trị: mở tệp `.json` bằng Notepad, chép **toàn bộ** nội dung, dán vào.
   - Tên `GCP_PROJECT_ID`, giá trị: Project ID ở bước 1.
   - Sau đó xoá tệp `.json` trên máy.
7. **(Tuỳ chọn) Chọn máy.** Settings → Secrets and variables → Actions → tab Variables → "New repository variable":
   `GFE_TESTLAB_DEVICES`, ví dụ `model=<id1>,version=<api1> model=<id2>,version=<api2>`. Danh sách máy:
   https://firebase.google.com/docs/test-lab/android/available-testing-devices hoặc tệp `models.json` trong artifact
   của lần chạy đầu. Ưu tiên máy tầm trung–thấp chip MediaTek (GPU Mali), giống Oppo A6 Pro. Để trống thì workflow tự
   chọn 2 máy thật.
8. **Chạy thử.** Actions → "Test Lab" → Run workflow → Run. Kết quả: artifact `test-lab-<sha>-<lần>` (logcat, báo cáo
   từng máy, không có video) và Summary của job.

Thu hồi quyền khi cần: xoá khoá trong tab Keys của service account, hoặc xoá secret `GCP_SA_KEY` trên GitHub.
