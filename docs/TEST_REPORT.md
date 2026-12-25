# AI Camera Analytics: kết quả test

## Sửa lỗi sau QA (2026-12-25, dev tự kiểm, chưa QA độc lập retest)

`verify.py --fresh`: kiểm kiểu, unit, build, chạy, health, E2E 85/85 PASS, không bỏ qua. pytest AI service 30/30. Log: `docs/evidence/verify-20261225-003849.log`.

Đã sửa B1-B7 (xem bảng Bug trong STATUS.md, chi tiết tái hiện ở QA-RULES.md) và Bug 3-6; các dòng FAIL của AC20, AC39, AC44, AC45, AC50, AC52 bên dưới và trong QA-RULES.md là kết quả trước khi sửa. AC38 vẫn chưa làm.

Ngoài ra: chuỗi VÀO, RA, VÀO đánh "thiếu giờ ra"; cửa hai chiều không lấy lượt quét lại trong 30 giây làm giờ ra; chọn quá 92 ngày có thông báo; xoá người thì xoá luôn yêu cầu đăng ký; tên tài khoản admin mặc định được dịch khi chọn EN. Test unit AC45 nay truyền mốc thời gian cố định (ngày ghi trong test đã thành quá khứ, và khoảng đã qua nay bị từ chối).

## v2 (2026-12-25)

Môi trường: làn QA, Docker trên macOS, http://localhost:3101, Chromium.

**Kết luận:** không có lỗi Chặn hay Nặng. AC20 (Must) còn sót chữ Việt ở hai chỗ (lỗi Nhẹ), AC52 (Should) lỗi Nhẹ, AC38 (Should) chưa làm. `verify.py`: kiểm kiểu, unit 42/42, build, chạy, health PASS; E2E 59 đạt, 2 lỗi (Bug 3, 4, 5), 0 bỏ qua.
Log: `docs/evidence/verify-20261225-002836.log`.

