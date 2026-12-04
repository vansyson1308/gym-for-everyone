# SPEC — Gym for Everyone (v1)

Trạng thái: bản 1.0 do PM soạn ngày 04/12/2026. Mọi thay đổi quyết định phải có ADR trong `docs/adr/`.

## 1. Tầm nhìn

Một PT online trong túi áo: miễn phí, mã nguồn mở, ai cũng dùng được. Đối tượng chính là dân văn phòng muốn tập
tại nhà, ngại ra phòng gym hoặc không muốn trả tiền thuê huấn luyện viên. Người dùng chỉ cần điện thoại, một khoảng
sàn nhỏ, có thể thêm ghế, tường, chai nước.

Ba cảm giác app phải mang lại:

1. **Có người thật đang kèm mình.** HLV ảo nói tiếng Việt tự nhiên, phản ứng đúng lúc, không lặp lại máy móc, có tính cách và ký ức.
2. **Mình biết rõ mình tập thế nào.** Số liệu cụ thể: rep hợp lệ, điểm form, biên độ, nhịp, thời gian giữ, độ cân đối trái/phải.
3. **Mình tập đúng và an toàn.** Avatar mô phỏng động tác chuẩn, chỉ rõ nhóm cơ; lỗi form được nhắc ngay, lời nhắc an toàn luôn ưu tiên.

## 2. Nguyên tắc sản phẩm

- **Offline-first:** toàn bộ buổi tập chạy không cần mạng. Mạng chỉ dùng để tải thêm voice pack (tuỳ chọn).
- **Riêng tư tuyệt đối:** frame camera không rời máy; dữ liệu tập lưu cục bộ; có xuất và xoá dữ liệu; không tài khoản trong v1.
- **Đo được mới nói:** không hiển thị con số mà hệ thống chưa đo được tin cậy. Khi tầm nhìn camera kém, nói rõ thay vì đoán.
- **Cân bằng:** v1 có 32 bài — đủ phong phú, không gây ngợp.

## 3. Phạm vi v1

| Nhóm | Tính năng |
|---|---|
| Theo dõi tập | Camera trước/sau, khung xương Skia, đếm rep, giữ tư thế (plank, wall sit…), cổng tư thế ("vào vị trí đã"), hướng dẫn đặt điện thoại và kiểm tra khung hình, hiệu chỉnh theo dáng của chính người dùng |
| Đo lường | Mục 6 bên dưới |
| HLV ảo (Coach Brain) | Hệ thoại động kiểu NPC (mục 8), 3 persona, tương tác bằng cử chỉ, giọng VieNeu đóng gói sẵn |
| Virtual body | Avatar tự vẽ, chuyển động trích từ video công khai có license, xoay 360°, tô nhóm cơ, xem chậm |
| Giáo án | Onboarding (mục tiêu, trình độ, thời gian, dụng cụ, vùng đau cần tránh), sàng lọc sức khoẻ, sinh lịch tập theo tuần, buổi "giải lao văn phòng" 3–5 phút có nhắc giờ |
| Theo dõi tiến bộ | Lịch sử, biểu đồ, kỷ lục cá nhân, chuỗi ngày tập, vòng tiến độ tuần theo khuyến nghị WHO, bản đồ cơ đã tập trong tuần |
| Cài đặt | Chọn HLV, âm lượng giọng/hiệu ứng, rung, ngôn ngữ, đơn vị, xuất/xoá dữ liệu |

## 4. Kiến trúc

```
Camera (VisionCamera v5)
  └─ Native pose: Apple Vision (iOS) / ML Kit Pose (Android)  →  chỉ xuất landmark (chuẩn 33 điểm MediaPipe)
       └─ TS core (thuần TypeScript, chạy trong worklet hoặc JS thread)
            ├─ chuẩn hoá & làm mượt (One Euro filter), kiểm tra visibility
            ├─ máy trạng thái rep / hold, cổng tư thế, hiệu chỉnh
            ├─ luật form → lỗi + mức độ
            ├─ metrics (mục 6), nhận cử chỉ (giơ tay)
            └─ phát sự kiện (REP_DONE, FORM_FAULT, HOLD_BREAK, GESTURE…)
                 └─ Session engine (khởi động → hiệp → nghỉ → giãn cơ → tổng kết)
                      ├─ Coach Brain (luật thoại + đạo diễn nhịp + ký ức) → Audio engine (clip VieNeu, ghép slot, rung)
                      ├─ UI (React Native + Skia + Reanimated)
                      └─ Storage cục bộ (SQLite hoặc MMKV — chốt bằng ADR)
Virtual body renderer (Skia, 2.5D) ← motion clip JSON (trích offline từ video có license)
```

