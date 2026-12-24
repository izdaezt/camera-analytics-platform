# QA quy tắc v2: AC39-AC54

Ngày 2026-12-24, làn `sec` (http://localhost:3102). Test: `e2e/qa-rules-v2.spec.ts`.
Chạy: `BASE_URL=http://localhost:3102 WEB_PORT=3102 npx playwright test e2e/qa-rules-v2.spec.ts` (cần `npx prisma generate` trước).

Kết quả lượt cuối: 24 case, 16 đạt, 8 trượt (đều là bug dưới đây). **Chưa qua cổng nghiệm thu** (còn lỗi Nặng).

## Theo AC
| AC | Kết quả | Ghi chú |
|---|---|---|
| AC39 | FAIL | Biên hạn/số lượt, quyền đạt. Link ngoài 30 link mới nhất không thu hồi được (B1) |
| AC40 | PASS | Bấm đúp một yêu cầu, tối đa 3 ảnh. Thiếu đồng ý, 0/nhiều mặt do `enroll.spec.ts` phủ (không chạy lại) |
| AC41 | PASS | Gửi song song không vượt số lượt; hết hạn, thu hồi, token sai cùng một lỗi; lượt 11 trong giờ bị chặn |
| AC42 | PASS | Mẫu chờ duyệt không được so khớp. Cảnh báo trùng mặt do `enroll.spec.ts` phủ |
| AC43 | PASS | Duyệt/duyệt và duyệt/từ chối đồng thời chỉ một lần; trùng mã thì vẫn chờ duyệt |
| AC44 | FAIL | ALL/LIST, cấp, thu, xoá người đạt. Phòng ban tên trên 64 ký tự không cấp được (B2) |
| AC45 | FAIL (nhẹ) | Biên hiệu lực, cửa được cấp, dọn 30 ngày đạt. Nhận khoảng hiệu lực đã qua (B6) |
| AC46 | PASS | Mốc 7 ngày, xoá cả mẫu (gọi thẳng hàm dọn) |
| AC47 | PASS | Chữ ký đúng trên web container; chỉ Cho vào mới gửi (`ops.spec.ts`) |
| AC48 | PASS một phần | Gửi thử, lịch sử, quá 3 giây/redirect ghi thất bại, không gửi lại. Câu "cửa không phản hồi" ở kiosk chưa thử |
| AC49 | PASS | Sai chữ ký, hết hạn, trùng; http và địa chỉ nội bộ bị chặn |
| AC50 | FAIL | Nửa đêm giờ VN, một chiều, thiếu giờ, lọc, CSV, 401 đạt. Xoá cửa làm sai bảng công (B3); `%` khớp tất cả (B7) |
| AC51 | PASS | 08:00:59 không muộn, 08:01 muộn; 17:29 về sớm; hôm nay chưa hết giờ không tính về sớm |
| AC52 | FAIL (nhẹ) | Ngưỡng 3/5 phút, không lặp, ghi người xử lý, người sau không đè đạt. Bản tiếng Anh còn nhãn Việt (B5) |
| AC53 | PASS | Gọi `raiseAlert` trong tiến trình test; container làn không đặt `ALERT_WEBHOOK_URL` |
| AC54 | PASS | Bấm đúp một lệnh, nhật ký có người bấm, cửa tắt không mở, Vận hành bị chặn trang |
| Tiếng Anh, 375px | FAIL | B4, B5. Trang `/join`, `/attendance`, `/alerts` không tràn ngang |

## Bug
| # | Mức | Tái hiện | Mong đợi / Thực tế | Nghi ở |
|---|---|---|---|---|
| B1 | Nặng | Tạo link hạn 30 ngày, tạo thêm 30 link, mở `/enrollments` | Mọi link còn hạn thu hồi được / link cũ không còn trong bảng, vẫn dùng được, không có cách thu hồi trên giao diện | `src/app/(app)/enrollments/page.tsx` (`take: 30`) |
| B2 | Nhẹ | Duyệt người với phòng ban dài 65-100 ký tự, vào `/doors/[id]/access`, "Cấp quyền cả phòng ban" (thu quyền cũng vậy) | Cấp được / lỗi `Too big: expected string to have <=64 characters` (tiếng Anh, cả khi đang VI) | `src/lib/enrollment.ts` `grantDoor`, `revokeDoor`: `idSchema.max(100)` không nới được `max(64)` |
| B3 | Nặng | Cửa chiều VÀO, một người vào 08:00 và 08:45; xoá cửa; xem Chấm công | Vẫn thiếu giờ ra / tự sinh giờ ra 08:45, tổng 0:45, "Về sớm" | `src/lib/attendance-data.ts` (`door?.direction ?? "BOTH"`); cần lưu chiều trong sự kiện hoặc không xoá cứng cửa |
| B4 | Nhẹ | 375px, phòng ban "Phòng Nghiên cứu và Phát triển Sản phẩm Khu vực Miền Nam" đã cấp quyền; hoặc yêu cầu chờ duyệt có tên dài như vậy | Không tràn / `/doors/[id]/access` tràn ngang 210px (nút thu quyền phòng ban không xuống dòng); nút "Từ chối {tên}" bị cắt ở `/enrollments`. Tên cửa là chuỗi liền 60 ký tự làm tiêu đề `access`, `webhook` tràn 424px | `ConfirmButton` trong `src/components/forms.tsx`, `PageHeader` trong `src/components/page.tsx` |
| B5 | Nhẹ | Cảnh báo của lượt người lạ (hoặc người đã xoá), chuyển EN, mở `/alerts` | Cột chi tiết là tiếng Anh / "Không xác định", "Người đã xoá" | `src/app/(app)/alerts/page.tsx` in thẳng `event.label`, chưa qua `eventLabel` |
| B6 | Nhẹ | Link khách, gửi hiệu lực 2020-01-01 08:00-09:00 | Báo lỗi / nhận, người duyệt vẫn duyệt ra khách đã hết hạn | `src/lib/enrollment-rules.ts` `period` |
| B7 | Nhẹ | Chấm công, ô tên/mã gõ `%%` (hoặc `%`, `_`) | So khớp nguyên văn / trả mọi người | `src/lib/attendance-data.ts` `contains` |

## Nhận xét (chưa tính là bug, cần PM quyết)
- Kiosk chống lặp 30 giây theo (cửa, người, quyết định, lý do), mọi người lạ chung `personId` rỗng: nhiều lần từ chối sát nhau chỉ thành một sự kiện, nên cảnh báo "3 lần trong 5 phút" cần kéo dài trên một phút (đọc mã, chưa thử trên kiosk).
- VÀO 08:00, RA 12:00, VÀO 13:00, không RA: bảng công lấy 12:00 làm giờ ra, đánh "Về sớm", không đánh "thiếu giờ ra".
- Xoá người: yêu cầu đăng ký còn giữ tên, liên hệ tới lượt dọn kế (mỗi giờ, hoặc cron).
- Khoảng ngày chấm công quá 92 ngày bị cắt, không có thông báo.

## Chưa test được
Kiosk với khuôn mặt thật hoặc ảnh cho người chờ duyệt và câu "cửa không phản hồi" (làn qa lo kiosk); quét QR bằng điện thoại thật; đăng ký bằng webcam; cron và Vercel; DNS rebinding thật; `ALERT_WEBHOOK_URL` qua container; gọi thẳng server action bằng vai thấp (mới kiểm chặn ở trang, mã có `requirePermission`).