| AC | Case | Kết quả | Bằng chứng |
|----|------|---------|------------|
| AC20 | Đổi VI/EN, đi hết mọi màn, hộp thoại, trang công khai | FAIL (Nhẹ: Bug 4, 5) | i18n.spec, qa-v2 AC20/AC21 |
| AC21 | Lỗi form, webhook, trùng, AI dịch ra tiếng Anh | PASS | i18n.spec AC21, qa-v2 AC20/AC21 |
| AC22 | Xoá một khoá en thì typecheck lỗi | PASS | chạy tay trên bản sao: TS2741 |
| AC23 | Bản sao sạch, database trống, `npm run build:vercel` hai lần; seed không nhân đôi; next start đăng nhập được trang | PASS (trên máy; chưa deploy Vercel thật) | chạy tay |
| AC24 | Dừng container ai của làn: kiosk Tạm ngưng, 503, không sự kiện; 9 trang không 500; join báo lỗi | PASS | qa-v2 AC24/AC36, kiosk.spec |
| AC25 | 3 ảnh lớn thu nhỏ, request dưới 4 MB | PASS một phần: chưa thử thông báo model lớn trên Vercel | i18n.spec AC25 |
| AC26 | Giới hạn đăng nhập lưu DB; cron thiếu secret 401 | PASS (chưa chạy hai tiến trình web) | i18n.spec AC26 |
| AC27 | docker compose up; DEPLOY.md đủ mục | PASS | verify.py |
| AC28 | Tạo cửa; bật liveness sau khi kích hoạt có hiệu lực ngay | PASS | qa-v2 xuyên module, kiosk.spec |
| AC29 | Link dùng một lần, hết hạn; thu hồi giữa chừng | PASS | kiosk.spec, qa-v2 |
| AC30 | Kiosk không menu; cookie kiosk không vào được quản trị; chưa kích hoạt | PASS | kiosk.spec, qa-v2 |
| AC31 | Quay đầu đúng thì Mời vào | PASS (ảnh giả lập) | kiosk.spec, qa-v2 |
| AC32 | Chờ duyệt, lạ, khoá, hết hạn, không quyền, khách: chỉ {state: denied} | PASS | qa-v2, kiosk.spec |
| AC33 | Ảnh tĩnh, xoay, nghiêng; đổi người; thử thách một lần | PASS (ảnh giả lập, chưa người thật) | kiosk.spec AC33 |
| AC34 | Hai khuôn mặt | PASS | kiosk.spec |
| AC35 | Một sự kiện mỗi lượt, không lặp lệnh | PASS (xem Bug 6) | kiosk.spec, qa-v2 |
| AC36 | Mất mạng, AI dừng, khoá sau 5 lượt | PASS | kiosk.spec, qa-v2 |
| AC37 | Ảnh tải lên không mở cửa | PASS | ops.spec AC47, i18n.spec |
| AC38 | Liveness thụ động (Should) | Không đạt: chưa hiện thực (không có MiniFASNet trong ai/ hay src/) | tìm trong mã |
| AC39 | Link mời có QR, thu hồi | PASS | enroll.spec |
| AC40 | Tự đăng ký trên 375px | PASS | enroll.spec, qa-v2 |
| AC41 | Link hết hạn, hết lượt, thu hồi, dồn dập | PASS | enroll.spec |
| AC42 | Chờ duyệt không vào được; cảnh báo trùng mặt | PASS | enroll.spec, qa-v2 |
| AC43 | Duyệt, từ chối, hai người duyệt | PASS | enroll.spec, qa-v2 |
| AC44 | Cấp/thu theo người, phòng ban; thu quyền thì lượt kế bị từ chối | PASS | enroll.spec, qa-v2 |
| AC45 | Khách: cửa được cấp, không vào cửa mở cho mọi người, hết hạn bị từ chối | PASS | qa-v2, enroll.spec |
| AC46 | Dọn yêu cầu quá 7 ngày | PASS | enroll.spec |
| AC47 | Một POST ký HMAC khi Cho vào; container gọi host.docker.internal | PASS | ops.spec, qa-v2 |
| AC48 | Gửi thử, lịch sử, thất bại | PASS (dòng "cửa không phản hồi" trên màn kiosk chỉ kiểm qua API unlock=failed) | ops.spec, qa-v2 |
| AC49 | Bộ nhận mẫu; chặn http và địa chỉ nội bộ | PASS | ops.spec, unit, qa-v2 |
| AC50 | Chấm công, lọc, thiếu giờ ra, CSV | PASS | ops.spec AC50, qa-v2 |
| AC51 | Đi muộn, về sớm | PASS (unit) | tests/ops.test.ts |
| AC52 | Cảnh báo, đánh dấu xử lý | FAIL (Nhẹ: Bug 3) | ops.spec AC52 đạt, qa-v2 AC52 lỗi |
| AC53 | Webhook cảnh báo chung, chữ ký đúng | PASS | chạy tay: tạo lại web làn với ALERT_WEBHOOK_URL |
| AC54 | Mở cửa từ xa, nhật ký | PASS | qa-v2, ops.spec |

### AC05 quá 120 giây khi tải lên (đã tìm ra, lỗi của test)
`setInputFiles` không chờ phần tử hiển thị. Trace của lần lỗi cho thấy nó đặt file vào `#model-file` còn nằm trong `div[hidden]#S:0` (nội dung đang stream của React); khi nội dung hiện ra thì ô trong `main` trống file, ô chọn tác vụ và tên (có chờ hiển thị) vẫn điền được, bấm Tải lên bị trình duyệt chặn "Please select a file" nên không có request nào. Đã thêm `toBeVisible()` trước khi đặt file. Người dùng thật không chọn được file vào ô chưa hiện. Không tái hiện được trên stack đã ấm; kết luận dựa trên trace.

### Sửa trong test
`qa-models.spec.ts` chép model từ container của stack chính thay vì stack đang test; `ops.spec.ts` không trả lại `WEBHOOK_ALLOW_HOSTS`; thêm `e2e/qa-v2.spec.ts`, `e2e/kiosk-helpers.ts`. qa-v2 cần `WEBHOOK_ALLOW_HOSTS=host.docker.internal` (thiếu thì bỏ qua luồng xuyên module).

### Ghi chú, không tính là lỗi
- Tên tài khoản admin do seed đặt là "Quản trị", vẫn hiện tiếng Việt khi chọn EN.
- Ở 375px, bảng cảnh báo, sự kiện, lịch sử gửi, chấm công phải cuộn ngang trong bảng (nút "Đã xử lý" nằm ngoài khung nhìn).

### Chưa test
Webcam và người thật; deploy Vercel và Neon thật; rơ-le thật; Safari, điện thoại thật; hai tiến trình web; pytest AI service (không chạy lại đợt này); tải model lớn hơn giới hạn Vercel.

