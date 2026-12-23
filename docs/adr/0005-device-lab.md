# ADR-0005: Phòng thử thiết bị — emulator, phát lại, Test Lab, nhật ký chẩn đoán

- Trạng thái: Đề xuất bởi builder ở R05 (milestone MT, theo `docs/qc/QC-R04.md`). Chờ QC duyệt.
- Liên quan: MILESTONES MT-1 → MT-8, M2-8 (ảnh màn hình), M6-1 (E2E); ADR-0003 (TS core trên JS thread);
  CLAUDE.md luật 5 (riêng tư) và luật 13 (cổng thiết bị).
- Viết trước khi code (R05 bước a). Chỉ dùng tài liệu chính thức; nguồn ở cuối.

## Bối cảnh

APK R04 (`83df34a`) khựng rồi đơ ngay khi mở camera trên Oppo A6 Pro (MediaTek, GPU Mali-G57, Android 15/ColorOS).
Tới R04, mọi kiểm thử chạy trên Node (TS core, eval fixture với landmark MediaPipe). Không ai chạy app như người
dùng trước khi APK tới tay anh Sơn. Hai lỗ hổng:

1. **Không có thiết bị trong vòng lặp.** Lỗi luồng/bộ nhớ/hiệu năng của camera chỉ lộ ra trên máy.
2. **Đo nhầm bộ phát hiện.** Eval đo trên landmark MediaPipe, còn app dùng ML Kit. Chưa từng đo khoảng cách này.

## Quyết định

Dựng "phòng thử" nhiều tầng. Mỗi tầng bắt một loại lỗi; không tầng nào thay được tầng trên nó.

| Tầng | Công cụ | Khi nào chạy | Bắt được | Không bắt được |
|---|---|---|---|---|
| 1. Node | Jest, `eval:fixtures` | mỗi PR (`ci.yml`) | logic TS core, luật form, schema nội dung | mọi thứ native |
| 2. `device-smoke` | Emulator API 34 x86_64 + KVM trên `ubuntu-latest`, Maestro, adb | mỗi PR (`device.yml`) | crash, ANR, đơ UI, rò bộ nhớ thô, luồng màn hình, quyền camera | hiệu năng thật (CPU/GPU emulator khác máy), camera HAL của hãng |
| 3. `device-replay` | Cùng emulator; MP4 → MediaCodec → **ML Kit cùng đường camera** → DemoSession | mỗi PR (`device.yml`) | độ chính xác đếm rep của **app thật** (ML Kit) so với nhãn và so với MediaPipe | đường camera HAL (khung từ video, không từ cảm biến), ánh sáng/nhiễu thật |
| 4. Test Lab | Firebase Test Lab, máy thật tầm trung–thấp | chạy tay + hằng đêm (`test-lab.yml`) | lỗi riêng hãng/chip (MediaTek, Mali), hiệu năng thật | camera thật có người tập (máy trong tủ, không ai đứng trước) |
| 5. Máy anh Sơn | APK arm64 từ `ci.yml` | sau khi tầng 2–3 xanh | trải nghiệm thật, ColorOS, người tập thật | — |

### Tầng 2 — `device-smoke`

- Build **release** x86_64 riêng (`-PreactNativeArchitectures=x86_64 -PgfeTestBuild=true`), JS đóng gói sẵn, không
  Metro. APK cho điện thoại vẫn là arm64 từ `ci.yml`, cờ test tắt.
- `reactivecircus/android-emulator-runner@v2`: bật KVM bằng udev rule (README), cache AVD + snapshot,
  `-camera-back emulated -camera-front emulated` (camera ảo của emulator cho khung chuyển động, không có người).
- Maestro: Home → Thử nghiệm → Camera demo → cấp quyền (hộp thoại thật, vì quyền bị thu hồi trước khi chạy) →
  Squat → Bắt đầu → chạy 5 phút → Dừng → Tổng kết → Quay lại. Bước cuối chứng minh UI còn phản hồi.
