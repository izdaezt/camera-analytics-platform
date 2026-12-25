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

## Bổ sung 25/12/2026 (sau bàn giao v4)

| AC | Mức | Tiêu chí |
|---|---|---|
| AC73 | Must | Thêm hoặc sửa camera chọn được nhiều nhóm; bỏ tích thì gỡ khỏi nhóm; chưa có nhóm thì hộp thoại chỉ cách tạo. |
| AC74 | Must | Nút Nhân bản mở hộp thoại điền sẵn (tên "… (bản sao)", vị trí, ngưỡng, vạch, nguồn, nhóm, tốc độ). Mật khẩu để trống thì chép của camera gốc ở máy chủ, chỉ khi cùng giao thức, máy, cổng; khác thì báo lỗi. Mật khẩu không xuống trình duyệt. |
| AC75 | Must | Camera RTSP đặt được tốc độ hình trực tiếp (5-30, mặc định 25) và nhận diện (1-15, mặc định 10) trên trang Camera; đổi có hiệu lực không cần khởi động lại, không nối lại camera, không đếm lại người đang đứng. |
| AC76 | Must | Trang Giám sát phát hình liên tục của mọi camera RTSP trong nhóm qua một kết nối, kèm khung nhận diện và số khung đo được; không đăng nhập hoặc thiếu quyền thì không xem được. |
| AC77 | Must | Tốc độ đạt được: hình bằng min(cấu hình, tốc độ camera), nhận diện bằng cấu hình, khi máy đủ tài nguyên. Không đạt thì ghi số đo. |
| AC78 | Must | Người đi từ đầu đến cuối vẫn chỉ đếm 1 ở 10 khung/giây (và 5). |
| AC79 | Must | Mỗi camera có công tắc Nhận diện (mặc định bật) trong hộp thoại thêm/sửa/nhân bản; bảng Camera thấy được camera nào đang tắt. |
| AC80 | Must | RTSP tắt nhận diện: hình trực tiếp vẫn chạy; không có khung bao, không chạy model, số người hiện "-", không cộng lượt, không ghi mẫu, không cảnh báo. Trang Giám sát ghi rõ đang tắt. |
| AC81 | Must | Camera webcam tắt nhận diện: vẫn xem được hình, không gửi khung đi phân tích. |
| AC82 | Must | Bật/tắt có hiệu lực không cần khởi động lại, không nối lại camera; bật lại thì không đếm lại lượt đã cộng trước khi tắt nhiều hơn một lần cho người đang đứng đó. |
