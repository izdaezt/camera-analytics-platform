# AI Camera Analytics: deploy và vận hành

Tra tài liệu Vercel/Neon ngày 2026-12-24. **Chưa deploy thật lần nào** (xem mục "Chưa kiểm chứng").

## Trên máy này (Docker)
Cần Docker Desktop đang chạy. Lần đầu cần mạng (build, tải font và model).

    docker compose up -d --build --wait   # chạy, mở http://localhost:3100
    docker compose stop                   # dừng, giữ dữ liệu
    docker compose logs -f web ai         # xem log

`docker compose down -v` xoá cả dữ liệu và model.

### Camera RTSP (chỉ Docker; **không chạy trên Vercel**)
Đặt trong `.env` rồi `docker compose up -d`:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `CAMERA_SECRET` | bắt buộc | khoá mã hoá mật khẩu camera, ít nhất 16 ký tự ngẫu nhiên; đổi khoá thì nhập lại mật khẩu camera |
| `MAX_SOURCES` | 8 | số camera RTSP đọc cùng lúc |
| `STREAM_FPS` | 5 | mặc định của dịch vụ AI; app đặt tốc độ riêng cho từng camera ở trang Camera (nhận diện 10, hình trực tiếp 25 khung/giây) |
| `AI_MAX_PARALLEL` | 3 | số khung suy luận đồng thời; máy yếu đặt 2 |
| `COMPOSE_PROFILES` | trống | `rtsp-demo` bật camera giả `rtsp://rtsp-demo:8554/walk` (tài khoản demo trong `.env.example`) |

## Nâng cấp sang ID UUID v7 (migration `20261225200000_uuid_v7`)
Migration đổi **mọi** ID bản ghi đang có sang UUID v7, giữ nguyên liên kết; chạy tự động khi container web khởi động (`prisma migrate deploy`).
1. Sao lưu trước (xem "Sao lưu và khôi phục"). Muốn quay lại mã cũ thì phải khôi phục bản sao lưu này.
2. Migration khoá toàn bộ bảng trong một transaction; dữ liệu lớn thì mất vài phút, nên dừng kiosk và chạy lúc vắng.
3. Lỗi thì không có gì thay đổi, nhưng Prisma đánh dấu migration hỏng: sửa nguyên nhân (log Postgres có lỗi gốc), rồi `prisma migrate resolve --rolled-back 20261225200000_uuid_v7` và deploy lại.
4. Sau nâng cấp: phiên đăng nhập, link mời, kiosk đã kích hoạt vẫn dùng được; đường dẫn đã lưu chứa ID cũ (ví dụ `/people/<id cũ>`) trả 404; hệ thống ngoài có lưu `doorId`/`eventId` từ webhook phải cập nhật lại.
5. ID cũ của bản ghi đã xoá trước đó vẫn còn trong `AuditLog.target` (không còn gì để ánh xạ).

## Đưa lên Vercel

Một repo, một dự án Vercel, hai service khai trong `vercel.json`: `web` (Next.js, công khai) và `ai` (FastAPI trong `ai/`, không mở ra internet, `web` gọi qua service binding đặt vào `AI_URL`). Database là Neon Postgres (có pgvector). Vercel Services đang ở bản **Beta**.