- Phát hiện lỗi: logcat (`FATAL EXCEPTION` mà dòng kế là `Process: com.gymforeveryone.app,`; `ANR in
  com.gymforeveryone.app`), `pidof` mỗi phút (tiến trình chết/khởi động lại), `dumpsys activity anr`.
- Bằng chứng: ảnh màn hình đặt tên ổn định (`01-home.png` … `12-back-to-experiments.png`, `minute-NN.png`; phần
  ảnh của M2-8 làm sớm), video màn hình (`screenrecord` tối đa 180 s một đoạn nên quay 2 đoạn), `dumpsys gfxinfo`
  (reset lúc bấm "Bắt đầu"), `dumpsys meminfo` đầu/cuối, `device-report.md`.

### Tầng 3 — `device-replay` (chế độ phát lại)

- **Hợp đồng nguồn khung** ở tầng native (`src/NitroPoseExercises.nitro.ts`): `frameSource: 'camera' | 'replay'`,
  `openReplay(path)`, `nextReplayFrame()`, `closeReplay()`. iOS hiện trả lỗi rõ ràng; cùng hợp đồng sẽ được cài bằng
  AVAssetReader sau.
- Android: `MediaExtractor` + `MediaCodec` (ByteBuffer, `COLOR_FormatYUV420Flexible`) → `getOutputImage()` cho
  `Image` YUV_420_888, đúng định dạng camera đưa vào ML Kit. Khung camera và khung phát lại cùng đi qua **một** hàm
  `detectImage` → `InputImage.fromMediaImage` → `PoseDetector.process`. Góc xoay lấy từ metadata video. Khi
  ML Kit từ chối khung giải mã (chiều rộng không chia hết cho 4), phát lại đổi sang NV21 rồi bitmap (xem mục Bằng chứng).
- JS: `runReplayClip` đưa từng khung qua `poseFrameFromDetector(..., 'mlkit')` và `DemoSession` y như camera demo.
- Kích hoạt: extra `gfeReplay=<manifest.json>` khi mở app. `MainActivity` chỉ chuyển extra này cho JS khi
  `BuildConfig.GFE_TEST_BUILD`; JS kiểm tra thêm cờ `gfe.testBuild` trong manifest. Bản cho người dùng không có
  màn phát lại và không đọc extra.
- Báo cáo `replay-<id>.json` + `replay-done.json` ghi vào `getExternalFilesDir()/device-lab` (bộ nhớ riêng của app;
  adb đọc được không cần root). CI kéo về, in bảng: nhãn, rep app đếm (ML Kit), rep eval đếm (MediaPipe), chênh.
- Clip (sửa ở R06, QC-R05: phát lại ML Kit là **thước đo chính** của app): **mọi clip dev có video tải được**
  (98 clip, 118 lượt chấm vì clip nghỉ được chấm cho nhiều bài; nguồn CC BY 4.0, CC BY 3.0, công vụ Mỹ PD, đều đã
  đăng ký). Xem mục "Phát lại toàn bộ dev (R06)" bên dưới.
- Phát lại **không** đi qua camera HAL, ISP, tự động phơi sáng hay giới hạn buffer của camera: không thay được tầng 4–5
  cho lỗi đơ camera.

### Tầng 4 — Firebase Test Lab

- `test-lab.yml`: `workflow_dispatch` + lịch hằng đêm, **không** chạy mỗi PR (hạn mức Spark: 5 lượt máy thật và 10
  lượt máy ảo mỗi ngày).
- Loại test **game loop** (`--type=game-loop`): bản test khai báo intent filter `com.google.intent.action.TEST_LOOP`;
  kịch bản 1 = camera smoke tự chạy, kịch bản 2 = phát lại. Clip gửi bằng `--other-files`, báo cáo lấy bằng
  `--directories-to-pull`.
- Xác thực: `google-github-actions/auth` với service account JSON trong secrets. Quyền tối thiểu theo tài liệu CI của
  Firebase. Thiếu secrets → job tự bỏ qua, round log ghi `BLOCKED`. Hướng dẫn anh Sơn: `docs/TESTING.md#test-lab`.
