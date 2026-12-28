# AI Camera Analytics: bảo mật và pháp lý

Rà ngày 2026-12-24 trên mã nguồn và app đang chạy tại `http://localhost:3100`.
**Kết luận cổng: không có mức Cao khi chạy demo trên localhost.** Các mục Vừa phải sửa hoặc ghi vào `HANDOVER.md`. S1, S3, S4, S8 cần xong trước khi đưa lên hệ thống thật hoặc thu khuôn mặt của người thật ngoài nhóm demo.

| # | Phát hiện (`file:dòng`) | Mức | Cách tái hiện | Đề xuất sửa | Trạng thái |
|---|--------------------------|-----|----------------|-------------|------------|
| S1 | Giới hạn đăng nhập bị vượt bằng request song song: `blocked()` kiểm trước `await checkPassword`, `fail()` ghi sau (`src/app/actions/auth.ts:16-20`) | Vừa | Gửi 30 lần sai cùng lúc cho một email không tồn tại: 12 lần được so mật khẩu, 18 lần bị chặn (tuần tự thì chặn từ lần 6) | Ghi nhận lượt thử trước khi so mật khẩu, thành công thì `reset` | Mở |
| S2 | Giới hạn chỉ theo email (`src/app/actions/auth.ts:8,16`, `src/lib/rate-limit.ts:4`): ai cũng khoá được tài khoản người khác bằng 5 lần sai mỗi phút; không giới hạn theo IP; khoá của email bịa không bao giờ bị dọn; không ghi nhật ký đăng nhập sai | Thấp (Vừa khi mở ra mạng) | Đọc mã | Thêm giới hạn theo IP (sau proxy tin cậy), dọn khoá hết hạn, ghi `AuditLog` cho đăng nhập | Mở |
| S3 | Giới hạn cỡ thân request chỉ dựa vào `content-length` (`src/app/api/analyze/route.ts:17`, `src/app/api/models/upload/route.ts:17`); gửi chunked thì `formData()` nạp toàn bộ vào RAM. Cần đăng nhập có quyền `live.*` hoặc `models.manage` | Vừa | POST `/api/analyze` 20 MB, `Transfer-Encoding: chunked`: server đọc hết và trả 404 "Camera không tồn tại" thay vì 413 | Đếm byte khi đọc stream rồi cắt, hoặc đặt giới hạn ở reverse proxy; đặt giới hạn RAM cho container | Mở |
| S4 | Server action nhận thân tới 30 MB, áp cả cho `login` chưa đăng nhập (`next.config.ts:5`) | Thấp (Vừa khi mở ra mạng) | Đọc mã | Giới hạn cỡ theo đường dẫn ở reverse proxy (`/login` vài KB) | Mở |
| S5 | Ảnh đăng ký JPEG đã đúng chiều và đủ nhỏ được lưu nguyên, giữ EXIF (có thể có GPS, thiết bị) trái với chú thích "bỏ metadata" (`src/lib/images.ts:30`). Giao diện hiện nén lại ở trình duyệt chỉ với ảnh chụp webcam; ảnh tải lên được gửi nguyên file (`src/components/faces/photo-picker.tsx`) | Vừa | Đưa JPEG 200x200 có EXIF `Make=SECRETCAM` qua `readImage(…, 960)`: kết quả vẫn chứa chuỗi đó. Xem lại ở `/api/faces/{id}/photo` | Luôn nén lại bằng sharp trước khi lưu (bỏ đường tắt cho ảnh đăng ký) | Mở |
| S6 | Xoá người chỉ xoá ảnh sự kiện có `personId` của người đó (`src/app/actions/people.ts:75-76`). Còn lại: tên trong `Event.label`; mã và tên trong `AuditLog` (`people.ts:36`); ảnh mặt ở sự kiện "Không xác định" và ảnh toàn khung CROWD/LINE có người đó; `Vehicle.ownerName`. AC09 (xoá ảnh mẫu và vector) đạt | Vừa | Đăng ký, cho nhận diện, xoá người, mở Sự kiện: tên vẫn hiện; ảnh đếm người vẫn còn | Đổi `label` thành "Đã xoá" trong cùng transaction; ghi rõ cho người dùng phần còn giữ tới hết hạn lưu; làm mờ mặt ở ảnh CROWD/LINE | Mở |
| S7 | Xoá theo hạn lưu chỉ chạy khi có người dùng app (`src/lib/retention.ts:18`, gọi ở `queries.ts:93,101`, `api/analyze/route.ts:29`): máy để không thì ảnh quá hạn vẫn nằm trong DB. `AuditLog` không có hạn | Vừa | Đọc mã | Chạy `purgeOld` định kỳ (`instrumentation.ts` + `setInterval`, hoặc cron); đặt hạn cho `AuditLog` | Mở |
| S8 | Dữ liệu sinh trắc: chỉ có một ô đồng ý (`src/components/faces/person-form.tsx:42`), không nêu mục đích, thời hạn lưu, cách rút lại; không có thông báo cho người bị camera quay (người lạ cũng bị lưu ảnh mặt); không có chính sách quyền riêng tư; không lưu ai là người ghi nhận đồng ý ngoài `AuditLog` | Vừa (pháp lý) | Mở form đăng ký người | Thêm nội dung đồng ý và biển báo/thông báo. Hỏi luật sư về Luật Bảo vệ dữ liệu cá nhân và Nghị định 13/2023/NĐ-CP (sinh trắc là dữ liệu nhạy cảm, có thể cần hồ sơ đánh giá tác động) | Mở |
| S9 | Model phát hiện biển số **mặc định** có giấy phép chưa rõ cho thương mại: trọng số huấn luyện bằng mã YOLOv9 GPL-3.0, repo phát hành ghi MIT (`ai/app/catalog.py:16-19`, mục `yolov9-t-384-plate` có `default=True`). Trái với quyết định "dùng model giấy phép mở để dùng thương mại được" trong `STATUS.md` | Vừa (pháp lý) | Trang Model | Demo thì giữ và ghi vào HANDOVER; trước khi bán: xin ý kiến pháp lý, hoặc đổi mặc định sang LPD-YuNet (Apache-2.0, kém hơn với biển Việt Nam), hoặc tự huấn luyện | Mở |
| S10 | Không chống giả mạo (liveness) và ảnh tải lên ở màn Giám sát ghi sự kiện y như webcam (`src/app/api/analyze/route.ts`, `src/lib/analyze.ts`): người có quyền `live.*` tạo được sự kiện "Cho phép" bằng ảnh của người khác; giơ ảnh trước camera cũng qua | Vừa khi dùng làm kiểm soát ra vào (demo chấp nhận) | Màn Giám sát, tải ảnh người đã đăng ký: ghi sự kiện GRANTED | Đánh dấu nguồn sự kiện (webcam/tải lên), không cho ảnh tải lên ghi quyết định ra vào; không nối vào cửa thật khi chưa có liveness | Mở |
| S11 | Kiểm tra dữ liệu ngoài của model tải lên bỏ sót `attr.sparse_tensor(s)`, và với `functions` chỉ xét `attr.t` (`ai/app/validate.py:19-47`). Chỉ quản trị model khai thác được; ONNX Runtime còn tự chặn đường dẫn thoát thư mục (không kiểm lại ở đây) | Thấp | Trong container `ai`, gọi `_reject_external_data` với node `Constant` có `sparse_value` trỏ dữ liệu ngoài: được chấp nhận | Duyệt đủ mọi thuộc tính tensor, cả trong `functions` | Mở |
| S12 | Vai chỉ có `dashboard.view` (không có `events.view`) vẫn thấy tên người, biển số ở "Sự kiện mới nhất"; chỉ ảnh bị ẩn (`src/app/(app)/page.tsx:61`) | Thấp | Tạo vai chỉ có Dashboard rồi đăng nhập (đọc mã) | Không trả `recent` khi thiếu `events.view` | Mở |
| S13 | Tự đổi mật khẩu không huỷ các phiên khác của chính mình (`src/app/actions/users.ts:38`) | Thấp | Đăng nhập hai trình duyệt, đổi mật khẩu ở một bên: bên kia vẫn dùng được (đọc mã) | Xoá mọi phiên trừ phiên hiện tại | Mở |
| S14 | Cấu hình khi lên server: `COOKIE_SECURE=false` mặc định, chưa có CSP/HSTS (`next.config.ts`), `.env.example:12` để `SEED_DEMO=true`, ảnh và vector không mã hoá khi lưu, `DEPLOY.md` còn là khung trống | Thấp (chưa deploy) | `curl -sI localhost:3100/login` | Bật HTTPS và cookie secure, thêm CSP/HSTS, tắt dữ liệu mẫu, mã hoá đĩa và bản sao lưu | Mở |

