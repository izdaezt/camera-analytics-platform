# AI Camera Analytics: bàn giao

## Dùng ngay
- Mở http://localhost:3100
- Tài khoản: `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong file `.env` ở thư mục dự án.
- Dữ liệu mẫu: 2 camera, 3 người (chưa có ảnh khuôn mặt), 3 xe, lịch sử 7 ngày giả lập cho biểu đồ.

## Hướng dẫn theo việc
| Việc | Làm thế nào |
|---|---|
| Đăng ký khuôn mặt | Khuôn mặt → thêm người → chụp webcam hoặc tải ảnh (mỗi ảnh đúng 1 mặt) → tick đồng ý → Lưu |
| Đăng ký biển số | Biển số → thêm → nhập biển, chủ xe, Cho phép hoặc Chặn |
| Giám sát | Giám sát → chọn điểm và thiết bị → bật chức năng → Bật webcam (trình duyệt hỏi quyền camera, chọn Cho phép) |
| Thử biển số | Mở ảnh xe trên điện thoại đưa trước webcam, hoặc "Tải ảnh để nhận diện" |
| Đếm vào/ra | Camera → đặt vị trí vạch (0..1) → đi ngang qua khung hình: trái sang phải là "vào" |
| Phân quyền | Vai trò → tạo vai, tick quyền → Người dùng → gán vai |
| Model | Model → Tải về → chọn dùng, hoặc tải lên file ONNX cùng định dạng |

## Đã làm được
AC01-AC19 đạt (xem `TEST_REPORT.md`). Nghiệm thu cuối trên database trống: 36/36 E2E, 28/28 test AI service.

## Chưa làm, hạn chế, rủi ro
- **Chưa thử với webcam thật và người thật** (test dùng ảnh tĩnh và camera giả của trình duyệt). Cần bạn thử.
- **Không chống giả mạo:** ảnh in hoặc ảnh trên điện thoại qua được nhận diện mặt. Không dùng làm khoá cửa duy nhất.
- Biển số: tốt với ảnh rõ, gần. Chưa đo ban đêm, xe đang chạy, chụp xéo, biển nhỏ ở xa; biển có chữ Đ (MĐ) đọc sai.
- Đếm người: người bị che một phần có thể làm đếm vào/ra lệch.
- Chưa hỗ trợ camera IP/RTSP, chưa điều khiển cửa/barie, chỉ một đơn vị.
- **Giấy phép model biển số mặc định** (YOLOv9, huấn luyện bằng mã GPL-3.0): cần luật sư xác nhận trước khi bán. Phương án thay: chọn LPD-YuNet (Apache-2.0) ở trang Model, độ chính xác thấp hơn (89% so với 99% với biển một dòng, ảnh tổng hợp).
- Pháp lý dữ liệu khuôn mặt: mới có ô đồng ý. Cần thông báo tại nơi đặt camera và chính sách riêng tư trước khi dùng thật.
- Bảo mật còn lại (không mức Cao): xem `SECURITY.md`, gồm khoá đăng nhập theo email không theo IP (S2), server action nhận tới 30 MB trước khi kiểm đăng nhập (S4), cấu hình khi deploy (S14).

## Đề xuất bản sau
1. Camera IP (RTSP) với worker chạy nền, không cần mở trình duyệt.
2. Liveness chống giả mạo khuôn mặt.
3. Chạy AI trên GPU, tinh chỉnh model biển số Việt Nam.
4. Cảnh báo qua Telegram/email/webhook, điều khiển cửa.