- Chọn máy: `gcloud firebase test android models list`, ưu tiên chip MediaTek/GPU Mali tầm trung–thấp, ≥ 2 máy.

### Nhật ký chẩn đoán trong app (MT-6)

- Log xoay vòng cục bộ: 2 tệp × 512 KB trong `filesDir` (≤ 1 MB). Mỗi dòng một JSON: thời gian, loại sự kiện, số và
  chuỗi ngắn (≤ 300 ký tự). **Không** frame, ảnh, landmark.
- Nội dung: model máy, chip, Android, định dạng phân tích đã chọn, fps, lỗi bộ phát hiện, các lần JS đứng > 2 s.
- "Chia sẻ nhật ký" (vi/en): chỉ khi người dùng bấm; mở share sheet hệ thống qua `FileProvider`. Không gửi tự động.
- Cùng các dòng đó in ra logcat (`GFE_DIAG {json}`), cùng số đo hiệu năng mỗi giây (`GFE_PERF {json}`), để
  `tools/device` đọc trong CI.

### Số đo hiệu năng (MT-4)

App tự đo, mỗi giây một mẫu: khung camera tới frame processor, số lần phát hiện, khung bị bỏ, thời gian suy luận,
độ trễ JS (từ phát hiện tới JS xử lý xong), số lần kết quả tới JS cách nhau > 700 ms. `tools/device/perf.ts` gộp giá
trị thô (phân vị thật, không trung bình của phân vị). Emulator chỉ báo cáo để so giữa các commit; ngưỡng tuyệt đối áp
trên máy thật (Test Lab, máy anh Sơn).

### Smoke tách hai phần (R07, QC-R06 mục 6)

Bằng chứng: ở R06, phần chạy 5 phút trên AVD 1080×2400 cho **1,9 khung phát hiện/s, suy luận p95 923 ms**, trong khi
phát lại trên cùng loại emulator cho 12–15 ms mỗi khung. Hai con số đo cùng mô hình trên cùng loại máy ảo, nên chênh
lệch đến từ môi trường chạy, không từ mô hình: màn hình 1080×2400 vẽ bằng phần mềm (`swiftshader_indirect`), trình
`screenrecord` mã hoá H.264 song song, và camera giả lập. Số đo ấy không nói gì về app, nên tách:

| Phần | AVD | Camera | Quay màn hình | Thời gian | Dùng cho |
|---|---|---|---|---|---|
| `screens` | skin 1080×2400, 420 dpi | `-camera-back emulated -camera-front emulated` | có | 2 phút | ảnh chụp từng màn hình chính, video, luồng Maestro, chia sẻ nhật ký (MT-6). **Không** dùng số hiệu năng. |
| `measure` | AVD cỡ mặc định (cache riêng) | `-camera-back none -camera-front emulated` | không | 5 phút | số GFE_PERF, gfxinfo, bộ nhớ, crash/ANR/đơ UI — đây là số báo cáo |

- Camera `emulated` là camera giả lập bằng phần mềm (khung hoạ tiết chuyển động), **không** phải `virtualscene` (cảnh
  phòng 3D dựng bằng OpenGL). Chỉ bật một camera: camera **trước**, vì màn camera demo mở camera trước đầu tiên. Bản
  đầu của R07 tắt nhầm camera trước (`-camera-front none`), nên lần chạy đầu của phần đo (commit `20c7e3b`) dừng ở
  "Không tìm thấy camera trên thiết bị" và Maestro không thấy nút "Squat"; đã đổi thành `-camera-back none
  -camera-front emulated`, AVD có cache riêng (`front-v1`).