## Phụ thuộc

| Gói | Cảnh báo | Khai thác được trong app? |
|-----|----------|----------------------------|
| `effect` (qua `@prisma/config` của `prisma` CLI) | ReDoS, High theo `npm audit` | Không: chỉ chạy `prisma migrate deploy` lúc khởi động, không nhận đầu vào từ người dùng |
| `mysql2` (qua `prisma` CLI) | SQL injection ở chế độ `NO_BACKSLASH_ESCAPES` | Không: app chỉ dùng PostgreSQL |
| `pillow` 13.0.0 (GHSA-rr9w-vmjp-9cg9, Moderate) | SIGFPE trong `ImageMath` | Không: không dùng `ImageMath`; chỉ mở JPEG/PNG/WebP (`ai/app/images.py`). Nâng khi có bản vá |

`npm audit --omit=dev`: 4 High, đều thuộc hai dòng đầu. Đừng chạy `npm audit fix --force` (hạ Prisma xuống 6). Python: `pip-audit` trên `pip freeze` của container `ai`, chỉ có mục pillow. Chưa quét gói hệ điều hành trong image (Trivy/Grype).

## Giấy phép

| Thành phần | Giấy phép | Ghi chú |
|------------|-----------|---------|
| YuNet | MIT | Đã đối chiếu file LICENSE gốc |
| SFace | Apache-2.0 | Đã đối chiếu LICENSE. Dữ liệu huấn luyện khuôn mặt công khai thường có hạn chế riêng: hỏi pháp lý trước khi bán |
| YOLOX | Apache-2.0 | Đã đối chiếu LICENSE |
| LPD-YuNet | Apache-2.0 | Đã đối chiếu LICENSE |
| YOLOv9 biển số (open-image-models) | MIT ở repo; mã huấn luyện GPL-3.0 | Xem S9 |
| fast-plate-ocr | MIT | Đã đối chiếu LICENSE |
| Font Inter (`next/font`, tự host) | SIL OFL 1.1 | Dùng được |
| Thư viện npm chạy thật | MIT, Apache-2.0, ISC, BSD là chính | `sharp-libvips` LGPL-3.0 (liên kết động): giữ thông báo giấy phép khi phân phối image. `opencv-python-headless` kèm thư viện LGPL (FFmpeg): tương tự |
| Ảnh test | NASA public domain, ảnh biển số tự tạo | Không vào image (`ai/.dockerignore`). Chỉ dùng kiểm thử, không đưa vào demo/quảng bá |

