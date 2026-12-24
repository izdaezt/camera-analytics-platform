# AI Camera Analytics v2: cửa ra vào bằng khuôn mặt

Ngày 2026-12-24. Bổ sung cho `PRD.md` (AC01-AC19 vẫn phải đạt). Chủ dự án không hỏi được trong đêm: các quyết định nằm ở mục "Giả định".

## 1. Tầm nhìn
Cho văn phòng, xưởng nhỏ và toà nhà một đơn vị: cửa chính chỉ mở cho người đã được duyệt, đang còn hiệu lực, có quyền ở đúng cửa đó và là người thật đứng trước camera. Mỗi lượt vào ra tự thành nhật ký an ninh và bảng công, chỉ cần một máy có webcam đặt ở cửa.

Sản phẩm tham khảo (trang công khai, chỉ lấy ý tưởng tính năng): [Verkada AF64](https://www.verkada.com/blog/inside-the-af64-how-verkada-unlocked-face-recognition/) (khuôn mặt kèm liveness), [Innovatrics SmartFace](https://www.innovatrics.com/face-recognition-solutions/smartface-facial-access-control/), [CyberLink FaceMe Security](https://www.cyberlink.com/faceme/solution/security/features) (khách thăm có thời hạn), [Kisi: tính năng quản lý khách](https://www.getkisi.com/guides/visitor-management-system-features) và [HID Visitor Manager](https://www.hidglobal.com/products/hid-visitor-manager) (đăng ký trước, duyệt), [MISA AMIS](https://amis.misa.vn/80121/cham-cong-nhan-dien-khuon-mat/) (chấm công khuôn mặt).

## 2. Người dùng
| Vai | Làm được | Không được |
|---|---|---|
| Người ở cửa (không đăng nhập) | đứng trước kiosk, nhận Cho vào / Không được vào | xem bất kỳ dữ liệu, lịch sử, ảnh, menu quản trị nào |
| Người tự đăng ký (không đăng nhập, có link) | gửi tên, ảnh, đồng ý | biết ai khác đã đăng ký; tự duyệt; vào cửa khi chưa được duyệt |
| Quản trị | tất cả | như v1 |
| Vận hành | duyệt đăng ký, xem chấm công, xử lý cảnh báo | cấu hình cửa, webhook |
| Xem báo cáo | xem chấm công, sự kiện | duyệt, cấu hình |

Quyền mới: `doors.manage` (cửa, kiosk, webhook), `enroll.approve` (tạo link mời, duyệt), `attendance.view`.

## 3. Luồng chính
1. Quản trị tạo cửa, lấy link kích hoạt một lần, mở trên máy đặt ở cửa: máy đó thành kiosk.
2. Quản trị tạo link mời (kèm QR). Nhân viên mở link trên điện thoại, chụp ảnh, đồng ý, gửi.
3. Người duyệt xem ảnh, cảnh báo trùng khuôn mặt, chọn cửa được phép, duyệt.
4. Người đó đứng trước kiosk, làm động tác được yêu cầu (quay đầu trái/phải): màn hình báo Cho vào, hệ thống gửi tín hiệu mở cửa.
5. Lượt vào ra hiện ở Sự kiện, Chấm công và Cảnh báo.

## 4. Tiêu chí nghiệm thu
Camera trong E2E là camera giả của trình duyệt; phần AI test bằng ảnh mẫu. Việc thử với người thật là việc của chủ dự án.

### M1. Song ngữ và Vercel
| AC | Ưu tiên | Khi ... thì ... |
|---|---|---|
| AC20 | Must | bấm nút VI/EN (ở màn đăng nhập và trong app) thì toàn bộ menu, tiêu đề, nhãn, nút, trạng thái, hộp xác nhận, tên quyền đổi ngay; tải lại trang hoặc đăng nhập lại trên cùng trình duyệt vẫn giữ; mặc định tiếng Việt; `<html lang>` đổi theo |
| AC21 | Must | đang chọn EN mà nhập sai (trùng mã, thiếu đồng ý, sai mật khẩu, AI tắt) thì thông báo lỗi bằng tiếng Anh; ngày giờ định dạng theo ngôn ngữ; tên người, phòng ban, tên cửa giữ nguyên |
| AC22 | Must | thiếu một khoá dịch ở một trong hai ngôn ngữ thì `npm run typecheck` báo lỗi |
| AC23 | Must | clone repo sạch, đặt biến môi trường theo `.env.example`, deploy Vercel thì build tự chạy `prisma generate`, migrate (gồm extension `vector`), seed vai và admin chạy lại không nhân đôi; đăng nhập được, không cần sửa mã |
| AC24 | Must | `AI_URL` sai hoặc AI tắt thì app vẫn đăng nhập và xem dữ liệu được, hiện "AI ngoại tuyến", kiosk không mở cửa; không trang nào lỗi 500 |
| AC25 | Must | đăng ký hoặc tự đăng ký 3 ảnh 8 MB thì trình duyệt thu nhỏ trước khi gửi, mỗi request dưới 4 MB, lưu thành công; tải model lớn trên Vercel thì giao diện báo phải tải ở AI service, không lỗi 413 |
| AC26 | Must | hai tiến trình web cùng chạy thì giới hạn đăng nhập sai, chống ghi lặp và phiên vẫn đúng (không dựa vào bộ nhớ tiến trình); dọn dữ liệu quá hạn chạy bằng Vercel Cron gọi route có `CRON_SECRET`, gọi thiếu secret thì 401 |
| AC27 | Must | `docker compose up` trên Mac vẫn chạy như v1; `docs/DEPLOY.md` có các bước: đưa lên git, nối Vercel, tạo Postgres có pgvector, chạy AI service ở nơi khác (VPS/Render, hoặc Mac qua tunnel HTTPS), bảng biến môi trường |

### M2. Cửa, kiosk, chống giả mạo
| AC | Ưu tiên | Khi ... thì ... |
|---|---|---|
| AC28 | Must | tạo/sửa/tắt cửa (tên, vị trí, chiều VÀO/RA/CẢ HAI, số giây mở, bật liveness mặc định có, hiện tên hay không) thì có hiệu lực ở kiosk mà không cần kích hoạt lại |
| AC29 | Must | mở link kích hoạt (dùng một lần, hết hạn sau 15 phút) thì máy vào `/kiosk`; dùng lại thì bị từ chối; quản trị "thu hồi thiết bị" thì kiosk dừng ngay ở lượt kế |
| AC30 | Must | ở màn kiosk chỉ có hình camera, hướng dẫn, kết quả và nút VI/EN: không menu, không danh sách, không ảnh người khác; cookie kiosk gọi trang hoặc API quản trị thì 401/về đăng nhập |
| AC31 | Must | người đủ điều kiện qua được thử thách thì màn hình xanh "Mời vào" kèm tên gọi (nếu cửa bật) trong tối đa 5 giây sau khi làm xong động tác (máy demo); tự về trạng thái chờ sau số giây mở |
| AC32 | Must | người lạ, chờ duyệt, bị khoá, hết hạn, ngoài giờ, không có quyền cửa thì màn hình đỏ "Không được vào" kèm "Liên hệ lễ tân/bảo vệ"; kiosk và phản hồi API không chứa tên, mã, độ giống, lý do chi tiết (lý do chỉ ở Sự kiện) |
| AC33 | Must | đưa ảnh tĩnh (in hoặc trên điện thoại) trước camera, kể cả nghiêng, thì không qua được thử thách quay đầu; hướng quay do server chọn ngẫu nhiên, thử thách hết hạn sau 10 giây và chỉ dùng một lần; đổi người giữa các khung hình thì bị từ chối |
| AC34 | Must | khung có từ 2 khuôn mặt thì không mở cửa, báo "Mỗi lần một người" |
| AC35 | Must | mỗi lượt kiosk ghi đúng một sự kiện (cửa, quyết định, lý do, có qua liveness, nguồn = kiosk, ảnh nhỏ); một người đứng lì trước cửa không sinh sự kiện/lệnh mở lặp trong 30 giây |
| AC36 | Must | mất mạng, AI không trả lời, lỗi server thì kiosk hiện "Tạm ngưng" và không mở cửa (đóng khi lỗi), tự thử lại; 5 lượt bị từ chối trong 1 phút ở một cửa thì kiosk khoá 30 giây |
| AC37 | Must | ảnh tải lên ở màn Giám sát không bao giờ phát lệnh mở cửa hay tính công |
| AC38 | Should | liveness thụ động (MiniFASNet ONNX, Apache-2.0) chấm từng khung, điểm thấp thì từ chối kể cả khi làm đúng động tác; chưa cài model thì vẫn chạy thử thách chủ động |

### M3. Đăng ký vào cửa, quyền theo cửa, khách
| AC | Ưu tiên | Khi ... thì ... |
|---|---|---|
| AC39 | Must | người có `enroll.approve` tạo link mời (hạn dùng, số lượt tối đa, thu hồi được) thì thấy link và mã QR |
| AC40 | Must | mở link còn hạn trên điện thoại (không đăng nhập), nhập tên, liên hệ, phòng ban, 1-3 ảnh, đọc mục đích/thời hạn lưu/cách rút lại và tick đồng ý thì thấy "Đã gửi, chờ duyệt"; thiếu đồng ý, 0 hoặc nhiều mặt thì báo lỗi |
| AC41 | Must | link hết hạn, hết lượt, bị thu hồi hoặc gửi dồn dập (quá 10 lần/giờ/link) thì bị từ chối; phản hồi không tiết lộ khuôn mặt, tên hay mã đã tồn tại |
| AC42 | Must | yêu cầu chưa duyệt đứng trước kiosk thì không được vào; người duyệt thấy ảnh và cảnh báo "giống người đã đăng ký X (điểm)" nếu vượt ngưỡng |
| AC43 | Must | duyệt (đặt mã, chọn cửa, hiệu lực, giờ) thì thành người đăng ký và vào được cửa đã chọn; từ chối thì ảnh và vector bị xoá hẳn; hai người cùng duyệt một yêu cầu thì chỉ một lần thành công |
| AC44 | Must | cửa có chế độ "mọi người đã đăng ký" hoặc "chỉ danh sách"; cấp/thu quyền theo người hoặc cả phòng ban; thu quyền thì lượt kế tiếp bị từ chối. Xoá người thì quyền và mẫu mặt bị xoá |
| AC45 | Should | tạo khách (người cần gặp, từ-đến, cửa được vào) bằng link mời loại khách; sau giờ hết hạn thì bị từ chối; khách hết hạn quá `EVENT_RETENTION_DAYS` thì dữ liệu khuôn mặt tự xoá |
| AC46 | Should | yêu cầu chờ duyệt quá 7 ngày thì tự xoá cả ảnh và vector |

### M4. Tín hiệu mở cửa, chấm công, cảnh báo
| AC | Ưu tiên | Khi ... thì ... |
|---|---|---|
| AC47 | Must | cửa có webhook URL thì mỗi lượt Cho vào gửi đúng một POST `{eventId, doorId, action:"unlock", seconds, at, expiresAt}`, header `X-Signature` = HMAC-SHA256 của thân với secret của cửa; bị từ chối thì không gửi; secret chỉ hiện lúc tạo |
| AC48 | Must | bấm "Gửi thử" hoặc xem lịch sử gửi thì thấy trạng thái, mã HTTP, thời gian; quá 3 giây hoặc lỗi thì ghi "thất bại", không tự gửi lại lệnh mở cũ, kiosk hiện "Đã xác nhận, cửa không phản hồi" |
| AC49 | Must | có bộ nhận mẫu (script) kiểm chữ ký, từ chối lệnh quá `expiresAt` hoặc trùng `eventId`, để thử rơ-le trên Mac; trên bản production chỉ nhận URL `https` và không trỏ vào địa chỉ nội bộ |
| AC50 | Must | trang Chấm công theo ngày và khoảng ngày: mỗi người có giờ vào đầu, giờ ra cuối, tổng giờ; chỉ tính sự kiện kiosk Cho vào; thiếu giờ ra thì đánh dấu "thiếu", không tự bịa; ngày theo `APP_TIMEZONE`; lọc theo người/phòng ban; xuất CSV |
| AC51 | Should | đặt `WORK_START`/`WORK_END` thì bảng công đánh dấu đi muộn, về sớm |
| AC52 | Should | bị từ chối 3 lần trong 5 phút, trượt liveness, người bị khoá tới cửa, webhook thất bại thì tạo cảnh báo; trang Cảnh báo có số chưa xử lý, bấm "Đã xử lý" ghi ai, lúc nào; cùng loại cùng cửa không lặp trong 5 phút |
| AC53 | Should | cảnh báo mới được gửi tới webhook cảnh báo chung (dùng cho Slack/Telegram trung gian) |
| AC54 | Should | người có `doors.manage` bấm "Mở cửa từ xa" và xác nhận thì gửi lệnh mở, ghi nhật ký kèm người bấm |

### Later (ghi lại, không làm đêm nay)
Anti-passback; phát hiện đi bám đuôi qua vạch; cửa mở quá lâu (cần cảm biến); thiết bị cửa tự hỏi lệnh (pull) cho mạng sau NAT; ca đêm qua ngày, ca làm, nghỉ phép; email/Zalo/SMS; kiosk ngoại tuyến; camera IP/RTSP; camera hồng ngoại/độ sâu; SSO; nhiều đơn vị; mã hoá vector khi lưu; thẻ/PIN dự phòng.

## 5. Chia việc: 4 dev

### Đợt 0 (một người làm trước, rồi mới song song)
Các file dùng chung, sau đợt này không ai sửa nếu không báo người điều phối:
- `prisma/schema.prisma` và một migration cho toàn bộ dữ liệu mục 6.
- `src/lib/permissions.ts` (3 quyền mới, vai mặc định; seed hiện chỉ đồng bộ quyền cho vai hệ thống).
- Lõi i18n: `src/i18n/core.ts` (cookie `locale`, `t()` cho server và client) và mỗi module một từ điển `src/i18n/messages/{common,doors,enroll,ops}.ts` có đủ `vi`, `en`.
- `app-shell.tsx`: mục menu Cửa, Đăng ký chờ duyệt, Chấm công, Cảnh báo.
- Hợp đồng `src/lib/contracts.ts`: `canEnterDoor(personId, doorId, now): {allowed, reasonCode}` (M3 viết, M2 gọi); `onDoorEvent(eventId): Promise<{unlock: "sent"|"failed"|"none"}>` (M4 viết, M2 gọi). Tạo sẵn stub; stub quyền phải trả từ chối.
- `package.json` (thêm thư viện QR giấy phép MIT).

### Bốn module
| Module | AC | File sở hữu |
|---|---|---|
| M1 Song ngữ + Vercel | 20-27 | mọi trang/component/action v1 hiện có, `src/lib` cũ, `next.config.ts`, `vercel.json`, `.env.example`, `docs/DEPLOY.md`, `e2e/i18n.spec.ts` |
| M2 Cửa + kiosk + liveness | 28-38 | `src/app/(app)/doors/**`, `src/app/kiosk/**`, `src/app/api/kiosk/**`, `src/lib/{kiosk,liveness}*`, `src/app/actions/doors.ts`, `ai/**`, `e2e/kiosk.spec.ts` |
| M3 Đăng ký + quyền cửa + khách | 39-46 | `src/app/join/**`, `src/app/(app)/enrollments/**`, `src/lib/{enrollment,door-access}*`, `src/app/actions/enrollments.ts`, `e2e/enroll.spec.ts` |
| M4 Webhook + chấm công + cảnh báo | 47-54 | `src/app/(app)/{attendance,alerts}/**`, `src/lib/{door-hooks,attendance,alerts}*`, `src/app/actions/ops.ts`, khối webhook là component riêng nhúng vào trang cửa, `scripts/relay-demo.*`, `e2e/ops.spec.ts` |

Lưu ý: M2, M3 dùng từ điển song ngữ ngay từ đầu. Phân quyền theo cửa (AC44) và khối webhook do M3, M4 viết thành component, M2 chỉ nhúng. M1 cần một server action nén ảnh phía trình duyệt: đặt ở `src/components/webcam.ts`, M3 dùng lại.

Thứ tự cắt nếu thiếu giờ: AC54, AC53, AC38, AC46, AC51, AC45, AC52. Không cắt AC33, AC36.

## 6. Dữ liệu mới
| Bảng | Trường chính |
|---|---|
| Door | name (duy nhất), location, direction IN/OUT/BOTH, active, accessMode ALL/LIST, livenessRequired, unlockSeconds (mặc định 5), showName, activationHash + hạn, deviceTokenHash, webhookUrl, webhookSecret |
| DoorGrant | doorId + personId (duy nhất cặp), xoá theo Door/Person |
| LivenessChallenge | doorId, action LEFT/RIGHT, expiresAt, usedAt |
| InviteLink | tokenHash, type STAFF/VISITOR, expiresAt, maxUses, usedCount, revokedAt, createdById |
| EnrollmentRequest | inviteId, name, contact, department, host, validFrom/Until, status PENDING/APPROVED/REJECTED, consentAt, reviewedById, reviewedAt, personId |
| EnrollmentSample | requestId, modelId, embedding vector, photo. Tách khỏi `FaceSample` để yêu cầu chưa duyệt không bao giờ được so khớp ở cửa |
| Person (thêm) | kind EMPLOYEE/VISITOR, contact, host |
| Event (thêm) | doorId, source LIVE/UPLOAD/KIOSK, reasonCode (dịch lúc hiển thị), liveness PASS/FAIL/SKIPPED, loại DOOR |
| DoorDelivery | eventId, doorId, status, httpStatus, durationMs, createdAt |
| Alert | type, doorId, eventId, createdAt, ackById, ackAt |
| RateLimit | key, count, windowStart (đăng nhập, link mời, kiosk) |

Quy tắc luôn đúng: chỉ server quyết định mở cửa; mở cửa cần đồng thời khớp mặt + liveness đạt (nếu bật) + người còn hiệu lực + có quyền cửa + cửa đang bật; lỗi bất kỳ bước nào là không mở; mọi token chỉ lưu dạng băm; embedding không xuống trình duyệt.

## 7. Ràng buộc kỹ thuật
- Vercel là serverless: không trạng thái trong bộ nhớ, không `setInterval`; thử thách, giới hạn tần suất, chống lặp nằm trong DB; webhook phải được chờ xong (hoặc `after()`) trước khi hàm kết thúc.
- Thân request giữ dưới 4 MB ([giới hạn mặc định 4,5 MB](https://vercel.com/docs/errors/function_payload_too_large)): kiosk gửi khung cạnh dài tối đa 960 px; kiểm lại `serverActions.bodySizeLimit` đang là 30 MB.
- Cron trên gói Hobby: giả định tối đa 1 lần/ngày, kiểm lại [trang giới hạn](https://vercel.com/docs/cron-jobs/usage-and-pricing) khi deploy.
- DB phải là Postgres có pgvector, dùng chuỗi kết nối có pool.
- AI service (Python) là service riêng tư trong Vercel Services (dự phòng: chạy ngoài Vercel qua HTTPS), xác thực bằng `X-AI-Token`.
- Chống giả mạo: kiểm quay đầu bằng 5 điểm mốc khuôn mặt của YuNet (AI trả thêm `landmarks`). Ảnh phẳng xoay không đổi đáng kể vị trí tương đối của mũi so với hai mắt như đầu thật; ngưỡng phải hiệu chỉnh bằng webcam thật. Model thụ động tham khảo [face-antispoof-onnx](https://github.com/suriAI/face-antispoof-onnx) / [Silent-Face](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) (Apache-2.0; tiền xử lý chưa kiểm chứng).

## 8. Giả định
1. Một đơn vị, demo một cửa bằng webcam Mac; "thiết bị thật" là rơ-le hoặc bộ điều khiển nhận webhook. Chưa có phần cứng nên thử bằng script.
2. "Sản phẩm nhận diện thêm" = gói cửa thông minh: chấm công từ sự kiện cửa, khách thăm, cảnh báo. Không thêm loại model nhận diện mới ngoài chống giả mạo.
3. Kiosk xác thực bằng token thiết bị, không dùng phiên quản trị.
4. Tự đăng ký luôn phải người duyệt, không tự động.
5. Ngôn ngữ lưu bằng cookie, không đổi URL. Biển số không mở cửa ở bản này.
6. Chủ dự án tự tạo tài khoản Vercel, Postgres và nơi chạy AI; đêm nay chỉ chuẩn bị mã và hướng dẫn, chưa deploy thật.

## 9. Rủi ro
- Thử thách quay đầu chặn ảnh tĩnh, chưa chắc chặn video quay sẵn đúng hướng, mặt nạ, deepfake, hay camera ảo trên kiosk bị chiếm. Cửa quan trọng cần camera hồng ngoại/độ sâu hoặc yếu tố thứ hai.
- Phải có lối mở khẩn bằng cơ khí; hệ thống đóng khi lỗi, không được là đường thoát hiểm duy nhất.
- Dữ liệu khuôn mặt là dữ liệu nhạy cảm (Nghị định 13/2023/NĐ-CP, Luật Bảo vệ dữ liệu cá nhân): cần người có chuyên môn pháp lý xác nhận trước khi dùng thật; phải có cách vào cửa khác cho người không đồng ý.
- AI chạy CPU ở máy xa làm kiosk chậm hơn mục tiêu 5 giây; mục tiêu này chỉ đo trên máy demo.
