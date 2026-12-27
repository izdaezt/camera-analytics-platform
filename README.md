# AI Camera Analytics

Nền tảng phân tích camera: **nhận diện khuôn mặt** để kiểm soát ra vào, **nhận diện biển số xe** và **đếm người, cảnh báo đông**. Dùng webcam của máy (hoặc ảnh tải lên), giao diện tiếng Việt và tiếng Anh, chạy bằng Docker trên máy của bạn hoặc deploy lên Vercel.

## Tính năng

- **Giám sát trực tiếp:** khung nhận diện trên hình, Cho phép / Từ chối / Không xác định, số người hiện tại, đếm vào/ra qua vạch.
- **Đăng ký khuôn mặt:** chụp webcam hoặc tải ảnh, giới hạn thời gian và khung giờ được vào, xoá người là xoá cả ảnh mẫu và vector.
- **Đăng ký biển số:** chủ xe, trạng thái cho phép hoặc chặn, hạn dùng.
- **Đăng nhập và phân quyền:** tự tạo vai trò, cấp quyền theo từng chức năng.
- **Quản lý model:** tải về, chọn model đang dùng, tải lên file ONNX riêng.
- **Lượt người có ảnh (camera RTSP):** ở trang Giám sát, bấm vào số "Lượt người hôm nay" để xem giờ và ảnh từng lượt. Ảnh giữ theo `EVENT_RETENTION_DAYS`, chỉ người có quyền xem sự kiện thấy.
- **Dashboard và sự kiện:** biểu đồ theo giờ và ngày, lọc lịch sử, xuất CSV.
- **Cửa ra vào:** màn kiosk chỉ có camera và kết quả Mời vào / Không được vào, thử thách quay đầu chống ảnh tĩnh, quyền theo từng cửa, gửi lệnh mở tới thiết bị (webhook ký HMAC).
- **Tự đăng ký:** link mời kèm QR, người duyệt phê duyệt, khách có thời hạn.
- **Chấm công và cảnh báo:** tính từ lượt vào ra ở cửa.
- **Song ngữ:** chuyển VI/EN ngay trên giao diện.

## Tech stack

| Tầng | Công nghệ |
|---|---|
| Giao diện | Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Recharts |
| Server web | Server Actions và API Route của Next.js, Zod, sharp |
| Đăng nhập | Phiên lưu trong database, bcryptjs, vai trò và quyền |
| Database | PostgreSQL 18, pgvector, Prisma 7 |
| AI service | Python 3.12, FastAPI, ONNX Runtime (CPU), OpenCV |
| Hạ tầng | Docker Compose |
| Test | Playwright, `node:test`, pytest |

### Model AI mặc định

| Chức năng | Model | Giấy phép |
|---|---|---|
| Tìm khuôn mặt | YuNet 2023 | MIT |
| Nhận ra ai | SFace 2021 | Apache-2.0 |
| Đếm người | YOLOX-Tiny | Apache-2.0 |
| Tìm biển số | YOLOv9-T 384 | Xem lưu ý ở mục Hạn chế |
| Đọc biển số | CCT-S v2 (fast-plate-ocr) | MIT |
| Chống giả mạo ở cửa | MiniFASNet V2 + V1SE | Apache-2.0 |

### Model nhận ra ai (chọn ở trang Model)

| Model | Dung lượng | Ngưỡng khớp | Giấy phép |
|---|---|---|---|
| SFace 2021 (mặc định) | 37 MB | 0.50 | Apache-2.0 |
| SFace 2021 int8 | 9 MB | 0.50 | Apache-2.0 |
| AdaFace IR101 (chính xác nhất đã đo) | 249 MB | 0.40 | **Chỉ phi thương mại**, dùng thương mại phải mua giấy phép (Michigan State University) |
| InsightFace w600k_r50 (buffalo_l) | 166 MB (tải tệp nén 289 MB) | 0.40 | **Chỉ phi thương mại**, dùng thương mại phải mua giấy phép (InsightFace) |
| Model tải lên (chỉ định dạng SFace) | | 0.50 | Người tải lên chịu trách nhiệm |

Đổi model thì trang Model tự tạo lại đặc trưng từ ảnh đã lưu, không phải đăng ký lại. Giữ trang mở tới khi xong; người chưa được tạo lại thì không vào được. Bị gián đoạn thì bấm **Tạo lại đặc trưng**. Số đo độ chính xác: [docs/FACE-MODELS.md](docs/FACE-MODELS.md).

