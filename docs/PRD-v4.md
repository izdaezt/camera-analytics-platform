# v4: nhóm camera, camera RTSP, màn Giám sát nhiều camera, đếm người không trùng

Quyết định của chủ dự án (2026-12-25): "một người chỉ đếm một lần" tính **trong phạm vi từng camera**, không nhận lại người giữa các camera.

| AC | Mức | Nội dung |
|---|---|---|
| AC63 | Must | Màn giám sát cũ chuyển sang `/live-demo`, tên "Demo nhận diện" (EN "Recognition demo"), tính năng và quyền `live.*` giữ nguyên |
| AC64 | Must | Ở trang Camera tạo/sửa/xoá nhóm camera, thêm/bớt camera trong nhóm; một camera thuộc được nhiều nhóm. Quyền `cameras.manage` |
| AC65 | Must | Camera có loại nguồn: Webcam (trình duyệt) hoặc RTSP (địa chỉ, user, mật khẩu). Dán `rtsp://user:pass@host/...` thì tự tách |
| AC66 | Must | Mật khẩu RTSP mã hoá khi lưu; không bao giờ trả về trình duyệt, không vào log, audit hay thông báo lỗi; sửa để trống = giữ nguyên |
| AC67 | Must | Camera RTSP được máy chủ đọc và đếm liên tục, kể cả khi không ai mở trang; hiện trạng thái (đang chạy / đang nối / lỗi), tự nối lại |
| AC68 | Must | Trang Giám sát (`/live`): chọn nhóm, hiện mọi camera đang dùng của nhóm dạng lưới, mỗi ô có hình, khung người, số người hiện tại, tổng lượt người hôm nay. Quyền `live.crowd` |
| AC69 | Must | Cạnh lưới: danh sách cảnh báo của các camera trong nhóm (đông người), số người hiện tại từng camera; số người đạt ngưỡng của camera thì cảnh báo, ô camera được tô nổi |
| AC70 | Must | Một người đi từ đầu đến cuối khung hình chỉ cộng 1 vào tổng, kể cả bị che vài giây hoặc mất phát hiện vài khung; người chỉ thoáng 1 khung không tính |
| AC71 | Should | Camera Webcam trong nhóm bật được bằng webcam của máy đang xem, đếm như trên |
| AC72 | Should | Bản Vercel: nói rõ RTSP không chạy trên serverless thay vì lỗi |

Giới hạn chấp nhận: rời khung hình lâu hơn thời gian nhớ rồi quay lại thì tính người mới; che khuất dày đặc vẫn có thể đếm trùng hoặc sót.
