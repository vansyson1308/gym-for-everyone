# QC-R03 — Milestone M1 phần 2 (độ chính xác)

- Người chấm: PM/QC · Ngày: 05/12/2026
- Đối tượng: PR #3 `m1-core-engine` @ `88806c5` (số liệu từ `226429f`), CI run 47500271916 (6/6 xanh, build iOS chạy trọn 40 phút sau khi gia cố).

## Cách kiểm tra

- QC tự chạy lại `install --immutable`, lint, typecheck, test, `validate:content`, `eval:fixtures`. Kết quả **khớp 100%** với round log: 27 suite / 454 test, M1-6/M1-7 dev và holdout ra đúng từng con số.
- Kiểm nhãn Mendeley bằng một phép đếm độc lập: trễ có ngưỡng tương đối 35%/65% theo biên độ của chính clip, đối chiếu với khung hình gốc:
  - `squat-mendeley-s010-good-side`: nhãn 16 — QC đếm 16;
  - `squat-mendeley-s001-good-side`: nhãn 18 — QC đếm 18;
  - `pushup-mendeley-s010-bad-side`: nhãn 8 — QC đếm 8.
  Nhãn của builder đáng tin.
- Đọc toàn bộ danh sách commit. Mixkit đã gỡ sạch (không còn chuỗi `mixkit` trong fixture và manifest).

## Kết quả chấm

| AC | Kết quả | Ghi chú QC |
|---|---|---|
| M1-1 → M1-4 | PASS (giữ từ R02) | `countAt`, `inZone`, ViewMonitor bổ sung tốt, có test |
| M1-5 | FAIL → **sửa tiêu chí** | Lỗi của PM: AC gốc đòi fixture cho 4 bài chưa có định nghĩa tới M2. Xem "Sửa milestone" |
| M1-6 | FAIL | Holdout: 13/19 clip đúng, sai số 19,8%, 3 rep ảo |
| M1-7 | FAIL | Holdout: precision 59%, recall 100% |
| M1-8 | PASS | Coverage lines 94,87%; p99 0,034 ms/frame |
| M1-9 📱 | Chờ anh Sơn | Đã quá hạn. Cần làm trước khi đóng M1 |

**Đánh giá cách làm: rất tốt.**

- Báo FAIL trung thực.
- Giữ kỷ luật holdout, tự công bố việc đã chạy baseline (mục 4.5).
- Phân tích từng clip sai đến tận nguyên nhân.
- Đây là chuẩn báo cáo cần giữ cho mọi round sau.

## Phân tích của QC: vì sao chỉnh ngưỡng không đủ

QC dựng thử một bộ đếm thô, chạy theo thời gian thực, **chưa tinh chỉnh gì**, trên đúng các fixture hiện có. Bộ đếm này
dùng (a) **ngưỡng tương đối** theo biên độ thực tế của người tập (bao chạy, trễ 35%/65%), (b) **tín hiệu theo góc máy**:

| Ca | Engine R03 | Nguyên mẫu QC |
|---|---|---|
| Squat Mendeley nghiêng, người tập nhanh không duỗi hết (s010-good, holdout) | 4/16 | 16/16 (góc gối, ngưỡng tương đối) |
| Squat MM-Fit chính diện, 6 hiệp (gồm 3 hiệp holdout w19) | 0, 4, 5/10 ở holdout | **10/10 cả 6 hiệp** (độ cao hông / chiều cao chân lúc đứng) |
| Clip âm (đoạn nghỉ) | 3 rep ảo | vẫn có rep ảo: cần "cổng đang tập" |

Kết luận:

1. **Ngưỡng góc tuyệt đối** (vd. đứng ≥ 155°) là gốc rễ của phần lớn lỗi đếm thiếu. Người thật không ai giống ai, video 15 fps làm mất đỉnh, góc chiếu 2D đổi theo vị trí đặt máy.
2. **Tín hiệu phải chọn theo góc máy.** Nhìn chính diện thì góc gối chiếu 2D gần như không đổi khi squat; độ cao hông thì đổi rõ.
3. **Việc đếm và việc chấm phải tách nhau.** Rep có xảy ra hay không là một câu hỏi; rep đó đủ sâu hay chưa là câu hỏi khác. Hiện engine gộp làm một: rep nông bị bỏ hẳn, nên vừa đếm thiếu, vừa không nói được cho người tập là "chưa đủ sâu".

## Quyết định PM cho R04 (ADR-0004 — bộ đếm thế hệ 2)

Trả lời câu hỏi của builder: **chấp nhận** pha/tín hiệu theo góc máy, và đi xa hơn:

1. **Tín hiệu tiến trình theo góc máy.** `ExerciseDef` khai báo, cho từng `view` (side/front), một tín hiệu 1D chuẩn hoá:
   - góc khớp, hoặc
   - độ cao tương đối, vd. (mắt cá − hông) / chiều cao chân lúc đứng.

   ViewMonitor (đã có) chọn tín hiệu tương ứng. Thiếu khớp thì chuyển sang tín hiệu dự phòng.