Thay đổi so với thư viện gốc: logic đếm rep/luật form hiện đang viết hai lần trong Swift và Kotlin. Ở M1 chuyển
toàn bộ logic này sang TS core; native giữ phần phát hiện tư thế và trả landmark. Lý do: một nguồn sự thật cho hai
nền tảng, test được trên Node bằng dữ liệu fixture, và cùng dữ liệu đó dùng được cho Coach Brain.

Bố cục repo mục tiêu (chốt ở M0 bằng ADR, tránh xáo trộn không cần thiết):

```
/            thư viện native pose (giữ nguyên tên package ở v1)
/example     → đổi thành app thật (tên thư mục chốt ở M0)
/packages/core        TS core thuần: pose math, exercise engine, metrics, gesture
/packages/coach       Coach Brain: luật thoại, đạo diễn, ký ức (thuần TS)
/content/exercises    JSON định nghĩa bài tập
/content/coach        câu thoại theo persona (YAML/JSON)
/content/motion       motion clip cho avatar
/tools/fixtures       pipeline tải video có license → landmark JSON → ground truth
/tools/voice          pipeline VieNeu → voice pack
/tools/motion         pipeline landmark 3D → motion clip
/fixtures             landmark JSON + nhãn (không có video)
```

## 5. Hợp đồng dữ liệu (tóm tắt)

```ts
// Landmark theo chỉ số MediaPipe Pose (0..32). Apple Vision có 19 khớp → map sang chỉ số tương ứng, khớp thiếu có v = 0.
type Landmark = { x: number; y: number; z?: number; v: number }; // x,y chuẩn hoá [0..1] theo ảnh; v = visibility 0..1
type PoseFrame = {
  t: number;                 // ms
  lm: Landmark[];            // độ dài 33
  world?: { x: number; y: number; z: number }[]; // mét, gốc tại hông (nếu có)
  src: 'mlkit' | 'apple-vision' | 'mediapipe';
  width: number; height: number; mirrored: boolean;
};
```

`ExerciseDef` (JSON trong `content/exercises/`, có JSON Schema và `yarn validate:content`):
`id`, `name {vi,en}`, `category`, `level`, `equipment[]`, `muscles {primary[], secondary[]}`, `mode: rep|hold`,
`camera {view: side|front, distanceM, phoneHeight: floor|waist, orientation}`, `postureGate`, `angles[]`, `phases[]`,
`repSequence`, `formRules[]` (id, severity `info|warn|danger`, loại điều kiện, tham số, `cueConcept`), `rom`, `tempo`,
`defaults {sets, reps | holdSec, restSec}`, `progressions {easier, harder}`, `avoidIf[]` (vùng đau/chống chỉ định),
`references[]` (nguồn uy tín), `demoClip`, `requiresLandmarks[]`.

Loại điều kiện luật form tối thiểu: `angleRange`, `lineDeviation` (độ thẳng vai–hông–mắt cá), `relativeOffset`
(vd. gối so với mũi chân), `symmetryDiff`, `velocity`, `landmarkMissing`.

## 6. Chỉ số đo

| Chỉ số | Định nghĩa |
|---|---|
| Rep hợp lệ / thiếu biên độ / bị loại | rep đủ chu kỳ pha + đạt ROM tối thiểu + không có lỗi `danger` |
| Điểm form mỗi rep (0–100) | 100 trừ phạt theo lỗi (trọng số theo severity) và theo phần ROM còn thiếu |
| Biên độ (ROM) | góc khớp chính đạt được so với mục tiêu, % |
| Nhịp (tempo) | thời gian pha hạ / đẩy / dừng (s); cảnh báo khi quá nhanh |
| Thời gian chịu tải (TUT) | tổng thời gian trong pha có tải của hiệp |
| Hold | thời gian giữ hợp lệ, số lần vỡ tư thế, độ ổn định (dao động chuẩn hoá của hông/vai) |
| Cân đối trái/phải | chênh lệch ROM và tempo giữa hai bên, % |
| Mệt mỏi ước tính | tempo chậm dần + điểm form giảm dần trong hiệp |
| Năng lượng ước tính | MET (Compendium of Physical Activities 2024) × cân nặng × thời gian; ghi rõ là ước tính |
| Độ giống mẫu (M4) | DTW giữa đường cong góc khớp của người tập và motion clip chuẩn |
| Tuần | số ngày tập tăng cơ (mục tiêu ≥ 2), phút vận động so với 150 phút (WHO 2020), bản đồ cơ đã tập |

## 7. Thư viện bài tập

32 bài v1 — xem `docs/EXERCISE_CATALOG.md`. Mỗi bài phải có ít nhất một nguồn tham khảo uy tín (ACE Exercise Library,
NHS, ACSM, NSCA, tạp chí khoa học có bình duyệt). Không dùng blog/nguồn không chính thống làm căn cứ luật form.

## 8. Coach Brain — HLV ảo kiểu NPC

