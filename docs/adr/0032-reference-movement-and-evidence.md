# ADR-0032: Động tác mẫu dựng bằng hình học, và sổ bằng chứng cho lời dạy

- Trạng thái: **đề xuất, đã cài ở R21**, chờ PM; nội dung chuyên môn **chờ huấn luyện viên duyệt**.
- Liên quan: ADR-0014 (avatar tự vẽ), ADR-0031 (nhìn cơ).
- Code: `packages/core/src/reference/` (`movement.ts`, `check.ts`, `evidence.ts`, `lesson.ts`), `content/motion/squat.json`,
  `content/evidence/squat.json`, `content/lessons/squat.json`, `apps/web-demo/src/pages/Lesson.tsx`,
  `apps/web-demo/src/components/MovementPlayer.tsx`.

## Bối cảnh

App chưa có động tác mẫu. Thứ gần nhất là clip khớp của một bộ dữ liệu, tên "hiệp chuẩn": một người lạ tập, góc quay cố định, bàn chân bị
nhiễu. Người xem hiểu nhầm đó là cách làm đúng, và thấy bàn chân rời cẳng chân (SQ-1).

## Quyết định

1. **Dựng, không quay.** Một file nhỏ ghi: hông xuống bao nhiêu, cẳng chân nghiêng bao nhiêu, từng pha lúc nào. Bộ giải trả về hình 3D
   có xương dài không đổi và bàn chân không dời. Độ ngả thân không đặt tay: thân ngả vừa đủ để trọng tâm nằm trên bàn chân.
2. **Nói rõ là minh hoạ.** Mỗi file mang nguồn gốc và trạng thái duyệt; giao diện luôn hiện "Minh hoạ dựng bằng hình học, chưa được huấn
   luyện viên duyệt." `validate:content` không cho ghi "đã duyệt" khi thiếu tên người duyệt và ngày.
3. **Không dùng làm thước chấm.** Engine không đọc file này. Không ai bị so với hình mẫu.
4. **Ba vai hình có nhãn riêng:** "Động tác mẫu", "Chuyển động của bạn", "Phát lại". Hai clip "hiệp chuẩn" đổi tên thành "không lỗi theo
   nhãn".
5. **Sổ bằng chứng.** Mỗi câu dạy là một mã trong sổ, có cơ sở `study` (đã đọc bài báo) hay `decision` (lựa chọn của dự án). Nguồn chưa mở
   được ghi `opened: null` và **không được** chống lưng cho câu `study`. Trang học hiện cả hai loại.
6. **Câu cấm.** `checkLesson` từ chối: phần trăm, "kích hoạt cơ", hứa giảm cân, thử sức tối đa, luật "gối không được vượt mũi chân", một góc
   chung cho mọi người, và lời y tế.

## Phương án đã loại

| Phương án | Vì sao loại |
|---|---|
| Dùng clip khớp có sẵn làm mẫu | Bàn chân nhiễu, một góc quay, và là một người cụ thể chứ không phải lời dạy. |
| Nhân vật/animation tải về | Mixamo bị cấm; kho khác không rõ điều khoản. |
| Quay huấn luyện viên | Tốt hơn, nhưng cần người và sự đồng ý. Vẫn để ngỏ: định dạng file có chỗ cho `kind` khác. |
| Mô phỏng cơ xương đầy đủ | Quá nặng so với nhu cầu, và vẫn phải có người duyệt. |

## Hệ quả

- Kiểm được bằng số: xương đổi ≤ 1e-9, bàn chân dời 0, trọng tâm ở 0,45 chiều dài bàn chân, cho cả 9 tổ hợp độ rộng × góc mũi chân.
- Chuyển động đều và "sạch" hơn người thật. Đó là lý do có nhãn minh hoạ.
- Thêm bài mới cần: file chuyển động, sổ bằng chứng, bài học. Bộ giải hiện chỉ biết động tác đứng hai chân; chống đẩy và plank cần bộ
  giải khác.
