# AI Camera Analytics: kết quả test

Môi trường: Docker trên macOS, http://localhost:3100, Chromium (Playwright). Ngày 2026-12-24. Dự án chưa có git nên không có mã commit.

**Kết luận:** 19/19 AC đạt. Không có lỗi Chặn hay Nặng. Còn 2 lỗi Nhẹ. `verify.py` hiện đỏ ở bước E2E (35 đạt, 1 lỗi) do test giữ lại Bug 1; các bước khác đạt.
Log: `docs/evidence/verify-20261224-212803.log` (lần trước khi thêm test QA, toàn bộ PASS: `verify-20261224-211925.log`).

| AC | Case | Loại (thường / biên / quyền) | Kết quả PASS / FAIL / BLOCKED | Bằng chứng (test, ảnh) |
|----|------|------------------------------|-------------------------------|------------------------|
| AC01 | Đăng nhập đúng; tài khoản khoá; đang mở phiên bị khoá; đăng xuất rồi dùng lại cookie cũ | thường, quyền | PASS | access.spec AC01, qa-access 'quyền lẻ', smoke. Xem Bug 2 (email hoa/thường) |
| AC02 | Menu, URL, API; gọi lại server action bằng Xem báo cáo / Vận hành / chưa đăng nhập; vai 1 quyền gửi feature khác | quyền | PASS | access.spec AC02, qa-access AC02 (có đối chứng admin gửi lại thì tạo được) |
| AC03 | Vai mới, đổi quyền có hiệu lực ngay | quyền | PASS | access.spec AC03, qa-access |
| AC04 | Liệt kê, giấy phép, dung lượng, tải, kích hoạt, xoá | thường | PASS | models.spec AC04 (không khẳng định riêng thanh tiến trình) |
| AC05 | ONNX hợp lệ (bản sao YuNet, SFace): tải lên, dùng, xoá; sai tác vụ x4, file cụt, sai đuôi, task lạ; đổi model nhúng thì cảnh báo | thường, biên | PASS | qa-models, models.spec AC05 |
| AC06 | 1 mặt + đồng ý; 0 / nhiều mặt; thiếu đồng ý; trùng mã; ngày đảo ngược | biên | PASS | faces.spec AC06, qa-access 'nhập sai' |
| AC07 | Nhận ra đúng người; người lạ | thường | PASS | faces.spec AC07 |
| AC08 | Khoá; hết hạn; đến hết hôm nay; chưa đến ngày; trong/ngoài giờ; khung qua nửa đêm (trong/ngoài) | biên | PASS | faces.spec, qa-rules AC08 |
| AC09 | Xoá người: ảnh 404, không nhận ra nữa | thường | PASS | faces.spec AC09 (nhãn tên trong nhật ký sự kiện còn giữ) |
| AC10 | Chuẩn hoá, trùng, ký tự lạ, quá ngắn/dài | biên | PASS | plates.spec AC10, qa-rules AC11 |
| AC11 | Cho phép, khoá, lạ, hết hạn hôm qua / còn hạn hôm nay | biên | PASS | plates.spec, qa-rules |
| AC12 | people.jpg đếm đúng 7; ngưỡng = 7 cảnh báo, 8 không; 3 khung đồng thời ghi 1 | biên | PASS | live.spec AC12, qa-ai AC12 |
| AC13 | Người dịch chuyển trái->phải vào=1, phải->trái ra=1; lắc trên vạch không đếm; không vạch không đếm; ghi sự kiện LINE | biên | PASS | qa-ai AC13 (khung ghép, 1 người; chưa thử người thật/nhiều người cắt nhau) |
| AC14 | Ảnh nhỏ; 5 khung đồng thời ghi 1; sau 31 giây ghi lại | biên | PASS | qa-ai AC14, faces.spec |
| AC15 | Lọc loại/quyết định/camera/ngày, phân trang; tham số sai dạng | biên | PASS (có Bug 1 Nhẹ) | reports.spec AC15; qa-access AC15/AC19 đang FAIL vì Bug 1 |
| AC16 | Số liệu, biểu đồ, sự kiện mới, trạng thái AI | thường | PASS | reports.spec AC16, ảnh chụp (chưa thử trạng thái AI mất kết nối) |
| AC17 | Thêm/sửa/xoá; ngưỡng 0, âm, lẻ, quá lớn; vạch ngoài 0..1; camera tắt; bấm đúp | biên | PASS | live.spec AC17, qa-access, qa-ai AC18 |
| AC18 | Tải ảnh; không phải ảnh, GIF, cụt, >8MB, 64 MP, 1x1, sai Origin, camera tắt/không tồn tại | biên | PASS | live.spec AC18, qa-ai AC18 |
| AC19 | CSV theo bộ lọc; chặn công thức; không quyền 403 | biên, quyền | PASS (có Bug 1 Nhẹ) | reports.spec AC19, qa-access |

## Giao diện
Chụp mọi màn và hộp thoại ở 1440px và 375px, sáng và tối: không tràn ngang trang, không lỗi console (trừ 404 cố ý ở URL không tồn tại). Log container ai không có lỗi; log web chỉ có lỗi của Bug 1 và hai cảnh báo "đọc ảnh" do test gửi ảnh hỏng.

## Ghi chú, không tính là lỗi
- Xoá camera thì sự kiện cũ hiện camera "-" (mất nguồn gốc trong nhật ký). PM quyết định có cần giữ tên.
- Màn Giám sát nhiều mặt (nhất là 375px): nhãn khung đè nhau.
- Bảng sự kiện, camera, người dùng ở 375px phải cuộn ngang trong bảng mới thấy cột cuối.
- Người mẫu trong dữ liệu demo có 0 ảnh mẫu nên không nhận diện được.
- E2E chạy trên chính database đang demo: còn lại sự kiện test và biển số 51G12345, 59X123456. Nên tạo lại database trước khi bàn giao. `access.spec` trước đây để lại tài khoản đang hoạt động với mật khẩu ghi trong mã test; đã thêm bước dọn.

## Chưa test và lý do
- Webcam thật và người thật trước camera (chỉ dùng camera giả của Chromium và ảnh tĩnh).
- AI service ngừng hẳn (không dừng container vì agent Security đang gọi app cùng lúc); mới giả lập phản hồi 503 ở màn Giám sát và kiểm thông báo, chưa đưa vào E2E.
- Dọn sự kiện quá `EVENT_RETENTION_DAYS`; file model > 500 MB; database trống (`--fresh`); Safari.

## Retest sau sửa (2026-12-24)
`verify.py --fresh`: kiểm kiểu, unit, build, chạy, health, E2E 36/36 đều PASS. pytest AI service 28/28.
Bug 1 (tham số URL) đạt nhờ E2E của QA. Bug 2 (email hoa/thường) đã sửa trong code.
