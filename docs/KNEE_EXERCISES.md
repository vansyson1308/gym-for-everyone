# Bài gối một chân: squat một chân và bước xuống bục (R16)

Quyết định: `docs/adr/0025-knee-exercises.md`. Tài liệu này nói app đo gì, không đo gì, dựa vào bằng chứng nào, và hai clip
demo lấy từ đâu.

## Hai bài

| id | Tên | Góc máy chính (số đo) | Góc máy phụ | Dụng cụ |
|---|---|---|---|---|
| `single-leg-squat` | Squat một chân | trước mặt (FPPA) | ngang người (gập gối) | không, hoặc bục |
| `step-down` | Bước xuống bục | ngang người (gập gối) | trước mặt (FPPA) | bục / bậc cầu thang (`step`) |

Cả hai nằm trong catalog `hidden` (chưa vào 22 bài v1 của app native) và có trong bản demo web (Tập thử, Chấm video).

**Đếm rep:** dùng lại bộ đếm v2. Tín hiệu là chiều cao trung điểm hông so với trung điểm hai cổ chân (tỉ lệ so với lúc
đứng nghỉ), ở cả hai góc máy, vì app không biết chân nào là chân trụ. Không có luật form nào: chưa có ngưỡng lỗi được
kiểm chứng cho hai bài này trên camera 2D, nên app không trừ điểm, không nói lời sửa, không đánh rep "thiếu biên độ".

## App đo gì (mỗi rep app đếm)

| Số đo | Góc máy | Định nghĩa |
|---|---|---|
| FPPA lớn nhất, chân trái / chân phải | trước | 180° − góc hông – gối – cổ chân trên ảnh; + khi gối nằm phía trong đường hông → cổ chân (gối đổ vào trong), − khi ra ngoài; giữ dấu của giá trị lớn nhất |
| Chênh FPPA trái – phải | trước | \|FPPA trái − FPPA phải\| trong cùng rep |
| Gập gối lớn nhất | ngang | 180° − góc hông – gối – cổ chân; 0° = chân thẳng; báo chân gần camera (khớp gối thấy rõ hơn) |
| Nghiêng thân ở đáy | cả hai | góc đoạn trung điểm hông → trung điểm vai so với phương đứng, ở khung hông thấp nhất |

Điều kiện:

- FPPA **chỉ cho bài chịu lực một chân**, chỉ từ góc trước. Squat hai chân không có FPPA.
- Khung nào đùi trên ảnh ngắn hơn một nửa chiều dài đùi lúc đứng (đùi chĩa vào camera) thì bỏ FPPA của chân đó ở khung đó.
- Khớp có độ tin cậy (visibility) dưới 0,3 coi như không thấy. Số đo không có thì ghi "—", không ghi 0.
- Toạ độ được làm mượt bằng trung bình trượt ±80 ms (tương đương lọc 6 Hz cho động tác chậm), không trễ pha.

## Tổng kết hiệp trong demo web

Theo thứ tự: lời nhắc **an toàn** (vịn tường hoặc ghế; đau tăng, sưng, kẹt gối thì dừng) → bảng số đo mỗi rep và dòng
trung bình → lý do khi một số đo không có ở góc máy này → "thay đổi dưới khoảng 9° giữa các lần đo nằm trong sai số đo
(MDC 9,2°)" → số đã công bố làm bối cảnh, có trích dẫn (chỉ ở squat một chân nhìn trước) → câu miễn trừ.

Không có: nhãn "nguy cơ", chẩn đoán, lời khuyên y tế, "độ sâu đúng", ngưỡng bất đối xứng, điểm tốt/xấu theo FPPA.

## Bằng chứng

Nguồn đầy đủ trong ADR-0025 (bảng "Bằng chứng") và trong `docs/KNEE_EXERCISE.md` của athletics-tracking (D-053).

- Góc máy quyết định số đo: ước lượng tư thế đo gập gối (mặt phẳng dọc) tương quan tốt với 3D (r = 0,68–0,94) nhưng góc
  gối mặt phẳng trán thì kém (r = 0,20) ở squat một chân ([Haberkamp 2022](https://doi.org/10.2139/ssrn.4118107)).
  MediaPipe lệch tuyệt đối ~19° nhưng thay đổi trong cùng người thì khớp
  ([Asaeda 2024](https://doi.org/10.1016/j.heliyon.2024.e36338)).
- Sai số đo lặp lại FPPA 2D: SDD 7,5–8,9° ([Munro 2012](https://doi.org/10.1123/JSR.21.1.7)), MDC 9,2° ở bài bước
  xuống ngang, và FPPA không tương quan với đau hay chức năng gối
  ([Mansfield 2022](https://doi.org/10.1016/j.knee.2022.04.010)).
- Gập gối 2D khi tập sai trung bình 9,3–21,9° tuỳ model ([Rode 2025](https://doi.org/10.1038/s41598-025-22626-7));
  không có "độ sâu đúng" được kiểm chứng ([Iizuka 2026](https://doi.org/10.3389/fspor.2026.1831625)).
- Số công bố chỉ để tham khảo (squat một chân): nam tân binh, FPPA ≥ 4,81° đi kèm đau gối trước về sau
  ([Nakagawa 2020](https://doi.org/10.1016/j.ptsp.2020.05.011)); nữ không đau 8,4 ± 5,1°, đau gối trước 16,8 ± 5,4°
  ([Herrington 2014](https://doi.org/10.1016/j.knee.2013.11.011)). Mỗi nghiên cứu có cách đo riêng, nên app không so số
  của người tập với các số này.
- FPPA là góc chiếu, không đo được xoay 3D của gối ([Willson 2008](https://doi.org/10.2519/jospt.2008.2706)).

## Ghi công

- Thiết kế số đo theo repo [athletics-tracking](https://github.com/vansyson1308/athletics-tracking) (MIT, quyết định
  D-053), viết lại bằng TypeScript trong `packages/core/src/knee.ts`; ghi trong `NOTICE` và `docs/ASSET_LICENSES.md`.
- Hai clip demo của DVIDS, **public domain** (tác phẩm của nhân viên chính phủ Mỹ trong công vụ, trang ghi "PUBLIC
  DOMAIN"), của **Capt. Matthew Holfinger, U.S. Marine Corps Training and Education Command**:
  - [Dumbbell Single Leg Squat](https://www.dvidshub.net/video/548723/dumbbell-single-leg-squat) →
    `fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json` (nhìn trước);
  - [Dumbbell Single Leg Step-Down](https://www.dvidshub.net/video/551038/dumbbell-single-leg-step-down) →
    `fixtures/step-down/step-down-dvids-551038.landmarks.json` (nhìn ngang).

  Repo chỉ có toạ độ khớp (điểm mặt chi tiết = 0), không có video hay ảnh. Split `demo`: không dùng để tinh chỉnh hay
  nghiệm thu; nhãn rep do PM gắn.

## Chạy lại

```bash
# trên runner GitHub (sandbox của builder không vào được dvidshub.net): Actions → knee-demo → Run workflow
yarn tsx tools/fixtures/knee.ts fixtures/single-leg-squat/single-leg-squat-dvids-548723.landmarks.json single-leg-squat
yarn tsx tools/fixtures/knee.ts fixtures/step-down/step-down-dvids-551038.landmarks.json step-down
```

`knee.ts` in bảng số đo mỗi rep rồi vết dọc thô của trung điểm hông ở 5 Hz (để đếm rep độc lập với app).
