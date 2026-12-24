# AI Camera Analytics: đề bài

## Nguyên văn yêu cầu
> Đây là dự án AI Camera Analytics Platform
> sẽ gồm các phần diện face nhận diện biển số nhận diện đông người , có thể đếm số ngừoi thông qua camera
> - hiện tại sẽ sử dụng camera của laptop hoặc mác để sử dụng
> - hiện tại demo sẽ chạy trên máy mac của tôi nhưung sau này sẽ deploy trên nền hệ thống lớn
> - 1 số yêu cầu nhỏ là dùng docker, postgre, có hệ thống login và phân quyền các chức năng nhận diện tôi nói, và có thể đăng ký ví dụ khuôn mặtj để cho access control và biển số xe luu trong db, có thể tải và kèm các model để nhận diện. sử dụng giao diện đashboard mới nhất, các stack cũng sẽ là mới và thịnh hành nhất.

## Mục tiêu kinh doanh
Đơn vị quản lý toà nhà, bãi xe, cửa hàng cần một màn hình duy nhất để biết ai vào, xe nào vào, đang đông bao nhiêu người.

## Phạm vi bản đầu (MVP)
- Giám sát trực tiếp bằng webcam (hoặc tải ảnh lên): khuôn mặt, biển số, đếm người, cảnh báo đông, đếm vào/ra qua vạch.
- Đăng ký khuôn mặt và biển số, quyết định cho phép / từ chối, nhật ký sự kiện.
- Đăng nhập, vai trò tuỳ chỉnh theo từng chức năng nhận diện.
- Quản lý model: tải, chọn model đang dùng, tải lên model riêng, xoá.
- Dashboard thống kê. Chạy bằng Docker Compose, PostgreSQL.

## Không làm trong bản này
- Camera IP/RTSP, nhiều máy xử lý, GPU server (đã chừa chỗ: AI là dịch vụ riêng).
- Mở cửa/barie thật (chỉ ghi quyết định).
- Chống giả mạo khuôn mặt (liveness): ảnh in có thể qua mặt, không dùng làm khoá cửa duy nhất.
- Nhiều tổ chức thuê chung, huấn luyện model.

## Ràng buộc
Giao diện tiếng Việt. Demo trên macOS Apple Silicon (16 GB), AI chạy CPU trong Docker.
Khuôn mặt là dữ liệu cá nhân nhạy cảm (Luật Bảo vệ dữ liệu cá nhân): phải ghi nhận đồng ý, xoá được.