Model tải về đều ghim dung lượng và SHA-256 qua HTTPS.

## Đã kiểm tra
- [x] Mỗi trang, server action và route API kiểm đăng nhập và quyền ở server. Khách: 10 trang về `/login`, 4 API GET trả 401; POST thiếu hoặc sai `Origin` trả 403. Người/vai: không tự khoá, không cấp quyền mình không có (`src/lib/access-rules.ts`)
- [x] ID trong URL: ứng dụng một tổ chức, không có dữ liệu theo từng người dùng; ảnh mặt và ảnh sự kiện đòi `faces.view` / `events.view`. Kiểm quyền theo vai bằng cách đọc mã, phần E2E thuộc QA
- [x] Đầu vào: zod ở server; SQL thô đều có tham số; không có `dangerouslySetInnerHTML`; CSV chặn formula injection; ảnh nhận dạng theo magic bytes, giới hạn 8 MB (trừ S3) và 40 MP; model upload đổi tên ngẫu nhiên, kiểm trong tiến trình con
- [x] Phiên: token 256 bit, DB lưu SHA-256, cookie `HttpOnly` `SameSite=Lax`, đăng xuất xoá phiên, khoá người dùng thì huỷ phiên
- [x] Secret: `.env` bị ignore (quyền 600), giá trị `DB_PASSWORD`, `ADMIN_PASSWORD`, `AI_TOKEN` không có trong lịch sử git; không có `NEXT_PUBLIC_`; `.env` không vào image
- [x] Mạng: web và db chỉ mở `127.0.0.1`; `ai` không mở cổng, đòi `X-AI-Token`; embedding không gửi xuống trình duyệt; hai container chạy user thường
- [x] `npm audit --omit=dev` và `pip-audit`
- [x] Giấy phép model, font, thư viện
- [x] Dữ liệu cá nhân: ảnh mặt + vector (tới khi xoá người), ảnh và nhãn sự kiện (30 ngày, xem S6, S7), biển số + tên chủ xe (tới khi xoá), nhật ký thao tác (không hạn)