- Lần chạy thứ hai (commit `990698a`, run 47625465708) đỏ vì hai lý do không thuộc app, đã sửa ở luồng Maestro:
  (1) phần ảnh chụp khởi động nguội, **launcher của emulator** (Pixel Launcher) bị ANR và hộp thoại hệ thống "isn't
  responding" che màn Home, Maestro chờ 90 s không thấy "Thử nghiệm"; app không crash, không ANR. Sửa: `smoke.sh` đặt
  `settings put global hide_error_dialogs 1`, và luồng con `dismiss-system-anr.yaml` bấm "Wait" nếu hộp thoại vẫn hiện.
  ANR của chính app vẫn làm job đỏ (kiểm tra `ANR in com.gymforeveryone.app` trong logcat); ANR của tiến trình khác
  được liệt kê riêng trong `device-report.md`, không tính là lỗi app. (2) Phần đo có màn hình 320×640, thẻ "Cài đặt"
  nằm dưới mép màn hình nên bước chia sẻ nhật ký không thấy nó; luồng `share-log.yaml` nay cuộn tới "Cài đặt". Phần
  đo 5 phút của lần đó vẫn chạy trọn (29,5 khung/s, suy luận p95 39 ms, không crash/ANR).
- Cả hai phần là hai biến thể của job `device-smoke` (ma trận `part`); cả hai phải xanh (luật 13). Artifact
  `device-smoke-<sha>` là phần đo (giữ tên cũ vì luật 13 và QC trỏ tới tên này), `device-smoke-screens-<sha>` là
  phần ảnh chụp. `device-report.md` ghi rõ phần nào ở dòng tiêu đề.
- Emulator vẫn không đo được hiệu năng máy thật: số phần đo chỉ để so giữa các commit và giữa các bộ nhận dạng.
  Ngưỡng MT-7 (p95 ≤ 80 ms, fps ≥ 15) chỉ chấm trên Test Lab.

### Một lượt phát lại cho mỗi manifest (R07)

Run Device của commit `20c7e3b` (shard 10, lần chạy 1): Android huỷ và tạo lại activity 5 s sau khi mở (cấu hình hệ
thống đổi lúc emulator vừa khởi động), còn JS runtime vẫn sống. Màn phát lại mount lần hai và một bộ chạy thứ hai bắt
đầu song song với bộ đầu. Hai bộ cùng kéo khung từ **một** bộ giải mã native: logcat có hai dòng `replay` cho mỗi clip,
và khi hai bộ lệch nhau, mỗi bộ chỉ thấy một phần clip (`pushup-mmfit-w19-s1` mp-lite: 290/803 khung, 0 rep;
`squat-mendeley-s002-bad-front` mp-lite: 235/470 khung). Bảng vẫn báo "đường ống ĐẠT" vì kiểm tra chỉ đòi có khung.

- Sửa: `singleFlight` (`example/src/replay/replayRun.ts`) — mỗi manifest chỉ chạy một lần trong đời JS runtime; màn
  mount lại thì nối vào lượt đang chạy (`ReplayScreen.tsx`).
- Chặn: `pipelineProblems` báo lỗi đường ống khi một lần chạy giải mã < 90% số khung của video (`missingFrames`), nên
  `device-replay` đỏ thay vì cho số sai.
- Run đo ADR-0006 (`1827c6b`, 48 lần chạy shard) đã kiểm lại logcat: mỗi lần chạy đúng một dòng `replay` cho mỗi clip,
  không có lượt chạy đôi; số ADR-0006 không bị ảnh hưởng.

### Phát lại toàn bộ dev (R06)

- **Lập kế hoạch** (`tools/device/replay.ts plan`, `replayLib.planClips`): mỗi cặp (clip dev, bài được chấm) là một
  lượt. Đoạn cắt = `trim` trong manifest + `window` của nhãn (QC-R05: clip bắt đầu và kết thúc ở tư thế nghỉ), nên app
  thấy đúng các khung mà eval MediaPipe chấm; thời gian app cộng `window.fromMs` để về thời gian nhãn. Bộ lập kế hoạch
  từ chối license khác CC0 / CC BY / public domain (không SA/NC/ND).
