# Round R15-web — gói W của QC-R14: đếm từ rep đầu tiên và hoàn thiện web — 18/12/2026

> **Clip trưng bày bản 4:** `docs/showcase/showcase.mp4` (dọc 1080×1920, 17,7 s, có tiếng) và `showcase.gif` (không tiếng):
> mở ở `0/8`, rep 1 hiện ở 2,27 s và HLV đọc "Một." ở 2,22 s. Mốc ghép tiếng và số đo E9: `docs/showcase/showcase-voice.json`.
> **Ảnh mới (chỉ avatar và giao diện):** `docs/showcase/r15-count-from-rep1.png` (số `1/8` kèm nhãn "đang xác nhận"),
> `r15-recount.png` (dòng "Chưa rõ nhịp, mình đếm lại nhé."), `r15-ios-install-steps.png` (gợi ý cài trên iPhone),
> `r15-card-portrait.png` và `r15-card-square.png` (thẻ kết quả, tư thế mới; thẻ cũ: `r14-card-*.png`).
> Nhánh `m1-mvp-count`, PR nháp vào `m1-mvp`. Không đụng `packages/core`, `content/`, `fixtures/`, `android/`, `ios/`,
> `tools/`, `.github/workflows`.

## 1. Mục tiêu round

Gói **W** trong `docs/qc/QC-R14.md` ("Lỗi 0 nhảy lên 3", "Quyết định PM" mục 4) và các dòng A3, A4, A5, A6, E5, E9, E10 của
`docs/MVP_CHECKLIST.md`; không làm xấu E1–E4, E6–E8. Engine giữ nguyên (gói E sở hữu `packages/core`).

1. Viết thiết kế trước mã: ADR-0020 và `docs/DESIGN.md` §6.14.
2. `packages/session` hiện và đọc số từ rep đầu; nối vào demo web (số lớn, vạch rep, hàng đợi giọng, buổi tập có hướng
   dẫn, xem thử, chấm video, thẻ và clip kết quả).
3. Máy đo `scan-count-ux` và test Jest chặn A3, A4, A5.
4. E5 trong `viral.spec.ts`; E9 clip trưng bày; E10 gợi ý cài cho iPhone/iPad.
5. Dọn số ADR trùng (0017 → 0019); tư thế trên thẻ kết quả.

## 2. Đã làm

- **Thiết kế trước mã** (commit `be9a978`, trước `95294ae`): `docs/adr/0020-count-from-first-rep.md`, `docs/DESIGN.md`
  §6.14 và các chỗ dẫn ở §6.2, 6.4, 6.10, 6.12, 6.13.
- **`packages/session`** (`session.ts`, `coach.ts`, `index.ts`; test `__tests__/shown.test.ts`, `session.test.ts`):
  - `reps.shown` = số xác nhận + số chu kỳ engine đang giữ; `reps.held`; `reps.withdrawn`. Bỏ `reps.provisional` (trường
    này vốn đã là tổng, xem ADR-0020 "Thuật ngữ").
  - Câu đếm phát ra đúng khung số hiện tăng: rep đang giữ đọc số trần (dòng `{n}.` đã có, clip `num.N` đã có); rep đã
    xác nhận đọc câu theo ngữ cảnh như cũ; không số nào đọc hai lần.
  - Engine huỷ không làm số tụt ngay; số chỉ bị rút khi 2,8 s không có dấu hiệu đang tập (`HELD_PATIENCE_MS`), kèm dòng
    trung tính 3 s, không giọng. Dải lời HLV không giữ lại con số đã bị rút; dòng "đếm lại" tắt ngay khi số tăng trở lại.
  - Tổng kết chỉ dùng số xác nhận; `summary.unconfirmedReps` cho màn tổng kết nói rõ số rep chưa tính.
  - `checkSessionContent` đòi có dòng số trần; tuỳ chọn `showHeld` (mặc định `true`).