2. **Đếm theo biên độ tương đối, tự hiệu chỉnh.**
   - Bao trên/dưới chạy theo thời gian, ngưỡng vào/ra pha theo % biên độ (trễ).
   - Thêm **biên độ tối thiểu tuyệt đối** cho từng bài, để không đếm cử động vụn.
   - Rep đầu tiên lấy biên độ từ tư thế bắt đầu: người tập đứng hoặc chống ổn định ≥ 0,5 s trong cổng tư thế.
3. **Tách đếm và chấm.**
   - `REP_DONE` gồm mọi chu kỳ đủ biên độ tối thiểu.
   - Chất lượng (đủ/thiếu ROM so với mục tiêu tuyệt đối, tempo, lỗi form) là thuộc tính của rep. Metrics giữ `valid` / `partial`.
   - M1-6 chấm theo **tổng rep**, vì nhãn dataset đếm mọi rep.
   - UI và Coach Brain dùng thông tin `partial` để nhắc ("Xuống sâu hơn chút").
4. **Cổng "đang tập" chống rep ảo**, builder chọn và chứng minh trên dev:
   - rep đầu chỉ được xác nhận khi có tư thế bắt đầu hợp lệ trước đó;
   - và/hoặc chu kỳ thứ hai có chu kỳ và biên độ tương đồng.

   Ràng buộc: độ trễ đếm rep đầu ≤ 1 chu kỳ. Lưu ý trong app, hiệp tập chỉ chạy sau khi đếm ngược 3-2-1.
5. **Luật form v2.**
   - `torsoLean` của squat đo **độ lệch song song giữa thân và cẳng chân** (nguyên tắc kỹ thuật squat), không đo so với phương thẳng đứng.
   - `heelsLifting` chỉ bật khi góc nhìn cho phép và có mốc gót lúc đứng hiệu chỉnh của chính người đó; nếu không thì tắt.
   - Mọi luật form so với **mốc hiệu chỉnh cá nhân** khi có thể.
6. **Plank:** tư thế nằm sấp trên sàn không được tính là đang giữ plank. Fixture mới `plank-dvids-840093-a` cho thấy engine đo 3,8 s so với nhãn 2,9 s, và báo 1 lỗi ảo.

## Dữ liệu (PM đã làm trong lượt QC này)

- **Holdout cũ chuyển sang dev.** MM-Fit w19 và Mendeley s007/s010 đã bị nhìn ở R03, nên đổi `split: dev` (có chú thích trong manifest). Builder được dùng tự do để tinh chỉnh.
- **Holdout mới niêm phong** ở nhánh `data/holdout-v2`:
  - MM-Fit **w20** và **w05**: thuộc "unseen test set" của chính tác giả MM-Fit. Theo `EDA.ipynb` của họ, không người nào trong tập này có mặt ở các buổi huấn luyện/kiểm định, mà w16/w19 lại thuộc các buổi đó. Như vậy holdout mới chắc chắn khác người với dev MM-Fit.
  - Plank của USAF (DVIDS 825280, public domain): 3 đoạn nhìn nghiêng, máy cố định, một người.
  - **Builder KHÔNG checkout, không đọc nhánh này khi tinh chỉnh.** Chỉ merge nó ở bước đo cuối cùng, đo đúng một lần.
- **Fixture mới trên dev:** `plank-dvids-840093-a` (Army, public domain, có đoạn chuyển từ nằm sấp sang plank).
- **Test sửa:** `fixtures.test.ts` không còn bắt nhánh phải có sẵn holdout (holdout nằm ở nhánh niêm phong). Vẫn giữ luật: mỗi người chỉ thuộc một split.
- **Nguồn đã xem nhưng loại** (DVIDS 640254, 679630, 871026, 753559): lý do ghi trong `docs/ASSET_LICENSES.md`.
- **Plank lỗi, lunge lỗi, glute bridge, side plank, wall sit: chưa có nguồn hợp lệ dùng được.** Xử lý bằng cách sửa milestone, xem dưới.

## Sửa milestone (PM, đã ghi vào `docs/MILESTONES.md`)

- **M1-5 (sửa):**
  - ≥ 2 clip thật, từ ≥ 2 người, cho **squat, push-up, lunge, sit-up, plank**;
  - ≥ 4 clip âm thật;
  - có holdout niêm phong khác người.
  - M1 kiểm chứng **lõi engine** (rep + hold), không phải toàn bộ thư viện bài.
- **M2-9 (mới):**
  - mỗi bài trong catalog v1 phải có ≥ 2 clip thật từ ≥ 2 người, đạt ngưỡng M1-6;
  - bài chưa đạt thì hiện nhãn **"Thử nghiệm"** trong app: số đếm có thể chưa chuẩn, có lời nhắc tự đếm song song.
  - App không được giấu việc một bài chưa được kiểm chứng.
- **M1-7 (làm rõ):** chấm cho các bài **có nguồn clip lỗi thật** (hiện là squat, push-up). Plank và lunge ghi "chưa có dữ liệu", chuyển sang M2-9.
- **M1-6 và M1-7 đo trên holdout niêm phong v2.** Holdout cũ không còn giá trị nghiệm thu.