- **Chuẩn bị clip** (job `replay-clips`, `tools/device/prepare-clips.sh`): mỗi video nguồn tải **một lần** (video cả
  buổi MM-Fit 1–2 GB chứa nhiều clip), giãn cách ≥ 30 s, kiểm tra sha256, cắt từng clip bằng ffmpeg, xoá nguồn ngay.
  Clip cắt được thu về vừa khung 640×640 (cùng cỡ khung phân tích VGA của camera, mục MT-1), H.264 CRF 18, bỏ tiếng.
  Cache `actions/cache` chứa **clip đã cắt**; khoá = băm của (cách cắt, sha256 nguồn, đoạn cắt) từng clip, nên chỉ tải
  lại khi danh sách clip, nhãn `window` hay cách cắt đổi, hoặc cache hết hạn 7 ngày. Kiểm tra lại bằng
  `clips.sha256` ở mỗi shard.
- **Chia shard**: 118 lượt ≈ 50 phút video; emulator chạy 15–31 khung/s (R05) nên một lần chạy cả bộ mất 50–100 phút,
  ba lần thì quá giới hạn một job. Lượt được chia cho 8 job emulator song song (`device-replay-shard`, ma trận
  0–7) theo thuật toán "việc dài nhất trước, vào shard đang nhẹ nhất" (≈ 6 phút video mỗi shard mỗi lần). Bộ **đầy
  đủ** chạy ở **mọi PR** (không dùng bộ con), vì luật 13 cần `device-replay` xanh trên commit cuối và QC cần số ML Kit
  của đúng commit đó.
- **Ba lần chạy**: ML Kit trên emulator không tất định (R05: lệch ±1 rep giữa các lần), nên mỗi shard phát lại cả bộ
  của nó 3 lần (`replay-clips.json` `runs`), báo cáo lần n vào `run-<n>/`.
- **Chấm** (job `device-replay`, gom báo cáo các shard): báo cáo của app (`repCountMs`, `faultEvents`, `heldMs`) được
  đổi thành cùng kiểu dự đoán mà eval dùng và chấm bằng **cùng hàm `scoreClip`**, nên M1-6/M1-7 trên ML Kit và trên
  MediaPipe so được trực tiếp. Mỗi lượt lấy **lần chạy trung vị** (theo số rep, rồi thời gian giữ) để tính bảng
  "trung vị"; tính riêng từng lần chạy cho khoảng min–max. Bảng in cạnh hàng MediaPipe (cùng tập clip).
- **Cổng của job** (luật 13): mọi lượt có đủ 3 báo cáo và lần nào cũng có khung thấy người, không crash/ANR. Độ chính
  xác **không** làm đỏ job: nó là số đo, QC chấm theo AC M1-6/M1-7.

## Bằng chứng và nguyên nhân (R05, MT-1)

Emulator **không** tái hiện được cảnh đơ hẳn UI như trên Oppo A6 Pro: app còn sống, Maestro vẫn bấm được ở mọi run.
Nhưng `device-smoke` lộ ra ba lỗi thật trên đường camera. Mỗi lỗi đủ làm app "khựng" hoặc "chết" chức năng trên máy
yếu. Mỗi dòng dưới đây lấy từ artifact của run ghi bên cạnh.

