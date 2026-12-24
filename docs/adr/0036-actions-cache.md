# ADR-0036: Cache của GitHub Actions: một AVD dùng chung, bộ clip không bị đẩy ra

- Trạng thái: **đề xuất, đã cài ở R23**, chờ PM.
- Liên quan: ADR-0005 (phòng thử thiết bị), `docs/TESTING.md`, luật vàng 3 (video không bao giờ thành artifact).
- Code: `.github/actions/{avd,restore-clips}/action.yml`, `.github/workflows/{device,cache-cleanup}.yml`,
  `tools/device/{cacheLib,caches}.ts`.

## Bối cảnh

GitHub giữ tối đa 10 GB cache cho mỗi repo và xoá mục lâu chưa dùng nhất khi vượt. Ngày 22 và 23/12/2026 bộ clip bị xoá giữa lúc các shard
còn cần, làm `main` đỏ với lỗi chung chung "cache not found".

Số đo ngày 23/12/2026 (dung lượng nén, MB) của một lần chạy Device + CI đầy đủ trước khi sửa:

| Cache | MB | Ghi chú |
|---|---:|---|
| 3 AVD kèm ảnh chụp RAM (`screens`, `measure`, `replay`) | 3109 + 2987 + 3100 | mỗi AVD còn chứa dữ liệu các lần chạy thử để lại |
| Bộ clip đã cắt | 2154 | thứ không được mất: cắt lại mất khoảng 2 giờ |
| Gradle, hai job hai khoá | 1439 + 1440 | gần như trùng nhau |
| Yarn Linux, Yarn macOS | 604 + 610 | |
| Còn lại (Pods, ảnh công cụ cắt, turbo, mô hình) | khoảng 540 | turbo thêm một mục mỗi commit |
| **Cộng** | **khoảng 16 000** | gấp rưỡi hạn mức |

Cache lại chia theo ref: cache của một PR chỉ PR đó đọc được, nên mỗi PR nhân đôi số trên, và cache của PR đã đóng chỉ chiếm chỗ.

## Quyết định

1. **Một AVD dùng chung** cho mọi job emulator, lưu sau lần khởi động đầu, **không** kèm ảnh chụp RAM: khoảng 1,1 GB thay cho 9,2 GB.
   Mỗi job tự chụp lại với màn hình và camera của mình, thêm khoảng 2 phút (gồm 40 giây chờ màn hình chính của Android lắng xuống rồi mới chụp). Job `avd` tạo nó trước để ba job không cùng tạo một lúc.
2. **Một cache Gradle**, do một job lưu; job kia chỉ đọc.
3. **Dọn theo sáu loại, và chỉ sáu loại đó:** cache của PR đã đóng; bộ clip dở khi đã có bộ đủ hoặc bản dở mới hơn; bản trùng của cùng một bộ
   clip ở ref khác (`main` được giữ); bản trùng mà một lượt chạy tay để lại dưới tên nhánh khi `main` hoặc một PR đã có cùng khoá. PR không đọc được
   cache của nhánh mình, nên bản đó chỉ chiếm chỗ: một lượt CI chạy tay ngày 23/12/2026 thêm 2,8 GB;
   cache turbo cũ của cùng một ref, vì bản mới đã chứa bản cũ (33, 67, 101, 134 MB nối nhau trên PR 25); `node_modules` của máy macOS (mục 6). Trừ loại đầu, không đụng
   ref đang có workflow khác chạy. Dọn khi PR đóng, ở đầu và ở cuối mỗi lần chạy Device.
4. **In bảng cache** vào job summary của mỗi lần chạy Device (job `caches`): khoá, ref, dung lượng, lần truy cập cuối, tổng, so với đích 8 GB.
5. **Shard không thấy bộ clip thì nói đúng việc cần làm:** "Bộ clip … đã bị xoá khỏi cache của GitHub, cần chạy lại toàn bộ workflow".
   Shard **không** tự cắt lại: 16 shard sẽ cùng tải một nguồn, trái luật "một nguồn một lần, cách nhau ≥ 30 giây". Chạy lại toàn bộ thì job
   `replay-clips` tự cắt lại; bộ dở được lưu theo từng nguồn nên không phải tải lại từ đầu.
6. **Không cache `node_modules` trên macOS.** Nó chiếm 640 MB cho đúng một job (`build-ios`) để đỡ 1–3 phút trong hơn 40 phút của job, và mỗi loại chip cần một bản riêng vì trong đó có
   chương trình biên dịch sẵn. Job đó chạy `yarn install` mỗi lần, qua `retry.sh`.

## Phương án đã loại

| Phương án | Vì sao |
|---|---|
| Đưa clip thành artifact | trái luật vàng 3 và `docs/TESTING.md` |
| Giữ 3 AVD, nén mạnh hơn | dữ liệu người dùng của Android được mã hoá nên không nén được: 1736 MB trong 3109 MB |
| Giữ ảnh chụp RAM trong một AVD (1958 MB, khởi động 15 giây) | ảnh chụp chỉ nạp được đúng cỡ màn và camera lúc chụp, nên vẫn cần ba bản |
| AVD không mã hoá | thử hai cách, không cách nào khởi động xong |

## Hệ quả

- Bản sao đầu tiên trên `main` sau khi gộp phải cắt lại bộ clip một lần (khoảng 2 giờ), vì cache của PR không đọc được từ `main`.
- `holdout.yml` vẫn dùng khoá AVD cũ; builder không sửa và không chạy tệp đó. Lần chạy sau của PM sẽ tự tạo AVD của nó.
- Thêm cache mới phải cộng vào bảng trên. Test `workflows.test.ts` giữ các luật 1, 2 và "clip không thành artifact".