- **Demo web** (`apps/web-demo/src`): `WorkoutScreen.tsx` và `WorkoutPanel.tsx` (số lớn = `shown`, nhãn "đang xác nhận",
  dòng "đếm lại", `data-testid="count"` kèm `data-confirmed`; số chỉ nảy khi tăng, không nảy khi bị rút), `SignalTrace.tsx` (vạch nét đứt cho rep đang giữ),
  `Guided.tsx` (mốc `__gfeGo`, `__gfeFirstCount`; dòng "chưa tính" ở màn nghỉ), `i18n.ts` (vi/en), `styles.css`.
  Xem thử và chấm video dùng chung hai thành phần trên nên đổi theo.
- **Máy đo:** `apps/web-demo/scripts/scan-count-ux.ts` (`yarn workspace @gfe/web-demo scan-count-ux [--json]`),
  `previewLib.ts` (`devNegativeClips`, chặn thêm ba video DVIDS của holdout, tìm gốc repo không dùng `import.meta` để Jest
  nạp được); test `apps/web-demo/src/__tests__/countUx.test.ts`.
- **E5:** `tests/viral.spec.ts` đo "chạm → số đầu" và "bắt đầu hiệp → số đầu", so với lúc rep 1 của clip kết thúc
  (`scripts/moments.ts` tính từ dữ liệu đã đóng gói).
- **E9:** `scripts/showcase.ts` mở clip ngay sau "Bắt đầu!", tự kiểm: khung đầu là 0, số chỉ tăng từng 1, rep 1 hiện và được
  đọc trong 3 s đầu. Script nay tắt hẳn server xem thử khi xong (trước đây để sót tiến trình `vite`).
- **E10:** `src/lib/installOffer.ts` (thuần, có test), `pwa.ts`, `InstallPrompt.tsx`: Safari trên iPhone/iPad nhận hướng
  dẫn chữ "Chia sẻ → Thêm vào Màn hình chính" sau buổi tập đầu, một lần, nút "Đã hiểu". Test WebKit trong
  `tests/cross.spec.ts`.
- **Thẻ kết quả:** `src/lib/share/reel.ts` (`topOfRep`, `CARD_RISE`): khung gần đỉnh, trên đường lên của rep tốt nhất.
- **ADR trùng số:** `0017-share-from-joints.md` → `0019-share-from-joints.md`; sửa ba chỗ dẫn trong `R14-web.md`.
  (`docs/qc/QC-R14.md` nhắc tên cũ khi mô tả lỗi; file của QC, không sửa.)
- **README** (vi và en): đếm từ rep đầu, cách cài trên iPhone/iPad, clip 17,7 s, alt mới.

## 3. Trạng thái tiêu chí của gói W

| ID | Trạng thái | Số đo | Bằng chứng |
|---|---|---|---|
| A3 bước > 1 | **PASS** | 0/48 clip | `scan-count-ux` (mục 4.1); test `A3: …` |
| A4 đọc số ở rep 1 và rep 2 | **PASS** | 48/48 clip (100%) | như trên; test `A4: …` |
| A5 số giảm trên clip dương | **PASS** | 0 | như trên; test `A5: …` |
| A6 clip âm | **CHƯA ĐẠT TRỌN** | tổng kết 0/48 lượt khác 0 (đạt); 10/48 lượt từng hiện số; rút sau 2,80 s ở 7 lần, **5,20–6,10 s ở 4 lần**; 3 lần còn hiện khi hết clip | mục 4.1 và mục 8 |
| E5 chạm → số đầu | **PASS** (tại máy; CI: xem mục 5) | trung vị 5 lượt: bắt đầu hiệp → số đầu 2737 ms; rep 1 của clip kết thúc ở 2733 ms; ngưỡng 3033 ms. Chạm → số đầu 7131 ms (R14: 12,8 s, số đầu là rep 3) | `viral.spec.ts`, mục 4.2 |
| E9 clip bắt đầu từ rep 1 | **PASS** | rep 1 hiện ở 2267 ms, đọc ở 2219 ms (ngưỡng 3000 ms) | `yarn showcase` tự kiểm; `showcase-voice.json` |
| E10 gợi ý cài trên iPhone | **PASS** | WebKit (iPhone 13 của Playwright): có hướng dẫn chữ, bỏ được, không hiện lại, không hiện khi đã cài | `cross.spec.ts` "install steps …" (2 test × 5 project) |
| E1 riêng tư | giữ | 87 yêu cầu, 0 ra ngoài nguồn, 0 cookie | `privacy.spec.ts`, mục 4.3 |
| E2 offline | giữ | `pwa.spec.ts` đạt; 0 yêu cầu mạng khi offline | mục 4.3 |
| E3 đa trình duyệt | giữ (tại máy; lặp 30 lượt: CI) | 105/105, không chạy lại | mục 4.3 |
| E4 chạm → vào hiệp | giữ | trung vị 4422 ms (≤ 5 s) | mục 4.2 |
| E6 tải lần đầu | không đo lại | round này không đổi đường tải; JS chính 184,8 → 185,6 kB (trước nén) | `yarn workspace @gfe/web-demo build` |
| E7 avatar đủ lớn | giữ | đứng 65,9–66,8%, nằm 82,7–85,7%, 0 px dưới thẻ | `stage.spec.ts` |
| E8 giọng | giữ | không đổi gói giọng, không thêm clip | `git diff fb29d68 -- apps/web-demo/public/voice` rỗng |