| # | Bằng chứng | Nguyên nhân | Sửa |
|---|---|---|---|
| 1 | Run 47539859380 (`c9c2417`, trước sửa): CameraX chọn ImageAnalysis **1280x720**; logcat có **60** cảnh báo `detectPoseAndroid: Timed out waiting for Task`; gfxinfo 57,64% khung giật, p99 44 ms, 84 lần UI thread chậm | Không chọn định dạng phân tích: VisionCamera mặc định HD 16:9. Khung lớn khiến ML Kit vượt 1 s. Hàm detect còn chờ `Tasks.await` trong khi tác vụ cũ chưa xong, nên việc ML Kit **xếp hàng** sau nhau | `targetResolution: VGA_4_3` (640x480), `pixelFormat: 'yuv'`, `dropFramesWhileBusy`, ràng buộc `fps: 30` + `binned`; native bỏ khung khi tác vụ trước còn chạy; timeout 1 s, cảnh báo có giới hạn tần suất; bỏ nhánh gửi lại 500 ms |
| 2 | Run 47539956736 (`f1c6e15`): 640x480, **0** timeout ML Kit, giật 44,43%, p99 34 ms, UI chậm 33 lần; nhưng bảng thống kê vẫn "–" | Kết quả nhận diện không tới JS, lỗi bị nuốt bởi `catch {}` rỗng | `ddbdd2c`: đếm lỗi worklet, ghi `GFE_DIAG error frame-pipeline`, báo cáo smoke **KHÔNG ĐẠT** khi không có kết quả nào tới JS |
| 3 | Run 47547118643 (`28eb41f`): 311 mẫu GFE_PERF, phát hiện 29,5 lần/s nhưng **mọi** khung báo `detect: TypeError: Object is not a function`; 0 kết quả tới JS | Sau khi ML Kit trả kết quả, worklet chạy trên runtime của AsyncRunner gọi ngược về JS (`scheduleOnRN`) và hỏng ở mọi khung. TS core không nhận được gì: không đếm rep, không nhắc | Worklet chỉ ghi JSON vào một synchronizable kiểu chuỗi ("hộp thư kết quả mới nhất"). JS đọc mỗi khung hình hiển thị, chỉ lấy kết quả mới nhất, không xếp hàng. Skeleton vẽ từ JS |

Phát lại (`device-replay`) lộ thêm một lỗi riêng của ML Kit:

| # | Bằng chứng | Nguyên nhân | Sửa |
|---|---|---|---|
| 4 | Run 47545432068 và trước đó: 2 clip squat 810x1440 cho **0%** khung có người; logcat `MlKitException: Internal error`. Nguyên nhân sâu (log ở `28eb41f`): `IllegalArgumentException: The size of the buffer should be: 3502080 but is 3499200` | ML Kit đổi khung sang RGB với hàng căn 4 byte (810 × 3 = 2430 → 2432) rồi từ chối buffer. Lỗi xảy ra khi chiều rộng không chia hết cho 4 | Phát lại thử lần lượt `fromMediaImage` → NV21 cắt rộng về bội số của 4 (808) → bitmap; ghi log loại đầu vào dùng cho mỗi clip. Camera không bị: các khung camera đều 640x480 |

Hệ quả cho Oppo A6 Pro: lỗi 1 (khung 50 MP cảm biến → khung phân tích lớn, ML Kit xếp hàng) là ứng viên mạnh nhất cho
"khựng rồi đơ" trên máy yếu; lỗi 3 khiến camera demo không đếm được gì trên **mọi** máy. Chưa chứng minh được trên
chính máy Oppo: cần Test Lab (MT-5, chờ secrets) và lần thử MT-7 của anh Sơn kèm "Chia sẻ nhật ký".

Độ lệch so với "cùng đường camera" trong phát lại: chỉ khi `fromMediaImage` lỗi, phát lại mới đổi cách đưa ảnh vào
(NV21 hoặc bitmap); bộ phát hiện, tuỳ chọn và hàm chuyển landmark vẫn là một. Tên đầu vào dùng được ghi trong logcat
(`replay input: …`).

## Lý do

- Emulator + KVM trên runner Linux công khai miễn phí cho repo public và đủ nhanh cho API 34 x86_64
  (README android-emulator-runner). Máy thật chỉ có ở Test Lab (hạn mức) và ở anh Sơn (chậm, tốn công).
- Phát lại là cách duy nhất đo **ML Kit của app** trên clip có nhãn mà không cần người đứng trước máy.
- Game loop của Test Lab không cần viết test instrumentation; một intent và một tham số `scenario` là đủ.

## Hệ quả