Xem `docs/COACH_BRAIN.md`. Tóm tắt: hệ thoại dựa trên luật và "dữ kiện thế giới" theo mô hình dynamic dialog của
Valve (Left 4 Dead), cộng một "đạo diễn" điều nhịp và tung sự kiện bất ngờ, cộng ký ức giữa các buổi. Ba persona hư
cấu, mỗi persona có giọng VieNeu riêng, tính cách riêng và mạch truyện riêng mở dần theo số buổi tập. Người tập trả
lời bằng cử chỉ (giơ tay) hoặc chạm màn hình.

## 9. Giọng nói

Xem `docs/VOICE_PIPELINE.md`. VieNeu-TTS chạy offline trên máy tính để sinh sẵn kho câu thoại thành clip âm thanh,
đóng gói vào app (pack lõi) và tải thêm (pack persona). Trên điện thoại: phát clip, ghép slot cho số liệu; thiếu clip
mới dùng TTS hệ thống. Tuỳ chọn v2: "giọng trực tiếp" qua server VieNeu tự host.

## 10. Virtual body

Xem `docs/VIRTUAL_BODY.md`. Avatar 2.5D tự vẽ bằng Skia, điều khiển bởi motion clip trích từ video công khai có
license (MediaPipe world landmarks → làm mượt → chuẩn hoá xương). Không dùng file Mixamo; không có mặt người thật.

## 11. Giáo án và an toàn

- Onboarding: mục tiêu (khoẻ hơn / giảm mỡ / bớt đau mỏi văn phòng / săn chắc), trình độ, thời gian mỗi buổi (7/15/25 phút), số buổi/tuần, dụng cụ (không / ghế / tường / chai nước), vùng cần tránh (lưng dưới, gối, vai, cổ tay).
- Sàng lọc sức khoẻ trước khi tập: bộ câu hỏi kiểu PAR-Q+. Chỉ dùng nguyên văn PAR-Q+ nếu điều khoản cho phép; nếu không, tự soạn câu hỏi tương đương. Có câu trả lời "có" → khuyên hỏi ý kiến bác sĩ, vẫn cho chọn giáo án nhẹ.
- Sinh giáo án bằng luật: đáp ứng WHO 2020 (≥ 2 ngày tăng cơ/tuần, hướng tới 150–300 phút vận động vừa), cấu trúc khởi động → bài chính → giãn cơ, lũy tiến 5–10%/tuần khi điểm form trung bình ≥ 80, giảm tải khi điểm form < 60 hoặc báo đau.
- Buổi giải lao văn phòng: 3–5 phút, đứng tại chỗ, nhắc theo lịch người dùng đặt (notification cục bộ).
- Nút "Tôi thấy đau" luôn hiện trong buổi tập → dừng bài, câu thoại an toàn, đề xuất bài thay thế nhẹ hơn.

## 12. Nền tảng và build

- **Android trước.** Build APK qua CI (GitHub Actions), anh Sơn cài lên điện thoại thật để nghiệm thu.
- **iOS:** từ M0 có job CI build bản iOS Simulator trên macOS runner (miễn phí cho repo public) làm cổng kiểm tra biên dịch. Không có Mac/iPhone nên chưa thử máy thật; về sau dùng EAS Build/EAS Simulator hoặc thiết bị thật (ADR khi tới lúc). Logic dùng chung trong TS core giúp hai nền tảng nhất quán.
- React Native 0.85, VisionCamera v5, Nitro Modules, Skia, Reanimated 4 (theo app mẫu hiện có).

## 13. Chất lượng và đánh giá

- **Fixture pipeline** (giống cách làm ở athletics-tracking): tải video công khai có license → MediaPipe Pose Landmarker (cùng họ BlazePose với ML Kit, 33 điểm) → landmark JSON + nhãn ground truth (số rep, khoảng thời gian, lỗi form) → test hồi quy TS core trên Node. Video không commit; manifest ghi URL, license, hash.
- **Mô phỏng buổi tập không đầu (headless):** phát lại fixture qua session engine + Coach Brain, xuất transcript thoại có timestamp. QC đọc transcript để đánh giá độ "sống" của HLV.
- Ngưỡng nghiệm thu từng milestone nằm trong `docs/MILESTONES.md`.

## 14. Ngoài phạm vi v1

Tài khoản/đồng bộ đám mây, mạng xã hội, dinh dưỡng, LLM chạy trong app, nhận lệnh bằng giọng nói (để v2), 3D thật
bằng engine 3D (để v2), đồng hồ thông minh/nhịp tim, bài có tạ nặng hoặc máy tập.

## 15. Học từ các repo tham khảo

Xem `docs/LEARNED_FROM_REFERENCES.md`: cái hay thì chuyển hoá cho mô hình của mình, cái dở thì bỏ.
