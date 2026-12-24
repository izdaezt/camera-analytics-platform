# AI Camera Analytics: thiết kế giao diện

## Sơ đồ màn hình
| Màn hình | Đường dẫn | Quyền | AC | Thành phần chính |
|---|---|---|---|---|
| Đăng nhập | /login | công khai | 01 | form |
| Dashboard | / | dashboard.view | 16 | 4 thẻ số, biểu đồ theo giờ và 7 ngày, người theo thời gian, sự kiện mới, trạng thái AI |
| Giám sát | /live | live.face / live.plate / live.crowd | 07,08,11-14,18 | video + overlay, chọn camera và thiết bị, bật từng chức năng (chỉ chức năng có quyền), bảng kết quả bên phải, số người lớn, vạch đếm, tải ảnh |
| Khuôn mặt | /people, /people/[id] | faces.view / faces.manage | 06,09 | bảng + tìm, form, chụp webcam / tải ảnh, ảnh mẫu |
| Biển số | /vehicles | plates.view / plates.manage | 10 | bảng + tìm, form |
| Sự kiện | /events | events.view | 15,19 | bộ lọc, bảng có ảnh nhỏ, phân trang, CSV |
| Camera | /cameras | cameras.manage | 17 | bảng + form |
| Model | /models | models.manage | 04,05 | thẻ theo tác vụ, tải, tiến trình, kích hoạt, tải lên |
| Người dùng | /users | users.manage | 03 | bảng + form |
| Vai trò | /roles | users.manage | 03 | ma trận quyền |

Nút thao tác ghi chỉ hiện khi có quyền `*.manage`.

## Phong cách
shadcn/ui + Tailwind 4 + lucide-react + Recharts. Sidebar thu gọn được (ngăn kéo ở 375px), thanh trên có người dùng và nút sáng/tối; mặc định tối kiểu phòng điều khiển. Một màu chính (xanh cyan/indigo), trạng thái: Cho phép xanh lá, Từ chối đỏ, Không xác định vàng, luôn kèm chữ và icon.

## Trạng thái bắt buộc ở mỗi màn
Đang tải, trống (kèm việc làm tiếp), lỗi, thành công, không đủ quyền. Dùng được ở 375px và 1440px.
Giám sát: chưa cấp quyền camera, không có camera, dịch vụ AI chưa sẵn sàng, model chưa cài (link sang Model).
