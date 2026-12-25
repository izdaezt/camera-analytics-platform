# AI Camera Analytics: yêu cầu

## Người dùng và quyền
Quyền theo chức năng, gán cho vai trò; admin tạo/sửa vai trò. Danh sách quyền: `src/lib/permissions.ts`.

| Vai mặc định | Làm được | Không được |
|---|---|---|
| Quản trị (ADMIN) | tất cả | xoá/khoá chính mình |
| Vận hành (OPERATOR) | dashboard, giám sát 3 chức năng, đăng ký mặt và biển số, sự kiện | người dùng, vai trò, model, camera |
| Xem báo cáo (VIEWER) | dashboard, sự kiện | giám sát, đăng ký, cấu hình |

## Luồng chính
1. Admin đăng nhập, tải model (nếu chưa có).
2. Đăng ký người (ảnh chụp từ webcam hoặc tải lên, có đồng ý) và biển số.
3. Mở Giám sát, chọn camera và chức năng, bật webcam: thấy khung nhận diện, tên/biển số, cho phép hay từ chối, số người.
4. Xem lại ở Sự kiện và Dashboard.

## Tính năng và tiêu chí nghiệm thu
| AC | Ưu tiên | Khi ... thì ... |
|----|---|---|
| AC01 | Must | đăng nhập đúng thì vào dashboard; tài khoản bị khoá thì không vào được |
| AC02 | Must | vai thiếu quyền thì không thấy menu và gõ URL / gọi API đều bị chặn ở server |
| AC03 | Must | admin tạo vai trò với quyền chọn lọc, tạo người dùng gán vai đó thì quyền có hiệu lực ngay |
| AC04 | Must | trang Model liệt kê model kèm giấy phép, dung lượng; bấm tải thì có tiến trình rồi "đã cài"; chọn được model đang dùng; xoá được model không dùng |
| AC05 | Should | tải lên file ONNX của mình cho một tác vụ thì xuất hiện trong danh sách; file sai thì báo lỗi |
| AC06 | Must | đăng ký người với ảnh có đúng 1 khuôn mặt và tick đồng ý thì lưu; 0 hoặc nhiều mặt, thiếu đồng ý, trùng mã thì báo lỗi |
| AC07 | Must | khuôn mặt đã đăng ký đứng trước camera thì hiện tên và "Cho phép"; người lạ hiện "Không xác định" |
| AC08 | Must | người bị khoá, hết hạn hoặc ngoài giờ cho phép thì "Từ chối" |
| AC09 | Must | xoá người thì ảnh và vector khuôn mặt bị xoá hẳn |
| AC10 | Must | đăng ký biển số (chuẩn hoá: bỏ dấu cách, chấm, gạch, chữ hoa); trùng thì báo lỗi |
| AC11 | Must | biển số đã đăng ký xuất hiện thì hiện chủ xe và Cho phép/Từ chối; biển lạ "Không xác định" |
| AC12 | Must | bật đếm người thì hiện số người hiện tại; vượt ngưỡng camera thì cảnh báo và ghi sự kiện |
| AC13 | Should | người đi qua vạch thì tăng số vào hoặc ra |
| AC14 | Must | mỗi nhận diện ghi sự kiện (giờ, camera, loại, quyết định, ảnh nhỏ); cùng đối tượng trong 30 giây không ghi lặp |
| AC15 | Must | trang Sự kiện lọc theo loại, quyết định, camera, ngày; phân trang |
| AC16 | Must | dashboard có số liệu hôm nay, biểu đồ theo giờ/ngày, sự kiện mới nhất, trạng thái AI |
| AC17 | Must | quản lý camera/điểm giám sát: tên, vị trí, ngưỡng đông, vạch đếm, chọn thiết bị webcam khi giám sát |
| AC18 | Must | không có webcam hoặc muốn thử thì tải ảnh lên ở màn Giám sát và nhận kết quả như khung hình |
| AC19 | Should | xuất CSV sự kiện theo bộ lọc |

## Quy tắc nghiệp vụ và trường hợp biên
- Quyết định mặt: không khớp → UNKNOWN. Khớp nhưng `active=false`, ngoài `validFrom..validUntil`, hoặc ngoài `accessStart..accessEnd` (giờ `APP_TIMEZONE`, cho phép qua nửa đêm) → DENIED. Còn lại GRANTED.
- Quyết định xe: không có → UNKNOWN; BLOCKED hoặc hết hạn → DENIED; còn lại GRANTED.
- Ngưỡng khớp mặt: cosine similarity với mẫu trung bình của mỗi người ≥ ngưỡng của model (SFace 0.50; `FACE_MATCH_THRESHOLD` ghi đè), và hơn người thứ hai ít nhất `FACE_MATCH_MARGIN` (xem PRD-v3). Chỉ so với mẫu cùng model nhúng đang dùng.
- Cảnh báo đông: count ≥ ngưỡng camera, tối đa 1 sự kiện/60 giây/camera. Số người được lấy mẫu 10 giây/lần cho biểu đồ.
- Đổi model nhúng khuôn mặt thì mẫu cũ không còn khớp: giao diện phải cảnh báo.
- Sự kiện cũ hơn `EVENT_RETENTION_DAYS` (mặc định 30) bị xoá.
- Ảnh gửi lên tối đa 8 MB, chỉ JPEG/PNG/WebP.

## Dữ liệu chính
User, Role, Camera, Person, FaceSample, Vehicle, Event, CrowdSample, AuditLog (xem `prisma/schema.prisma`).