## 4. Số liệu đo được

### 4.1 `scan-count-ux` (A3–A6)

Lệnh: `yarn workspace @gfe/web-demo scan-count-ux --json` (≈ 8 s). Dev, landmark `mp-full` đã commit, tốc độ gốc, engine +
session như chế độ xem thử (`previewLib.simulate`). Không mở clip holdout nào.

#### Clip dương (dev, squat và push-up, đúng góc quay)

| clip | nhãn | số cuối | lần tăng | A3 bước > 1 | A4 câu đếm ở lần tăng 1 / 2 | A5 lần giảm | số đầu hiện ở (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| pushup-mendeley-s001-bad-side | 18 | 18 | 18 (18 có câu) | 0 | có / có | 0 | 2,00 |
| pushup-mendeley-s001-good-side | 12 | 12 | 12 (12 có câu) | 0 | có / có | 0 | 1,73 |
| pushup-mendeley-s002-bad-side | 14 | 14 | 14 (14 có câu) | 0 | có / có | 0 | 2,53 |
| pushup-mendeley-s002-good-side | 12 | 12 | 12 (12 có câu) | 0 | có / có | 0 | 3,93 |
| pushup-mendeley-s004-bad-side | 7 | 7 | 7 (7 có câu) | 0 | có / có | 0 | 2,93 |
| pushup-mendeley-s004-good-side | 6 | 6 | 6 (6 có câu) | 0 | có / có | 0 | 2,20 |
| pushup-mendeley-s010-bad-side | 8 | 8 | 8 (8 có câu) | 0 | có / có | 0 | 1,93 |
| pushup-mendeley-s010-good-side | 20 | 20 | 20 (20 có câu) | 0 | có / có | 0 | 1,53 |
| pushup-mendeley-s013-bad-side | 11 | 11 | 11 (11 có câu) | 0 | có / có | 0 | 2,40 |
| pushup-mendeley-s016-bad-side | 17 | 15 | 15 (15 có câu) | 0 | có / có | 0 | 1,53 |
| pushup-mendeley-s016-good-side | 16 | 15 | 15 (15 có câu) | 0 | có / có | 0 | 1,53 |
| pushup-mmfit-w16-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 3,90 |
| pushup-mmfit-w16-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,13 |
| pushup-mmfit-w16-s3 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 2,77 |
| pushup-mmfit-w16-s4 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 2,00 |
| pushup-mmfit-w19-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 5,10 |
| pushup-mmfit-w19-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 3,73 |
| pushup-mmfit-w19-s3 | 7 | 7 | 7 (7 có câu) | 0 | có / có | 0 | 3,73 |
| squat-mendeley-s001-bad-side | 15 | 15 | 15 (15 có câu) | 0 | có / có | 0 | 1,87 |
| squat-mendeley-s001-good-side | 18 | 18 | 18 (18 có câu) | 0 | có / có | 0 | 1,60 |
| squat-mendeley-s002-bad-front | 9 | 9 | 9 (9 có câu) | 0 | có / có | 0 | 2,87 |
| squat-mendeley-s002-bad-side | 8 | 8 | 8 (8 có câu) | 0 | có / có | 0 | 3,93 |
| squat-mendeley-s002-good-front | 13 | 13 | 13 (13 có câu) | 0 | có / có | 0 | 2,07 |
| squat-mendeley-s002-good-side | 14 | 14 | 14 (14 có câu) | 0 | có / có | 0 | 2,07 |
| squat-mendeley-s003-bad-side | 21 | 21 | 21 (21 có câu) | 0 | có / có | 0 | 1,53 |
| squat-mendeley-s003-good-side | 19 | 19 | 19 (19 có câu) | 0 | có / có | 0 | 1,53 |
| squat-mendeley-s004-bad-side | 12 | 12 | 12 (12 có câu) | 0 | có / có | 0 | 2,53 |
| squat-mendeley-s004-good-side | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 2,73 |
| squat-mendeley-s007-bad-side | 18 | 18 | 18 (18 có câu) | 0 | có / có | 0 | 2,67 |
| squat-mendeley-s007-good-side | 15 | 15 | 15 (15 có câu) | 0 | có / có | 0 | 2,20 |
| squat-mendeley-s010-bad-side | 15 | 15 | 15 (15 có câu) | 0 | có / có | 0 | 2,13 |
| squat-mendeley-s010-good-side | 16 | 16 | 16 (16 có câu) | 0 | có / có | 0 | 1,53 |
| squat-mendeley-s013-bad-side | 14 | 14 | 14 (14 có câu) | 0 | có / có | 0 | 1,53 |
| squat-mendeley-s013-good-side | 13 | 13 | 13 (13 có câu) | 0 | có / có | 0 | 2,60 |
| squat-mendeley-s016-bad-side | 12 | 12 | 12 (12 có câu) | 0 | có / có | 0 | 1,93 |
| squat-mendeley-s016-good-side | 11 | 11 | 11 (11 có câu) | 0 | có / có | 0 | 2,27 |
| squat-mmfit-w05-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 3,97 |
| squat-mmfit-w05-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,00 |
| squat-mmfit-w05-s3 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,13 |
| squat-mmfit-w16-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,83 |
| squat-mmfit-w16-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,03 |
| squat-mmfit-w16-s3 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 2,90 |
| squat-mmfit-w19-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,20 |
| squat-mmfit-w19-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,10 |
| squat-mmfit-w19-s3 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,80 |
| squat-mmfit-w20-s1 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,50 |
| squat-mmfit-w20-s2 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,40 |
| squat-mmfit-w20-s3 | 10 | 10 | 10 (10 có câu) | 0 | có / có | 0 | 4,33 |

- **A3:** 0 clip có bước > 1 (trên 48 clip).
- **A4:** 48/48 clip có câu đếm ở đúng khung số lên lần 1 và lần 2 (100%).
- **A5:** 0 lần số giảm trên 48 clip dương.
- Số đang giữ chờ lần tăng kế lâu nhất 4,27 s. Một hạn cứng 2,80 s tính từ lần tăng cuối (không xét cử động) sẽ rút nhầm số trên 8/48 clip dương.

#### Clip âm (dev, như đã quay; mỗi clip chạy với squat và push-up)

| clip | bài | số lớn nhất từng hiện | từ lần tăng cuối tới lúc rút (s) | từ lần hiện đầu tới lúc rút (s) | còn hiện khi hết clip | câu đếm đã đọc | tổng kết |
| --- | --- | --- | --- | --- | --- | --- | --- |
| neg-mmfit-w05-kneel-rest | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-kneel-rest | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-rest1 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-rest1 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-rest2 | squat | 1 | 2,80 · 2,80 | 2,80 · 2,80 | — | 2 | 0 |
| neg-mmfit-w05-rest2 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-up-chair | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w05-up-chair | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-bend-stretch-down | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-bend-stretch-down | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-floor-up-bends | squat | 2 | 2,80 | 3,97 | — | 2 | 0 |
| neg-mmfit-w16-floor-up-bends | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-rest1 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-rest1 | pushup | 1 | 5,20 · 2,80 | 5,20 · 2,80 | — | 2 | 0 |
| neg-mmfit-w16-rest2 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-rest2 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-up-stretch | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-up-stretch | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-up-walk-down | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w16-up-walk-down | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-enter-floor | squat | 1 | 6,10 | 6,10 | — | 1 | 0 |
| neg-mmfit-w19-enter-floor | pushup | 1 | — | — | số 1, đã hiện 1,67 s | 1 | 0 |
| neg-mmfit-w19-exit-stretch | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-exit-stretch | pushup | 1 | 5,47 | 5,47 | — | 1 | 0 |
| neg-mmfit-w19-floor-stretch | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-floor-stretch | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-prone-kneel | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-prone-kneel | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-rest1 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-rest1 | pushup | 1 | — | — | số 1, đã hiện 4,87 s | 1 | 0 |
| neg-mmfit-w19-rest2 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-rest2 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-up-chair | squat | 1 | 2,80 | 2,80 | — | 1 | 0 |
| neg-mmfit-w19-up-chair | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w19-up-walk | squat | 1 | 2,80 | 2,80 | — | 1 | 0 |
| neg-mmfit-w19-up-walk | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-chair-bends | squat | 1 | 2,80 · 5,80 | 2,80 · 5,80 | số 1, đã hiện 0,50 s | 3 | 0 |
| neg-mmfit-w20-chair-bends | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-down-supine | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-down-supine | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-rest1 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-rest1 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-rest2 | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-rest2 | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-up-from-floor | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-up-from-floor | pushup | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-up-walk-down | squat | 0 | — | — | — | 0 | 0 |
| neg-mmfit-w20-up-walk-down | pushup | 0 | — | — | — | 0 | 0 |

- **A6:** 10/48 lượt từng hiện số > 0 (14 lần hiện). Rút chậm nhất kể từ lần tăng cuối: 6,10 s; cả đợt hiện dài nhất (từ lần hiện đầu): 6,10 s.
- 3 lần số còn trên màn khi clip hết (lâu nhất 4,87 s kể từ lần tăng cuối, chưa tới hạn rút).
- Tổng kết khác 0: 0/48 lượt.

Tổng (dòng `--json`): `{"positives":48,"a3Clips":0,"a4Clips":48,"a5Decreases":0,"fixedLimitMs":2800,"fixedLimitClips":8,
"maxHeldWaitMs":4267,"negativeRuns":48,"a6Runs":10,"a6Flashes":14,"a6MaxStaleMs":6100,"a6MaxFlashMs":6100,"a6OpenAtEnd":3,
"a6MaxOpenStaleMs":4867,"a6SummaryNonZero":0}`.

Ghi chú đọc bảng:

- `pushup-mendeley-s016-bad-side` (nhãn 17, engine đếm 15) là clip mà engine huỷ chu kỳ đầu rồi giữ chuỗi mới. Theo đúng
  engine thì số sẽ đi 1 → 0 → 1; với luật 4 của ADR-0020 số đứng ở 1 một rep rồi tăng tiếp. Số cuối vẫn là 15.
- Trên clip âm, "câu đếm đã đọc" là số lần HLV đọc một con số rồi con số đó bị rút (10 lượt, 14 câu). Trước R15 các lần
  này chỉ hiện số tạm chữ nhỏ, không có tiếng.

### 4.2 E4 và E5 (`tests/viral.spec.ts`, Chromium, tại máy)

Lệnh: `yarn workspace @gfe/web-demo e2e` (kết quả ở `.cache/web-demo/tap-to-rep.json`). Phát lại `squat-clean` ở thời gian
thật, 5 lượt:

| lượt | chạm → kiểm tra | chạm → vào hiệp | chạm → số đầu | bắt đầu hiệp → số đầu | số đầu |
|---|---|---|---|---|---|
| 1 | 406 ms | 4775 ms | 7255 ms | 2739 ms | 1/5 |
| 2 | 43 ms | 4388 ms | 7114 ms | 2737 ms | 1/5 |
| 3 | 99 ms | 4440 ms | 7132 ms | 2737 ms | 1/5 |
| 4 | 86 ms | 4422 ms | 7100 ms | 2737 ms | 1/5 |
| 5 | 59 ms | 4405 ms | 7131 ms | 2750 ms | 1/5 |
| **trung vị** | 86 ms | **4422 ms** | **7131 ms** | **2737 ms** | |

Rep 1 của clip kết thúc ở **2733 ms** kể từ lúc bắt đầu hiệp (`moments.json`, `firstRep.repEndMs`). Số đầu hiện sau đó
**4 ms** (trung vị; ba lượt chạy đủ bộ test tại máy cho 4, 11 và 17 ms); ngưỡng E5 là 300 ms. Test thất bại nếu trung vị vượt 3033 ms hoặc số đầu không phải `1/5`.

### 4.3 Playwright và Jest (tại máy)

- `yarn workspace @gfe/web-demo e2e`: **105/105 đạt**, `retries` không bật, 0 flaky (`.cache/web-demo/e2e.json`:
  `expected 105, unexpected 0, flaky 0`). 92 test cũ + 10 (gợi ý cài: 2 test × 5 project) + 3 (ảnh "đếm lại" × 3 cỡ).
- Riêng tư (`privacy.json`): 87 yêu cầu (load 36, preview 48, camera 3, guided 0, share 0, video 0), **0 ra ngoài nguồn**,
  0 vi phạm CSP, 0 cookie.
- Offline (`pwa.json`): 0 yêu cầu mạng khi offline.
- `npx jest -w 1`: **96 suite, 1426 test đạt** (trước round: 95 suite, 1413 test).
- `yarn lint`: 0 lỗi (16 cảnh báo có từ trước). `yarn typecheck`: sạch.
- Lặp 30 lượt WebKit: chỉ chạy trên CI (mục 5). Tại máy mới chạy thử 9 lượt rồi dừng vì quá chậm; không dùng làm bằng chứng.

### 4.4 Test chập chờn có sẵn (không do round này)

- `tests/screens.spec.ts` › `avatar` đọc điểm ảnh canvas đúng một lần ngay khi canvas xuất hiện, trước khi dữ liệu khớp tải
  xong. Lặp 15 lượt (`--repeat-each=15 --retries=0 -g avatar`, Chromium): **4/60 trượt trên nhánh này và 4/60 trượt trên
  `m1-mvp` gốc (`fb29d68`, build riêng)**.
- Sửa: vẫn phép kiểm đó (`> 1%` điểm ảnh có hình), đọc lặp tới khung vẽ đầu (`expect.poll`). Sau sửa: 120/120
  (`--repeat-each=30`). Không nới ngưỡng, không bỏ test.

## 5. CI

- PR nháp `m1-mvp-count` → `m1-mvp`. CI và Device chỉ chạy khi có PR; id các lượt chạy trên commit cuối ghi trong mô tả PR
  và báo cáo cuối của builder (round log nằm trong chính commit đó nên không tự chứa id của nó).
- Lỗi thừa hưởng đã biết: `device-replay` đỏ ở bước "Degraded video report and G7" trên nhánh gốc (gói E đang sửa).

## 6. Cần anh Sơn kiểm tra trên máy thật 📱

Không có việc mới. Ba mục F1–F3 của checklist vẫn chờ. Khi thử F1 (10 squat thật), điều cần nhìn thêm: xong rep đầu số phải
lên 1 và nghe "Một."; đứng nghỉ giữa chừng 3 giây ở hai rep đầu thì số có thể lùi về 0 kèm dòng "đếm lại".

## 7. Quyết định & ADR mới

- **ADR-0020** (`docs/adr/0020-count-from-first-rep.md`): số hiện = xác nhận + đang giữ; luật đọc số; luật rút số theo độ
  kiên nhẫn 2,8 s với dấu hiệu đang tập lấy từ sự kiện engine; gợi ý cài iOS nhận biết bằng user-agent; tư thế thẻ.
- **ADR-0019**: chỉ đổi số (trước là bản 0017 thứ hai).
- Lệch so với đề bài, có lý do:
  1. Công thức `shown = confirmed + (provisional ?? 0)`: `provisional` cũ đã là tổng, nên bỏ trường này, dùng `shown` và
     `held`. Nghĩa không đổi.
  2. Đề bài tả "engine huỷ thì số giảm". Bản làm: engine huỷ **không** làm số giảm ngay; chỉ độ kiên nhẫn 2,8 s làm số
     giảm. Lý do đo được: theo đúng engine thì A5 trượt trên `pushup-mendeley-s016-bad-side` và clip âm bị giữ số 1,2–7,5 s.
  3. Tư thế thẻ: đề bài ghi "đứng thẳng"; bản làm lấy 80% đường lên (QC-R14: "đang đứng dậy, gần đỉnh"). Đã thử đứng
     thẳng hẳn: squat quay nghiêng thành một người đứng im. Đổi lại chỉ cần `CARD_RISE = 1`.
  4. Ảnh thẻ mẫu mới đặt tên `r15-card-*.png`; giữ `r14-card-*.png` vì `R14-web.md` dẫn tới chúng.
  5. Thêm tham số xem thử `freeze=<ms>` (người tập đứng yên từ mốc đó) để chụp và test dòng "đếm lại" trong trình duyệt.

## 8. Rủi ro, nợ kỹ thuật, câu hỏi cho PM

- **A6 chưa đạt trọn (cần PM quyết).** Bốn lần rút mất 5,20 / 5,47 / 5,80 / 6,10 s tính từ lần số tăng cuối:
  `neg-mmfit-w16-rest1` (push-up), `neg-mmfit-w19-exit-stretch` (push-up), `neg-mmfit-w20-chair-bends` (squat),
  `neg-mmfit-w19-enter-floor` (squat). Ở cả bốn, người trong clip còn cử động như đang tập nên luật 5 gia hạn. Ép về ≤ 3 s
  bằng hạn cứng thì 8/48 clip dương bị rút nhầm số (dòng cuối bảng dương). Hai lối ra trong ADR-0020 "Kết quả đo": đổi
  nghĩa A6 thành "≤ 3 s kể từ dấu hiệu đang tập cuối", hoặc để gói E rút ngắn thời gian engine giữ chuỗi.
- **HLV đọc "Một." trên cử động không phải rep:** 10/48 lượt âm (14 câu). Là đánh đổi QC-R14 đã chọn; nêu lại để PM thấy số.
- **Người tập rất chậm** (hơn 2,8 s sau một rep mà chưa xuống tới pha giữa của rep kế) có thể thấy số bị rút rồi nhảy lại
  khi hiệp mở. Trên dev: chờ lâu nhất 2,2 s. Chưa có số người thật (F1).
- **Độ kiên nhẫn chỉ xét khi có khung hình.** Camera luôn có khung (kể cả khi không thấy người); phát lại hết clip thì hiệp
  kết thúc. Nếu nguồn khung dừng hẳn thì số đang giữ đứng yên tới khi kết hiệp.
- **Mục tiêu nhỏ:** với mục tiêu 3 rep mà engine cần 4 chu kỳ mới mở hiệp, màn hình có thể hiện `3/3` (đang xác nhận) rồi
  `4/3` trước khi kết hiệp. Chưa gặp trên dev.
- App mobile M2 cần chuỗi "đếm lại" và "chưa tính" riêng (session chỉ đưa dữ liệu).
- E6 không đo lại ở round này.
- WebKit của Playwright chỉ gần đúng Safari thật; E10 trên iPhone thật thuộc F1–F3.

## 9. License mới đăng ký

Không có. Không thêm thư viện, không thêm dữ liệu, không thêm clip giọng. Ảnh và clip trong `docs/showcase/` quay từ giao
diện của dự án, chỉ có avatar (luật 3, mục "Clip và ảnh trưng bày").

## 10. Đề xuất round tiếp theo

- PM chốt nghĩa của A6 (mục 8).
- Sau khi gói E xong, chạy lại `scan-count-ux`: engine đổi thì thời điểm `REP_PENDING`/`REP_CANCELLED` đổi theo; test Jest
  A3–A5 sẽ báo nếu lệch.
- Holdout v3: máy đo nên in thêm A3–A5 (cùng `traceCount`) khi PM mở niêm phong; round này không mở clip holdout nào.

## 11. Dọn dẹp

- Đã tắt mọi `vite preview` và trình duyệt Playwright do round này mở (kiểm bằng `ps`).
- Worktree so sánh `/home/claude/wt/base` đã gỡ. Đã xoá `.cache/tmp`, `.cache/web-demo`; giữ `.cache/models`.
- Worktree `/home/claude/wt/count` để nguyên cho người soát.

Branch: `m1-mvp-count` · PR: nháp vào `m1-mvp` · Commit cuối: commit chứa file này.