---

# Kết quả đợt v1 (2026-12-24)

Môi trường: Docker trên macOS, http://localhost:3100, Chromium (Playwright). Ngày 2026-12-24. Dự án chưa có git nên không có mã commit.

**Kết luận:** 19/19 AC đạt. Không có lỗi Chặn hay Nặng. Còn 2 lỗi Nhẹ. `verify.py` hiện đỏ ở bước E2E (35 đạt, 1 lỗi) do test giữ lại Bug 1; các bước khác đạt.
Log: `docs/evidence/verify-20261224-212803.log` (lần trước khi thêm test QA, toàn bộ PASS: `verify-20261224-211925.log`).

| AC | Case | Loại (thường / biên / quyền) | Kết quả PASS / FAIL / BLOCKED | Bằng chứng (test, ảnh) |
|----|------|------------------------------|-------------------------------|------------------------|
| AC01 | Đăng nhập đúng; tài khoản khoá; đang mở phiên bị khoá; đăng xuất rồi dùng lại cookie cũ | thường, quyền | PASS | access.spec AC01, qa-access 'quyền lẻ', smoke. Xem Bug 2 (email hoa/thường) |
| AC02 | Menu, URL, API; gọi lại server action bằng Xem báo cáo / Vận hành / chưa đăng nhập; vai 1 quyền gửi feature khác | quyền | PASS | access.spec AC02, qa-access AC02 (có đối chứng admin gửi lại thì tạo được) |
| AC03 | Vai mới, đổi quyền có hiệu lực ngay | quyền | PASS | access.spec AC03, qa-access |
| AC04 | Liệt kê, giấy phép, dung lượng, tải, kích hoạt, xoá | thường | PASS | models.spec AC04 (không khẳng định riêng thanh tiến trình) |
| AC05 | ONNX hợp lệ (bản sao YuNet, SFace): tải lên, dùng, xoá; sai tác vụ x4, file cụt, sai đuôi, task lạ; đổi model nhúng thì cảnh báo | thường, biên | PASS | qa-models, models.spec AC05 |
| AC06 | 1 mặt + đồng ý; 0 / nhiều mặt; thiếu đồng ý; trùng mã; ngày đảo ngược | biên | PASS | faces.spec AC06, qa-access 'nhập sai' |
| AC07 | Nhận ra đúng người; người lạ | thường | PASS | faces.spec AC07 |
| AC08 | Khoá; hết hạn; đến hết hôm nay; chưa đến ngày; trong/ngoài giờ; khung qua nửa đêm (trong/ngoài) | biên | PASS | faces.spec, qa-rules AC08 |
| AC09 | Xoá người: ảnh 404, không nhận ra nữa | thường | PASS | faces.spec AC09 (nhãn tên trong nhật ký sự kiện còn giữ) |
| AC10 | Chuẩn hoá, trùng, ký tự lạ, quá ngắn/dài | biên | PASS | plates.spec AC10, qa-rules AC11 |
| AC11 | Cho phép, khoá, lạ, hết hạn hôm qua / còn hạn hôm nay | biên | PASS | plates.spec, qa-rules |
| AC12 | people.jpg đếm đúng 7; ngưỡng = 7 cảnh báo, 8 không; 3 khung đồng thời ghi 1 | biên | PASS | live.spec AC12, qa-ai AC12 |
| AC13 | Người dịch chuyển trái->phải vào=1, phải->trái ra=1; lắc trên vạch không đếm; không vạch không đếm; ghi sự kiện LINE | biên | PASS | qa-ai AC13 (khung ghép, 1 người; chưa thử người thật/nhiều người cắt nhau) |
| AC14 | Ảnh nhỏ; 5 khung đồng thời ghi 1; sau 31 giây ghi lại | biên | PASS | qa-ai AC14, faces.spec |
| AC15 | Lọc loại/quyết định/camera/ngày, phân trang; tham số sai dạng | biên | PASS (có Bug 1 Nhẹ) | reports.spec AC15; qa-access AC15/AC19 đang FAIL vì Bug 1 |
| AC16 | Số liệu, biểu đồ, sự kiện mới, trạng thái AI | thường | PASS | reports.spec AC16, ảnh chụp (chưa thử trạng thái AI mất kết nối) |
| AC17 | Thêm/sửa/xoá; ngưỡng 0, âm, lẻ, quá lớn; vạch ngoài 0..1; camera tắt; bấm đúp | biên | PASS | live.spec AC17, qa-access, qa-ai AC18 |
| AC18 | Tải ảnh; không phải ảnh, GIF, cụt, >8MB, 64 MP, 1x1, sai Origin, camera tắt/không tồn tại | biên | PASS | live.spec AC18, qa-ai AC18 |
| AC19 | CSV theo bộ lọc; chặn công thức; không quyền 403 | biên, quyền | PASS (có Bug 1 Nhẹ) | reports.spec AC19, qa-access |

