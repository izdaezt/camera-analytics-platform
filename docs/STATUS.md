# AI Camera Analytics: tiến độ

Sổ chính của dự án. Mở lại dự án thì đọc file này trước.

- **Cỡ:** M
- **Giai đoạn:** v2 - 4. Xây (4 làn: i18n-vercel, kiosk, enroll, ops)
- **Đang làm:** PRD-v2.md, AC20-AC54; chủ dự án đang ngủ, tự quyết. Sao lưu DB trước v2: docs/evidence/backup/truoc-v2.dump, tag v1-demo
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

| 2026-12-24 | CEO | v2: cửa thông minh (kiosk, tự đăng ký, chấm công, khách, cảnh báo, webhook) | PRD-v2 |
| 2026-12-24 | Arch | Deploy Vercel Services (web + ai) + Neon; không push, không deploy khi chủ dự án vắng | Cần tài khoản của chủ dự án |
| 2026-12-24 | Arch | i18n tự viết (từ điển có kiểu), không thêm thư viện | Thiếu khoá thì typecheck lỗi |

## Bug
| # | Mô tả, cách tái hiện | Mức | Vòng sửa | Trạng thái |
|---|----------------------|-----|----------|------------|
| 1 | Tham số URL sai dạng làm trang lỗi / API 500 (đăng nhập admin): `/events?page=999999999999999999999`; `/events?cameraId=%00` và `/api/events/export?cameraId=%00`; `/events?cameraId=a&cameraId=b`; `/people?q=%00`, `/vehicles?q=%00`; `/people?q=a&q=b`, `/vehicles?q=a&q=b` (`q?.trim is not a function`). Mong đợi: bỏ qua giá trị lạ. Test: `e2e/qa-access.spec.ts` AC15/AC19 | Nhẹ | 0 | Đã sửa |
| 2 | Email phân biệt hoa/thường: tạo `QA-Hoa@Example.com` thì đăng nhập `qa-hoa@example.com` bị báo sai; tạo thêm được tài khoản thứ hai chỉ khác hoa/thường. Mong đợi: chuẩn hoá chữ thường khi lưu và đăng nhập | Nhẹ | 0 | Đã sửa |

## Chờ chủ dự án
- **Rà bảo mật độc lập cho v2 CHƯA làm:** agent Security bị bộ lọc an toàn của model chặn (req_011CiLtSjc4Jj8WiaMQszTXr). Không lách và không tự làm thay. Cần người rà hoặc công cụ khác trước khi dùng cho cửa thật hay đưa lên internet.
- Thử webcam thật.
- Quyết định model biển số (S9) nếu định bán sản phẩm.