## Cập nhật sau khi sửa (2026-12-24)
Đã sửa: S1, S3, S5, S6 (nhãn sự kiện và audit), S7, S8 (lời đồng ý; chính sách riêng tư vẫn thiếu), S11, S12, S13. Kiểm bằng typecheck, E2E 36/36 và pytest 28/28; chưa tái hiện lại riêng từng phát hiện.
Còn mở: S2, S4, S9 (chờ chủ dự án), S10 (không liveness), S14 (khi deploy). Không có mức Cao.

## v2 (2026-12-25): CHƯA rà bảo mật độc lập
Agent Security cho v2 bị bộ lọc an toàn của model chặn và không trả kết quả (req_011CiLtSjc4Jj8WiaMQszTXr). Chưa có người hay công cụ nào khác rà thay, nên **không kết luận được v2 còn lỗi mức Cao hay không**. Phần chưa rà: kiosk và liveness, link kích hoạt, trang đăng ký công khai, webhook, cron, cấu hình Vercel.
Test chức năng (không phải rà bảo mật) đã kiểm các ca bị từ chối ở cửa, hạn và số lượt link mời, chữ ký webhook.
S10 ở trên đã cũ: kiosk nay có thử thách quay đầu và chấm ảnh giả (mặc định chỉ ghi điểm); màn Giám sát vẫn không chống giả mạo.

## Ảnh lượt người (camera RTSP, 2026-12-28)
Mỗi người được camera RTSP đếm thì một khung hình (cả khung, khoanh người đó) được lưu trong bảng `PersonSighting`. Ảnh chứa mặt, dáng và bối cảnh của cả người không đăng ký: là dữ liệu cá nhân, xem cùng S8.

- Ai xem được: người có quyền `events.view` (`/api/sightings`, `/api/sightings/[id]/photo`); ảnh không gắn với hồ sơ người nào, nên **xoá người không xoá ảnh lượt người có mặt người đó**.
- Giữ bao lâu: `SIGHTING_RETENTION_DAYS` (mặc định theo `EVENT_RETENTION_DAYS`, 30 ngày) và trần `SIGHTING_MAX_PER_CAMERA` (20000).
- Tắt: `SIGHTING_PHOTOS=false` (vẫn đếm). Ảnh đã lưu còn tới hết hạn.
- Không mã hoá riêng; nằm trong bản sao lưu database.
- Cần làm trước khi dùng thật: nêu việc lưu ảnh này trong biển báo/thông báo camera; nếu chỉ cần số đếm thì tắt.

Nhật ký thao tác, lịch sử gửi lệnh cửa và cảnh báo đã xử lý nay có hạn lưu (mặc định 365 ngày, xem DEPLOY.md); phần "không hạn" của nhật ký ở S7 và mục "Đã kiểm tra" đã cũ.

## Rà độc lập 2026-12-28 (v2 đến nay, chỉ đọc mã, thay ghi chú "CHƯA rà" ở trên)
Không có mức Cao. Với cửa thật thì mục 1 là mức Cao.
Mức Vừa còn mở:
1. Kiosk chống giả mạo yếu: thử thách quay đầu có khả năng vượt bằng ảnh tĩnh (chưa thử); chấm ảnh giả mặc định chỉ ghi điểm (`KIOSK_PASSIVE_MODE=monitor`). Cửa thật: `enforce` sau khi hiệu chỉnh và thêm thẻ hoặc PIN.
2. Ảnh người qua đường được lưu theo lượt đếm: đã có hạn, trần và công tắc `SIGHTING_PHOTOS`; chưa có chính sách riêng tư, xoá người không xoá ảnh này.

Mức Thấp còn mở: IP đăng nhập giả được khi không có proxy; `/api/enrollments/check` dùng chung máy AI; `enroll.approve` cấp được quyền cửa khi duyệt; chưa kiểm chứng chỉ `rtsps`; `local.ps1` tải micromamba không kiểm checksum; chưa có CSP/HSTS. Đã sửa: ghi sự kiện giả vào camera RTSP, hạn xoá `AuditLog`.
