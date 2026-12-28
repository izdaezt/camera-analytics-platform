# AI Camera Analytics: bàn giao (v4)

## Dùng ngay
- Mở http://localhost:3100, tài khoản `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `.env`. Nút VI/EN ở góc trên.
- Dữ liệu bạn đã nhập trước đó được giữ nguyên. Sao lưu trước nâng cấp: `docs/evidence/backup/`.

## Hướng dẫn theo việc
| Việc | Làm thế nào |
|---|---|
| Đặt máy làm cửa | Cửa → tạo hoặc chọn cửa → tạo link kích hoạt → mở link (cửa sổ ẩn danh nếu cùng máy) → cho phép camera |
| Qua cửa | Nhìn thẳng → quay đầu theo hướng dẫn → "Mời vào" hoặc "Không được vào" |
| Mời tự đăng ký | Đăng ký chờ duyệt → tạo link (kèm QR) → người được mời gửi ảnh → bạn duyệt, chọn cửa |
| Giới hạn ai vào cửa nào | Cửa: chọn "chỉ danh sách" → cấp quyền theo người hoặc phòng ban |
| Tín hiệu mở cửa | Cửa → webhook. Thử trên máy: `WEBHOOK_SECRET=<secret> node scripts/relay-demo.mjs`, URL `http://host.docker.internal:8787` |
| Chấm công | Chấm công → chọn khoảng ngày → xuất CSV (cửa nên đặt chiều VÀO hoặc RA) |
| Cảnh báo | Cảnh báo → "Đã xử lý" |
| Đăng ký bằng video | Đăng ký khuôn mặt → "Quay khuôn mặt" (nhìn thẳng, trái, phải, lên, xuống) hoặc tải file video; cần ít nhất 5 ảnh đạt (`ENROLL_MIN_PHOTOS`) |
| Đổi sang model chính xác hơn | Model → `adaface-ir101` → Tải → Kích hoạt. Ảnh đã lưu được tạo lại đặc trưng tự động; giữ trang mở đến khi còn 0 mẫu. Trong lúc đó người chưa tạo lại không vào được |
| Nhóm camera, camera RTSP | Camera → thêm camera (nguồn RTSP, user, mật khẩu) → tạo nhóm → Giám sát → chọn nhóm. Camera giả để thử: `rtsp://rtsp-demo:8554/walk`, `demo` / `demo-pass123` |
| Nhận diện bằng webcam hoặc ảnh | Demo nhận diện (`/live-demo`) |
| Nhóm camera, nhân bản camera, tốc độ hình và nhận diện, bật tắt nhận diện từng camera | Cameras (`/cameras`) |
| Đưa lên Vercel | `DEPLOY.md` |

Đăng ký mở link trên điện thoại chỉ chạy khi app có địa chỉ HTTPS (sau khi deploy); trên máy này hãy thử bằng trình duyệt của Mac.

## Đã làm được
AC01-AC72 trừ phần ghi dưới đây (xem `TEST_REPORT.md`). Nghiệm thu cuối trên database trống: 110 E2E đạt, 1 bỏ qua (chỉ chạy ở chế độ chặn). ID mọi bản ghi là UUID v7; sao lưu trước khi đổi: `docs/evidence/backup/truoc-uuid-v7.dump`.

## Chưa làm, hạn chế, rủi ro
- **AdaFace IR101 và ArcFace R50 chỉ được dùng phi thương mại.** Bán sản phẩm thì phải mua giấy phép hoặc dùng SFace.
- **Ngưỡng SFace đã siết (0,363 → 0,50):** người thật có thể bị từ chối nhiều hơn khi thiếu sáng hoặc ảnh mờ. Ngưỡng sát nút 0,05 chưa hiệu chỉnh. Một người có hai hồ sơ sẽ bị chặn ở cửa.
- Số đo độ chính xác lấy từ bộ ảnh công khai, không phải camera của bạn (`FACE-MODELS.md`). Vercel không khuyến nghị cho model lớn.
- **Đếm người** tính riêng từng camera. Video người đi bộ thật vẫn còn đếm trùng và có lúc nhận vật đứng yên là người; chưa thử camera IP thật. RTSP không chạy trên Vercel.
- Model nhận lại người (`youtureid`) ghi Apache-2.0 nhưng không công bố dữ liệu huấn luyện: hỏi pháp lý trước khi dùng thương mại.
- **Bảo mật (rà độc lập 2026-12-28, chỉ đọc mã):** không có mức Cao, trừ khi nối cửa thật (kiosk chống giả mạo còn yếu). Đừng dùng cho cửa thật hay mở ra internet trước khi xử lý các mục mức Vừa trong `SECURITY.md`.
- **Chưa thử webcam và người thật** với kiosk. Quay đầu đúng mà không qua: hạ `KIOSK_TURN_MIN` còn 0.09; vẫn trượt thì đặt `KIOSK_YAW_MIRRORED=true`.
- **Chống giả mạo:** video đúng hướng, mặt nạ, deepfake vẫn có thể qua. Model chấm ảnh giả đang chỉ ghi điểm, chưa chặn; cần hiệu chỉnh (DEPLOY.md). Luôn có khoá cơ và lối thoát hiểm riêng.
- **Vercel chưa deploy thử lần nào.** Services đang Beta; trên đó không đổi được model trong app; gói Hobby cấm dùng thương mại và hạn mức CPU chỉ đủ vài giờ giám sát mỗi tháng (ước lượng).
- Mở cửa: mới là webhook, chưa thử rơ-le thật; Vercel không gọi được thiết bị trong mạng nội bộ.
- Biển số: chưa đo ban đêm, xe chạy, chụp xéo. Model biển số mặc định cần xác nhận giấy phép.
- Dữ liệu khuôn mặt là dữ liệu nhạy cảm: cần thông báo, chính sách riêng tư, cách vào khác cho người không đồng ý.

## Đề xuất bản sau
1. Rà bảo mật v2-v4.
2. Thử người thật, hiệu chỉnh ngưỡng.
3. Deploy thử Vercel.
4. Camera IP/RTSP; thiết bị cửa tự hỏi lệnh; ca làm và nghỉ phép.

## Cập nhật 2026-12-28
- Trang Cảnh báo có thêm cảnh báo đông người. Demo nhận diện chỉ dùng camera webcam.
- Ảnh lượt người: hạn, trần số lượng và công tắc tắt lưu ở `DEPLOY.md`. Nhật ký, lịch sử gửi lệnh cửa, cảnh báo đã xử lý quá 365 ngày được xoá tự động.
- Bảo mật đã rà độc lập (đọc mã): không có mức Cao, **trừ khi nối cửa thật** (kiosk chống giả mạo còn yếu).