Khi nhận diện, mỗi người được so bằng mẫu trung bình của các ảnh đã lưu. Nếu người giống nhất chỉ hơn người thứ hai dưới `FACE_MATCH_MARGIN` thì **không cho vào**, sự kiện ghi "Giống hai hồ sơ" kèm mã hai người. Một người đăng ký hai hồ sơ sẽ bị chặn như vậy: xoá hồ sơ thừa.

## Kiến trúc

```
Trình duyệt (webcam) ──► web (Next.js) ──► ai (FastAPI + ONNX)
                             │
                             └──► db (PostgreSQL + pgvector)
```

- Trình duyệt lấy khung hình từ camera và gửi về `web` (Docker trên macOS không truy cập được webcam).
- `web` kiểm tra quyền, so khớp với dữ liệu đã đăng ký và ghi sự kiện.
- `ai` chỉ chạy model, không nối database và không mở cổng ra ngoài.

## Cách chạy

### Yêu cầu

- Docker Desktop đang chạy.
- Có mạng ở lần chạy đầu (build image, tải font và model).
- Trình duyệt có quyền dùng camera. Đã test tự động trên Chromium.

### 1. Tạo file cấu hình

Nếu đã có file `.env` thì bỏ qua bước này.

```bash
cp .env.example .env
```

Mở `.env` và điền:

| Biến | Cần điền |
|---|---|
| `DB_PASSWORD` | Chuỗi ngẫu nhiên, ví dụ lấy từ `openssl rand -hex 16` |
| `DATABASE_URL` | Thay `<DB_PASSWORD>` bằng giá trị ở trên |
| `AI_TOKEN` | Chuỗi ngẫu nhiên khác, ví dụ `openssl rand -hex 24` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Tài khoản quản trị tạo ở lần chạy đầu |

### 2. Khởi động

```bash
docker compose up -d --build --wait
```

Mở http://localhost:3100 (đổi cổng bằng `WEB_PORT`) và đăng nhập bằng tài khoản ở bước 1.

### 3. Thử nhanh

1. Vào **Model**, kiểm tra các model mặc định đã ở trạng thái "Đã cài" (chúng tự tải khi khởi động).
2. Vào **Khuôn mặt**, thêm người, chụp bằng webcam, tick đồng ý rồi lưu.
3. Vào **Giám sát**, bấm **Bật webcam** và cho phép trình duyệt dùng camera.

Với biển số, đưa ảnh xe trước webcam hoặc dùng "Tải ảnh để nhận diện".

### Lệnh thường dùng

```bash
docker compose logs -f web ai     # xem log
docker compose stop               # dừng, giữ dữ liệu
docker compose down -v            # XOÁ toàn bộ dữ liệu và model
```

## Chạy trên Windows không cần Docker

Không cần quyền admin, không cần cài sẵn gì. Lần đầu cần mạng: script tải Node.js, PostgreSQL, pgvector và uv vào `.local/`, Python 3.12 do uv quản lý, rồi cài thư viện và build.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\local.ps1 start
```

Từ lần sau chỉ cần nhấp đúp `start.cmd` ở thư mục gốc (không build lại).

Đã cài Node.js 24 trên máy thì dùng được `npm run local` (không build lại), `npm run local:build` và `npm run local:stop`.

Mở http://localhost:3100. Chưa có `.env` thì script tự tạo với mật khẩu ngẫu nhiên; tài khoản quản trị là `ADMIN_EMAIL` và `ADMIN_PASSWORD` trong file đó.

| Lệnh (thay `start` ở trên) | Tác dụng |
|---|---|
| `start` | Build lại và khởi động (chạy lại sau khi sửa mã hoặc khởi động lại máy) |
| `start -SkipBuild` | Khởi động, dùng bản build web lần trước |
| `status` | Xem dịch vụ nào đang chạy |
| `logs` | Xem log gần nhất |
| `stop` | Dừng, giữ dữ liệu |

- Dịch vụ AI tự chạy trên GPU (DirectML, giải mã DXVA2) nếu máy có card DirectX 12; không được thì dùng CPU. Tắt: `AI_DEVICE=cpu` trong `.env`. Số đo: [docs/DEPLOY.md](docs/DEPLOY.md).
- Database nằm ở `.local/pgdata`, model ở `ai/.models`. Dữ liệu **tách riêng** với bản Docker. Xoá toàn bộ dữ liệu: `stop` rồi xoá `.local/pgdata`.
- Dùng PostgreSQL 16 (bản Docker dùng 18) vì conda-forge chưa có pgvector cho 18 trên Windows.
- Cổng đổi bằng `WEB_PORT`, `AI_PORT` (mặc định 8010), `DB_PORT` trong `.env`.
- Camera RTSP giả (`rtsp-demo`) chỉ có ở bản Docker; camera RTSP thật thì thêm ở trang Camera như thường.

## Cấu hình thêm

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SEED_DEMO` | `true` trong file mẫu | Nạp dữ liệu mẫu, tắt khi chạy thật |
| `APP_TIMEZONE` | `Asia/Ho_Chi_Minh` | Múi giờ cho khung giờ ra vào và biểu đồ |
| `FACE_MATCH_THRESHOLD` | trống | Trống = ngưỡng riêng của model (bảng trên); đặt số thì ghi đè cho mọi model. `.env` cũ còn `0.363` thì xoá đi |
| `FACE_MATCH_MARGIN` | `0.05` | Khoảng cách tối thiểu giữa người giống nhất và người thứ hai, `0` = tắt |
| `EVENT_RETENTION_DAYS` | `30` | Số ngày giữ sự kiện |
| `AI_AUTO_DOWNLOAD` | `true` | Tự tải model mặc định khi khởi động |
| `COOKIE_SECURE` | `false` | Đặt `true` khi chạy sau HTTPS |

