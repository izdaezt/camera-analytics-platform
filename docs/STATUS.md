# AI Camera Analytics: tiến độ

Sổ chính của dự án. Mở lại dự án thì đọc file này trước.

- **Cỡ:** M
- **Giai đoạn:** 4. Xây (AI, Backend, Frontend làm song song)
- **Đang làm:** lát 1-5
- **Nghiệm thu gần nhất:** khung trống đạt 2026-12-24

## Backlog (lát dọc)
| # | Lát | AC | Trạng thái | Bằng chứng |
|---|-----|----|-----------|------------|
| 1 | Đăng nhập, vai trò, người dùng | 01-03 | đang làm | |
| 2 | AI service, quản lý model | 04,05 | đang làm | |
| 3 | Đăng ký khuôn mặt, biển số, camera | 06,09,10,17 | đang làm | |
| 4 | Giám sát trực tiếp, sự kiện | 07,08,11-14,18 | đang làm | |
| 5 | Sự kiện, dashboard, CSV | 15,16,19 | đang làm | |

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

## Chờ chủ dự án
-
