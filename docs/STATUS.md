# AI Camera Analytics: tiến độ

Sổ chính của dự án. Mở lại dự án thì đọc file này trước.

- **Cỡ:** M
- **Giai đoạn:** 8. Đã bàn giao
- **Đang làm:** chờ chủ dự án thử webcam thật
- **Nghiệm thu gần nhất:** `verify.py --fresh` đạt 2026-12-24 (E2E 36/36)

## Backlog (lát dọc)
| # | Lát | AC | Trạng thái | Bằng chứng |
|---|-----|----|-----------|------------|
| 1 | Đăng nhập, vai trò, người dùng | 01-03 | xong | E2E, TEST_REPORT.md |
| 2 | AI service, quản lý model | 04,05 | xong | E2E, TEST_REPORT.md |
| 3 | Đăng ký khuôn mặt, biển số, camera | 06,09,10,17 | xong | E2E, TEST_REPORT.md |
| 4 | Giám sát trực tiếp, sự kiện | 07,08,11-14,18 | xong | E2E, TEST_REPORT.md |
| 5 | Sự kiện, dashboard, CSV | 15,16,19 | xong | E2E, TEST_REPORT.md |

## Giả định và quyết định
| Ngày | Vai | Quyết định / giả định | Lý do |
|------|-----|-----------------------|-------|
| 2026-12-24 | CEO | Một tổ chức, webcam + tải ảnh; chưa RTSP, chưa điều khiển cửa, chưa liveness | Demo trên Mac trước |
| 2026-12-24 | Arch | Trình duyệt lấy khung hình gửi server | Docker trên Mac không thấy webcam |
| 2026-12-24 | Arch | Dùng model giấy phép mở (không InsightFace/Ultralytics) | Để sau này dùng thương mại được |
| 2026-12-24 | Arch | Giữ Prisma 7.10 dù đã có 8.0 | Khung đã nghiệm thu trên 7; nâng cấp là việc riêng |

## Bug
| # | Mô tả, cách tái hiện | Mức | Vòng sửa | Trạng thái |
|---|----------------------|-----|----------|------------|
| 1 | Tham số URL sai dạng làm trang lỗi / API 500 (đăng nhập admin): `/events?page=999999999999999999999`; `/events?cameraId=%00` và `/api/events/export?cameraId=%00`; `/events?cameraId=a&cameraId=b`; `/people?q=%00`, `/vehicles?q=%00`; `/people?q=a&q=b`, `/vehicles?q=a&q=b` (`q?.trim is not a function`). Mong đợi: bỏ qua giá trị lạ. Test: `e2e/qa-access.spec.ts` AC15/AC19 | Nhẹ | 0 | Đã sửa |
| 2 | Email phân biệt hoa/thường: tạo `QA-Hoa@Example.com` thì đăng nhập `qa-hoa@example.com` bị báo sai; tạo thêm được tài khoản thứ hai chỉ khác hoa/thường. Mong đợi: chuẩn hoá chữ thường khi lưu và đăng nhập | Nhẹ | 0 | Đã sửa |

## Chờ chủ dự án
- Thử webcam thật.
- Quyết định model biển số (S9) nếu định bán sản phẩm.