## Cấu trúc thư mục

```
ai/          AI service (Python) và test của nó
src/app/     Trang, server action, API
src/lib/     Nghiệp vụ, truy vấn, phân quyền
prisma/      Schema, migration, dữ liệu mẫu
tests/       Unit test phần web
e2e/         Test trên trình duyệt
docs/        Tài liệu dự án
```

## Mở cửa đầu tiên

1. Vào **Cửa**, tạo cửa (hoặc dùng cửa demo), tạo link kích hoạt và mở trên máy đặt ở cửa.
2. Người cần vào: thêm ở **Khuôn mặt**, hoặc gửi link mời ở **Đăng ký chờ duyệt** rồi duyệt.
3. Đứng trước kiosk, nhìn thẳng rồi quay đầu theo hướng dẫn.

## Deploy lên Vercel

Xem [docs/DEPLOY.md](docs/DEPLOY.md). Gói Hobby của Vercel không được dùng cho mục đích thương mại.

## Chạy test

Cần Node.js 24 trở lên.

```bash
npm ci
npm run typecheck
npm test
npx playwright install chromium
npm run e2e          # cần app đang chạy
```

> E2E tạo và xoá dữ liệu trên database đang chạy. Đừng chạy trên database có dữ liệu thật.

Test của AI service:

```bash
docker compose run --rm --no-deps --user root -v "$PWD/ai:/src" -w /src ai \
  sh -c 'pip install -q -r requirements-dev.txt && cp -r /models /tmp/m && MODELS_DIR=/tmp/m AUTO_DOWNLOAD=false python -m pytest -q -p no:cacheprovider'
```

## Hạn chế

- **Chống giả mạo còn hạn chế:** kiosk cửa có thử thách quay đầu và model chấm ảnh in/màn hình (mặc định chỉ ghi điểm, chưa chặn; xem `docs/DEPLOY.md`), vẫn có thể bị qua mặt. Màn Giám sát không chống giả mạo. Không dùng làm khoá cửa duy nhất.
- Biển số chưa được đo ban đêm, xe đang chạy, chụp xéo hoặc ở xa.
- Chưa hỗ trợ camera IP/RTSP. Mở cửa mới ở mức gửi webhook, chưa thử với rơ-le thật.
- Bản v2 chưa được rà bảo mật độc lập, chưa dùng cho cửa thật.
- Model tìm biển số mặc định được huấn luyện bằng mã GPL-3.0, cần xác nhận pháp lý trước khi dùng thương mại. Có thể đổi sang LPD-YuNet (Apache-2.0) ở trang Model, độ chính xác thấp hơn.
- Khuôn mặt là dữ liệu cá nhân nhạy cảm: cần thông báo tại nơi đặt camera và có chính sách riêng tư trước khi dùng thật.

## Tài liệu

- [Yêu cầu và tiêu chí nghiệm thu](docs/PRD.md), [bản v2](docs/PRD-v2.md)
- [Kiến trúc](docs/ARCHITECTURE.md)
- [Bàn giao và hướng dẫn sử dụng](docs/HANDOVER.md)
- [Deploy và vận hành](docs/DEPLOY.md)
- [Kết quả test](docs/TEST_REPORT.md)
- [Bảo mật](docs/SECURITY.md)