- Mỗi PR thêm 2 job emulator (~20–35 phút song song). Cache AVD và cache clip giữ thời gian chạy ổn định.
- Bản test (cờ Gradle) có thêm màn phát lại và intent filter game loop; bản người dùng không có.
- Luật 13 trong CLAUDE.md: không giao APK khi `device-smoke` và `device-replay` chưa xanh trên đúng commit đó.
- Emulator không chứng minh được hết lỗi đơ trên Oppo: MT-7 (máy anh Sơn) vẫn là cổng cuối.
- Đường kết quả về JS đổi so với sơ đồ của ADR-0003: không gọi `scheduleOnRN` từ runtime AsyncRunner nữa mà ghi vào
  một synchronizable chuỗi ("hộp thư kết quả mới nhất"); JS đọc mỗi khung hình hiển thị. Thêm tối đa ~16 ms trễ;
  skeleton vẽ từ JS nên giật theo khi JS bận. Quyết định "TS core trên JS thread" của ADR-0003 giữ nguyên.

## Sửa ở R23

- **Cache:** ADR-0036 thay phần cache ở trên: một AVD dùng chung không kèm ảnh chụp RAM (thay cho AVD riêng của từng phần), một cache
  Gradle, dọn cache của PR đã đóng, và bảng cache trong job summary. Bộ lệnh phát lại nay chia **16** shard, không phải 8.
- **Maestro không khởi động được** (cổng của bộ điều khiển đã có chương trình khác dùng, artifact 17636360529): `maestro-flow.sh` chạy lại
  **một lần**, và chỉ khi chưa bước nào của kịch bản chạy. Báo cáo ghi số lần chạy lại. Có bước nào đã chạy thì lỗi vẫn là lỗi.
- **Luồng JS "đứng quá 2 giây"** mà `device-smoke` báo ở mọi lần chạy là do bộ đo, không phải app: mở bảng chia sẻ nhật ký thì Android tạm
  dừng màn hình, React Native ngừng đồng hồ hẹn giờ, và bộ đo tính quãng đó là đứng. Nay bộ đo nghỉ khi app ở nền (`9168643`).

## Nguồn (tài liệu chính thức)

- Android: tăng tốc emulator (KVM) — https://developer.android.com/studio/run/emulator-acceleration
- Android: dòng lệnh emulator, `-camera-back` — https://developer.android.com/studio/run/emulator-commandline
- Android: ANR — https://developer.android.com/topic/performance/vitals/anr
- Android: `dumpsys` (gfxinfo, meminfo) — https://developer.android.com/tools/dumpsys
- Android: `adb` (screenrecord, screencap, am start) — https://developer.android.com/tools/adb
- Android: CameraX phân tích ảnh — https://developer.android.com/media/camera/camerax/analyze
- Android: `MediaCodec` — https://developer.android.com/reference/android/media/MediaCodec
- Android: bộ nhớ riêng của app — https://developer.android.com/training/data-storage/app-specific
- Android: `FileProvider`, gửi dữ liệu — https://developer.android.com/reference/androidx/core/content/FileProvider ,
  https://developer.android.com/training/sharing/send
- ML Kit Pose Detection (Android, hướng dẫn ảnh vào, "throttle calls to the detector") —
  https://developers.google.com/ml-kit/vision/pose-detection/android
- VisionCamera v5 — https://visioncamera.margelo.com (và JSDoc của `useFrameOutput`, `FrameOutputOptions`,
  `Constraint` trong package 5.x)
- Maestro — https://docs.maestro.dev
- android-emulator-runner — https://github.com/ReactiveCircus/android-emulator-runner (README)
- Firebase Test Lab: game loop — https://firebase.google.com/docs/test-lab/android/game-loop ; gcloud —
  https://firebase.google.com/docs/test-lab/android/command-line ; CI —
  https://firebase.google.com/docs/test-lab/android/continuous ; hạn mức —
  https://firebase.google.com/docs/test-lab/usage-quotas-billing ; máy có sẵn —
  https://firebase.google.com/docs/test-lab/android/available-testing-devices
- GitHub Actions: runner hosted — https://docs.github.com/en/actions/using-github-hosted-runners/using-github-hosted-runners/about-github-hosted-runners ;
  cache — https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/caching-dependencies-to-speed-up-workflows ;
  secrets — https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions
- google-github-actions/auth — https://github.com/google-github-actions/auth (README)