## Giao diện
Chụp mọi màn và hộp thoại ở 1440px và 375px, sáng và tối: không tràn ngang trang, không lỗi console (trừ 404 cố ý ở URL không tồn tại). Log container ai không có lỗi; log web chỉ có lỗi của Bug 1 và hai cảnh báo "đọc ảnh" do test gửi ảnh hỏng.

## Ghi chú, không tính là lỗi
- Xoá camera thì sự kiện cũ hiện camera "-" (mất nguồn gốc trong nhật ký). PM quyết định có cần giữ tên.
- Màn Giám sát nhiều mặt (nhất là 375px): nhãn khung đè nhau.
- Bảng sự kiện, camera, người dùng ở 375px phải cuộn ngang trong bảng mới thấy cột cuối.
- Người mẫu trong dữ liệu demo có 0 ảnh mẫu nên không nhận diện được.
- E2E chạy trên chính database đang demo: còn lại sự kiện test và biển số 51G12345, 59X123456. Nên tạo lại database trước khi bàn giao. `access.spec` trước đây để lại tài khoản đang hoạt động với mật khẩu ghi trong mã test; đã thêm bước dọn.

## Chưa test và lý do
- Webcam thật và người thật trước camera (chỉ dùng camera giả của Chromium và ảnh tĩnh).
- AI service ngừng hẳn (không dừng container vì agent Security đang gọi app cùng lúc); mới giả lập phản hồi 503 ở màn Giám sát và kiểm thông báo, chưa đưa vào E2E.
- Dọn sự kiện quá `EVENT_RETENTION_DAYS`; file model > 500 MB; database trống (`--fresh`); Safari.

## Retest sau sửa (2026-12-24)
`verify.py --fresh`: kiểm kiểu, unit, build, chạy, health, E2E 36/36 đều PASS. pytest AI service 28/28.
Bug 1 (tham số URL) đạt nhờ E2E của QA. Bug 2 (email hoa/thường) đã sửa trong code.

## Nghiệm thu cuối (2026-12-25)
`verify.py --fresh`: kiểm kiểu, unit 44/44, build, chạy, health PASS; E2E 85 PASS, 1 bỏ qua (`passive.spec.ts`, chỉ chạy ở enforce, đã chạy riêng 1/1). pytest AI 35/35. Chưa test: người thật, deploy Vercel, rơ-le thật.

## v3 (2026-12-25): đăng ký bằng video, model mạnh hơn (AC55-AC62)
`verify.py --fresh`: kiểm kiểu, unit 54/54, build, chạy, health PASS; E2E 94 PASS, 1 bỏ qua (`passive.spec.ts`, chỉ chạy ở enforce). pytest AI 40/40 (dev chạy). Test theo AC: `e2e/enroll-video.spec.ts`, `e2e/face-models.spec.ts`, `tests/`. Không có QA độc lập riêng cho v3.
Chưa test: người thật và webcam thật, deploy Vercel. Rà bảo mật độc lập chưa làm.

## v4 (2026-12-25): nhóm camera, RTSP, đếm người, UUID v7 (AC63-AC72)
QA độc lập: AC63-AC72 đạt với camera RTSP giả; 1 lỗi Nhẹ (câu lỗi camera chưa dịch EN), đã sửa. AC70 đo 3 lượt 115 giây, mỗi vòng video tăng đúng 1. AC72 chỉ giả lập `VERCEL=1`.
`verify.py --fresh` sau khi đổi UUID v7: E2E 110 PASS, 1 bỏ qua. Migration đã chạy thử trên bản sao dữ liệu: số dòng và liên kết khớp.
Chưa test: camera IP thật, `rtsps`, nhiều người che nhau dày, webcam/điện thoại thật, Vercel. Rà bảo mật độc lập chưa làm.