### Trước khi làm: gói Hobby (miễn phí) KHÔNG được dùng thương mại
Vercel chỉ cho gói Hobby dùng cá nhân, phi thương mại ([Terms](https://vercel.com/terms), [Fair use](https://vercel.com/docs/limits/fair-use-guidelines)). Dùng cho công ty, cửa hàng, toà nhà thật thì phải lên Pro, hoặc tự chạy Docker trên server của bạn. Ngoài ra model phát hiện biển số YOLOv9 cần xác nhận giấy phép trước khi dùng thương mại, và dữ liệu khuôn mặt là dữ liệu cá nhân nhạy cảm.

### Bước 1: đưa mã lên git
1. Tạo tài khoản GitHub (nếu chưa có), tạo repository **Private**, KHÔNG tích thêm README.
2. Trong thư mục dự án:

        git branch -M main
        git remote add origin https://github.com/<ten-ban>/<ten-repo>.git
        git push -u origin main

3. Kiểm tra trên GitHub: không có file `.env` (đã nằm trong `.gitignore`).

### Bước 2: nối Vercel
1. Đăng ký [vercel.com](https://vercel.com) bằng tài khoản GitHub.
2. **Add New > Project**, chọn repo vừa đẩy.
3. **Root Directory** giữ là gốc repo; **Framework Preset** chọn **Services** (Vercel đọc `vercel.json`). Không sửa Build Command.
4. Chưa vội bấm Deploy nếu chưa có database và biến môi trường (bấm cũng được: build sẽ dừng và báo tên biến còn thiếu).

### Bước 3: tạo Postgres (Neon)
1. Trong dự án Vercel: **Storage > Create Database > Neon** (Marketplace), chọn region gần region của hàm (mặc định `iad1`, Washington D.C.).
2. Nối vào dự án cho cả Production (và Preview nếu dùng). **Không đặt prefix** cho tên biến: app cần đúng `DATABASE_URL` (có pool) và `DATABASE_URL_UNPOOLED` (cho migration).
3. Extension `vector` do migration tự tạo, không cần làm tay.

Preview dùng chung database với Production thì mỗi lần build nhánh khác cũng chạy migration lên dữ liệu thật. Bật "database branch cho Preview" khi nối Neon, hoặc không cấp biến database cho Preview.

### Bước 4: biến môi trường
**Settings > Environment Variables** (biến dùng chung cho cả hai service):

| Biến | Bắt buộc | Giá trị |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | có | Neon tự đặt |
| `ADMIN_EMAIL` | có | email đăng nhập quản trị |
| `ADMIN_PASSWORD` | có | từ 12 ký tự |
| `AI_TOKEN` | có | `openssl rand -hex 32` |
| `CRON_SECRET` | có | `openssl rand -hex 32` (một chuỗi khác) |
| `CAMERA_SECRET` | không | chỉ cần để lưu mật khẩu camera RTSP; RTSP **không chạy trên Vercel** nên `MAX_SOURCES`, `STREAM_FPS`, `AI_MAX_PARALLEL`, `COMPOSE_PROFILES` không dùng ở đây |
| `APP_TIMEZONE` | không | `Asia/Ho_Chi_Minh` |
| `SEED_DEMO` | không | chỉ đặt `true` khi muốn dữ liệu mẫu để trình diễn |
| `FACE_MATCH_THRESHOLD` | không | để trống: mỗi model có ngưỡng riêng. Đã từng đặt `0.363` thì xoá biến này |
| `ENROLL_MIN_PHOTOS` | không | mặc định `5`: số ảnh đạt tối thiểu khi đăng ký (trình duyệt kiểm từng ảnh qua `/api/enrollments/check`) |
| `FACE_MATCH_MARGIN`, `EVENT_RETENTION_DAYS`, `WORK_START`, `WORK_END` | không | xem `.env.example` |
| `MODEL_FACE_DETECT`, `MODEL_FACE_EMBED`, ... | không | đổi model, xem dưới |

Không đặt `AI_URL` (binding tự đặt), `COOKIE_SECURE` (tự bật trên Vercel), `AI_AUTO_DOWNLOAD`, `MODELS_DIR`. Giữ bật **Automatically expose System Environment Variables** (mặc định): app nhận biết Vercel qua biến `VERCEL`.

### Bước 5: deploy và kiểm tra
1. Bấm **Deploy** (hoặc **Redeploy**). Web build chạy: `prisma generate`, `prisma migrate deploy`, seed vai và admin (chạy lại không nhân đôi), `next build`. AI build tải 6 model (7 tệp, khoảng 76 MB) và kiểm sha256.
2. Mở `https://<du-an>.vercel.app/api/health`: phải ra `{"status":"ok"}`.
3. Đăng nhập bằng admin. Dashboard phải hiện "Dịch vụ AI: hoạt động" (lần đầu có thể mất vài giây khởi động, tải lại trang).
4. **Giám sát > Tải ảnh** một ảnh khuôn mặt để thử nhận diện. Webcam chạy được vì Vercel có HTTPS.
5. **Settings > Cron Jobs**: thấy `/api/cron/purge`. Thử `curl -i https://<du-an>.vercel.app/api/cron/purge` phải trả 401.

Từ đó mỗi lần `git push` lên `main` là Vercel tự deploy. Đổi `ADMIN_PASSWORD` về sau KHÔNG đổi mật khẩu tài khoản đã tạo: đổi trong app (mục Người dùng).

## Chống giả mạo thụ động ở cửa: hiệu chỉnh trước khi chặn

Model chấm mỗi khung mặt ở kiosk: điểm 0..1, càng cao càng giống người thật. Đây là lớp phụ, **không** thay được bảo vệ, khoá cơ hay thử thách quay đầu. Đổi biến trong `.env` rồi `docker compose up -d` (Vercel: Project Settings rồi Redeploy).

| `KIOSK_PASSIVE_MODE` | Hành vi |
|---|---|
| `monitor` (mặc định) | chỉ ghi điểm vào sự kiện, không chặn ai |
| `enforce` | điểm dưới `KIOSK_PASSIVE_MIN` thì từ chối (lý do "không qua kiểm người thật"); thiếu hoặc lỗi model thì không mở cửa, kiosk hiện "Tạm ngưng" |
| `off` | không chấm |

Giá trị gõ sai được hiểu là `enforce` (hướng chặt).

**Các bước hiệu chỉnh** (làm với đúng camera, đúng vị trí và ánh sáng của từng cửa):
1. Để `monitor` vài ngày cho người thật ra vào, gồm sáng, tối, ngược nắng, đeo kính.
2. Tự tấn công: đưa trước kiosk ảnh in (giấy thường, giấy ảnh), ảnh và video trên điện thoại, máy tính bảng, màn hình, ở nhiều khoảng cách; ghi lại giờ thử để tách khỏi người thật. Mỗi lần cách nhau hơn 30 giây, vì lượt lặp được gộp và chỉ giữ điểm lượt đầu.
3. Xem "Điểm người thật" ở trang Sự kiện, hoặc xuất CSV (cột "Điểm chống giả mạo thụ động"). Chỉ người có quyền xem sự kiện thấy; kiosk không hiện.
4. Chọn `KIOSK_PASSIVE_MIN` nằm giữa nhóm người thật (phía thấp) và nhóm giả (phía cao). Hai nhóm chồng nhau nhiều thì đừng bật `enforce` cho cửa đó.
5. Bật `enforce`, theo dõi số người thật bị từ chối trong tuần đầu.

Ngưỡng mặc định 0,5 **chưa được hiệu chỉnh** với người thật trước camera thật.

**Đã đo (2026-12-25, chỉ là kiểm tiền xử lý, không phải độ chính xác):**

| Ảnh | Điểm |
|---|---|
| Ảnh mẫu của nguồn: 1 người thật / 2 giả | 1,00 / 0,23 và 0,00 |
| 7 mặt trong ảnh nhóm NASA | 0,99 đến 1,00 |
| 3 ảnh chân dung NASA (ảnh studio cũ đã quét) | 0,38 / 0,59 / 0,93 |
| 8 ảnh **giả lập bằng phần mềm** chụp lại màn hình/giấy | 6 ảnh từ 0,00 đến 0,22; 2 ảnh lọt: 0,59 và 0,85 |

Ảnh giả lập không thay được màn hình và giấy thật. Model không được thiết kế cho mặt nạ 3D, và một video chất lượng cao có thể qua.

**Nguồn model:** MiniFASNet V2 + V1SE của [Minivision Silent-Face-Anti-Spoofing](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing) (Apache-2.0), bản ONNX do [yakhyo/face-anti-spoofing](https://github.com/yakhyo/face-anti-spoofing) (Apache-2.0) xuất, ghim sha256. Đã đối chiếu trọng số Conv trong ONNX với tệp gốc của Minivision (tỉ lệ theo từng kênh do gộp BatchNorm), đọc byte, không nạp pickle. Minivision không công bố dữ liệu huấn luyện.

## Hạn chế khi chạy serverless
- **Model cố định**: không tải, đổi, tải lên hay xoá model trong app (không giữ được). Đổi bằng biến `MODEL_<TÁC_VỤ>` (mã model xem trong `ai/app/catalog.py`, chỉ model dựng sẵn) rồi Redeploy. Đổi model nhúng mặt thì sau khi Redeploy vào trang Model bấm **Tạo lại đặc trưng** (từ ảnh đã lưu, không phải đăng ký lại); trước đó không ai vào được. Model tự tải lên chỉ dùng được ở bản Docker.
- **Model khuôn mặt lớn** (`adaface-ir101` 249 MB, `w600k-r50` 166 MB) không được đóng vào gói build; hàm AI tự tải vào `/tmp` ở mỗi lần khởi động nguội. Việc này có thể vượt thời gian chờ (kiosk báo tạm ngưng tới khi tải xong) và w600k_r50 cần gần 470 MB trên `/tmp` (giới hạn 500 MB). **Không khuyến nghị dùng trên Vercel**, chưa thử thật; cần model lớn thì chạy `ai` trên máy chủ riêng (mục dưới). Cả hai chỉ được dùng phi thương mại.
- **Thân request tối đa 4,5 MB** ([giới hạn](https://vercel.com/docs/functions/limitations#request-body-size)): trình duyệt tự thu nhỏ ảnh đăng ký và khung webcam; không tải model lớn qua web.
- **Khởi động nguội**: request đầu sau lúc nghỉ chậm hơn (nạp model). CPU Hobby 1 vCPU / 2 GB.
- **Đếm vào/ra qua vạch** giữ trạng thái trong bộ nhớ của hàm AI: nhiều bản chạy song song hoặc khởi động lại thì số đếm có thể thiếu. Cần chính xác thì chạy `ai` trên máy chủ riêng.
- **Gói Hobby**: mỗi tháng 4 giờ Active CPU, 360 GB-giờ bộ nhớ, 1 triệu lượt gọi; vượt thì bị tạm dừng ([Hobby](https://vercel.com/docs/plans/hobby)). Nhận diện webcam liên tục tốn CPU rất nhanh (mỗi khung vài trăm ms CPU: ước lượng chỉ được vài giờ giám sát mỗi tháng). Cron Hobby tối đa 1 lần/ngày, chạy bất kỳ lúc nào trong giờ đó; log giữ 1 giờ.
- **Neon Free**: 1 GB lưu trữ mỗi dự án, ngủ sau 5 phút không dùng ([bảng giá](https://neon.com/pricing)). Ảnh sự kiện lưu trong DB nên hãy giữ `EVENT_RETENTION_DAYS` nhỏ.

## Phương án dự phòng: chạy AI ở nơi khác
Dùng khi Services (Beta) lỗi, gói AI không build được, hoặc hết hạn mức CPU.

1. Chạy `ai` ở máy có Docker (VPS, Render, hoặc Mac qua tunnel **HTTPS** như Cloudflare Tunnel):

        docker build -t ai-camera-ai ./ai
        docker run -d --restart unless-stopped -p 127.0.0.1:8000:8000 -e AI_TOKEN=<khoa-dai> -e AUTO_DOWNLOAD=true -v ai-models:/models ai-camera-ai

   Chỉ đưa ra internet qua HTTPS; `AI_TOKEN` là lớp bảo vệ duy nhất.
2. Thay toàn bộ `vercel.json` bằng:

        {
          "$schema": "https://openapi.vercel.sh/vercel.json",
          "framework": "nextjs",
          "buildCommand": "npm run build:vercel",
          "crons": [{ "path": "/api/cron/purge", "schedule": "0 19 * * *" }]
        }

   Tạo thêm file `.vercelignore` có một dòng `ai` để Vercel không coi thư mục AI là một phần của web.
3. Trong Vercel: đặt **Framework Preset** là Next.js, thêm biến `AI_URL=https://<may-ai>` và `AI_TOKEN` trùng với máy AI, rồi Redeploy.

Cách này giữ được quản lý model trong app (trừ tải file lớn hơn 4 MB qua web: chép thẳng vào máy AI bằng cách tải lên từ bản Docker). AI tắt hoặc `AI_URL` sai thì app vẫn đăng nhập và xem dữ liệu được, hiện "mất kết nối".

## Chưa kiểm chứng (vì chưa deploy thật)
- Vercel nhận `vercel.json` Services (đã đối chiếu JSON schema, chưa build trên Vercel), gồm `root: "."`, khoá `functions` của service `ai` và việc hai service build song song.
- Thư mục `ai/models` tạo lúc build có được đóng gói vào hàm hay không. Nếu không, AI tự tải vào `/tmp` ở lần dùng đầu (đã thử ở máy), khi đó khởi động nguội chậm hơn nhiều.
- Dung lượng gói AI đo trên container linux/amd64: thư viện khoảng 333 MB + model khoảng 76 MB, dưới giới hạn 500 MB; con số thật do Vercel tính có thể khác.
- OpenCV/ONNX Runtime chạy trên môi trường hàm của Vercel; tốc độ thật; dạng URL của binding; cron gọi thật; tích hợp Neon và tên biến.

## Lên server riêng bằng Docker (chưa thực hiện)
1. Máy Linux có Docker; bản đầu 4 vCPU, 8 GB là đủ cho vài camera trình duyệt (ước lượng, chưa đo tải).
2. Tạo `.env` theo `.env.example` với mật khẩu và `AI_TOKEN` mới; `SEED_DEMO=false`, `COOKIE_SECURE=true`.
3. Đặt reverse proxy HTTPS (Caddy/Nginx) trước cổng web, giới hạn cỡ request; proxy phải ghi đè `X-Forwarded-For`, `X-Real-IP` (dùng để giới hạn đăng nhập theo IP). **Trình duyệt chỉ cho dùng webcam qua HTTPS hoặc localhost.**
4. `docker compose up -d --build --wait`.
5. Dọn dữ liệu quá hạn tự chạy mỗi giờ trong tiến trình web (không cần cron).

### Mở rộng cho hệ thống lớn
- `ai` tách sang máy GPU (đổi `AI_URL`, dùng onnxruntime-gpu), nhân bản nhiều bản; bộ đếm vào/ra giữ trong bộ nhớ nên phải định tuyến dính theo camera hoặc chuyển sang Redis.
- PostgreSQL dùng dịch vụ quản lý có pgvector; thêm index HNSW khi mẫu khuôn mặt lên hàng chục nghìn.
- Camera RTSP: worker riêng gọi cùng API `/analyze`.
- Ảnh sự kiện chuyển từ DB sang object storage.

## Trước khi mở cho người dùng
- [ ] Mật khẩu admin mới, HTTPS, `SEED_DEMO` tắt
- [ ] Database không mở ra internet (Neon: giữ kín chuỗi kết nối)
- [ ] Sao lưu chạy được và đã thử khôi phục
- [ ] Xác nhận giấy phép model biển số, gói Vercel phù hợp, có thông báo và chính sách dữ liệu khuôn mặt

## Sao lưu và khôi phục
    docker compose exec -T db pg_dump -U app -Fc app > backup.dump
    docker compose exec -T db pg_restore -U app -d app --clean --if-exists < backup.dump

Neon: `pg_dump "$DATABASE_URL_UNPOOLED" -Fc > backup.dump`. File sao lưu chứa dữ liệu khuôn mặt: mã hoá và giới hạn người đọc.

## Quay lại bản trước
Docker: `git checkout <commit>` rồi `docker compose up -d --build --wait`. Vercel: Deployments > chọn bản cũ > Instant Rollback (Hobby chỉ lùi được một bản). Migration đã chạy không tự lùi: khôi phục từ bản sao lưu.

## Theo dõi
`/api/health`, trạng thái AI trên Dashboard, log (`docker compose logs` hoặc Vercel Logs).
