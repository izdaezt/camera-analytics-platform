# AI Camera Analytics: kiến trúc

## Stack và lý do
- web: Next.js 16, React 19, Prisma 7, Tailwind 4, shadcn/ui (khung có sẵn).
- ai: Python 3.12, FastAPI, ONNX Runtime, OpenCV. Mặc định CPU trong Docker; GPU (CoreML trên macOS ngoài Docker, CUDA trên Linux) chọn bằng `AI_DEVICE`, giải mã phần cứng bằng `AI_DECODE` (xem DEPLOY.md). Tách riêng để nhân bản.
- db: PostgreSQL 18 + pgvector (so khớp khuôn mặt ngay trong DB).
- Webcam: trình duyệt `getUserMedia` → khung JPEG (cạnh dài ≤ 960) → `POST /api/analyze`, gửi khung kế khi đã có kết quả (không dồn hàng). Docker trên Mac không thấy webcam.
- Model lưu ở volume `models`; AI giữ trạng thái model đang dùng ở đó.

```
Trình duyệt ──► web (quyền, khớp DB, ghi sự kiện) ──► ai (chỉ suy luận, không nối DB) 
                  └──► PostgreSQL + pgvector
```
Embedding không bao giờ gửi xuống trình duyệt. `ai` không mở cổng ra máy chủ, mọi request cần header `X-AI-Token` = env `AI_TOKEN` (trừ `/health`).

## Mô hình dữ liệu
`prisma/schema.prisma`. `FaceSample.embedding` là `vector` không cố định chiều, luôn lọc theo `modelId`; đọc/ghi bằng `$queryRaw`/`$executeRaw` có tham số.

## Chuẩn ID
Mọi ID bản ghi là **UUID v7** (cột `uuid`, Prisma `@default(uuid(7))`), khoá ngoại cùng kiểu, gồm cả bảng nối `_CameraToCameraGroup`. SQL thuần tự truyền id bằng `uuidv7()` và ép `::uuid` (`src/lib/ids.ts`).
- Đầu vào: mọi id từ URL, form, action phải qua `isUuid` hoặc `idSchema` trước khi truy vấn (cột `uuid` làm Postgres lỗi với chuỗi lạ). Route: id sai dạng trả 404 (`[id]`, `cameraId`) hoặc 400 (`/api/monitor?group=`, `challengeId`); trang: 404; action: thông báo lỗi; bộ lọc `?cameraId=` của sự kiện: bỏ qua.
- Không phải ID bản ghi: `Session.id` (sha256 token), `RateLimit.key`, khoá ghép, `modelId` và id model (chữ), `stream_id` và id nguồn `/sources` của AI (chuỗi), token link mời/thiết bị, khoá `test_`/`remote_` của webhook.
- `DoorDelivery.key` (duy nhất) chống gửi trùng: `unlock_<eventId>`, `test_<ngẫu nhiên>`, `remote_<ngẫu nhiên>`.
- Dữ liệu mẫu dùng `stableUuidv7(khoá, createdAt)` để seed chạy lại không nhân đôi.

## Hợp đồng web ↔ ai (HTTP, `AI_URL`)
Box luôn là `[x, y, w, h]` chuẩn hoá 0..1. Lỗi: `{"detail": "thông báo tiếng Việt"}` với 400/401/404/409/422.

| Endpoint | Vào | Ra |
|---|---|---|
| GET /health | | `{"status":"ok\|degraded","degraded":[id model đang chạy CPU vì GPU lỗi],"device":"cpu\|coreml\|cuda","decode":"cpu\|videotoolbox\|cuda","models":{id: thiết bị thật của model đã nạp}}` (không cần token) |
| GET /models | | `{"models":[{id, task, name, description, license, sizeBytes, installed, active, builtin, downloading, progress (0..1), error, threshold: number\|null}]}` (`threshold`: ngưỡng cosine, chỉ model nhúng mặt) task ∈ face_detect, face_embed, person_detect, plate_detect, plate_ocr, face_liveness (chỉ model dựng sẵn, không nhận tải lên) |
| POST /models/{id}/download | | 202, tải nền, kiểm tra sha256 |
| POST /models/{id}/activate | | 200 (409 nếu chưa cài) |
| DELETE /models/{id} | | 200 (409 nếu đang dùng); model upload thì xoá cả mục |
| POST /models/upload | multipart `file` (.onnx ≤ 500 MB), `task`, `name` | `{id}`; kiểm tra nạp được và đúng dạng vào/ra của tác vụ, sai thì 422 |
| POST /analyze | multipart `image`, `features` ("face,plate,crowd"), `stream_id`, `line` (tuỳ chọn, số 0..1 = vị trí x của vạch dọc), `liveness` (tuỳ chọn, "1" = chấm người thật) | `{width, height, faces:[{box, score, embedding:number[], modelId, threshold, liveness?: number\|null}], plates:[{box, text, score, ocrScore}], persons: null \| {count, boxes:[{box, score, trackId}], in, out}, unavailable:["face"...], tookMs}` |

`in`/`out`: số lượt MỚI ở khung này; "vào" = tâm đi từ trái sang phải qua vạch. Bám đối tượng theo `stream_id` trong bộ nhớ, hết hạn sau 60 giây. `text` biển số chỉ gồm A-Z0-9. Feature thiếu model thì nằm trong `unavailable`, không lỗi cả request.

## Hợp đồng trong web
Kiểu dữ liệu và chữ ký: `src/lib/contracts.ts` (nguồn đúng duy nhất). Quyền: `src/lib/permissions.ts`, kiểm tra bằng `requirePermission` (trang, action) hoặc `apiUser` (route).

### Route (Backend)
| Route | Quyền | Vào → ra |
|---|---|---|
| POST /api/analyze | quyền `live.*` tương ứng từng feature (403 nếu không có feature nào; feature không quyền bị bỏ) | multipart `image`, `cameraId`, `features`, `streamId` → `AnalyzeResult`. Camera RTSP: 409 với mọi `source` |
| GET /api/events/[id]/snapshot | events.view | JPEG |
| GET /api/faces/[id]/photo | faces.view | JPEG (id = FaceSample) |
| GET /api/events/export | events.view | CSV theo query của trang sự kiện; quá 10.000 dòng thì cắt, thêm dòng báo ở cuối và header `X-Truncated` |
| GET /api/models | models.manage | `ModelInfo[]` (poll tiến trình) |
| POST /api/models/upload | models.manage | multipart `file`, `task`, `name` → `ActionResult` |

API: 401 chưa đăng nhập, 403 thiếu quyền, lỗi `{"error": "..."}`. Route thay đổi dữ liệu phải từ chối request khác Origin.

### Server action và truy vấn
Theo `contracts.ts`: truy vấn đọc ở `src/lib/queries.ts`, action ở `src/app/actions/<nhom>.ts`.

## Phân quyền file (khi nhiều agent làm song song)
| Vai | Được sửa |
|---|---|
| AI | `ai/**` |
| Backend | `src/lib/**` (trừ contracts.ts, permissions.ts, auth.ts, db.ts), `src/app/api/**`, `src/app/actions/**`, `prisma/seed.ts`, `tests/**` |
| Frontend | `src/app/**` (trừ api, actions), `src/components/**`, `src/app/globals.css`, `package.json`, `package-lock.json`, `components.json`, `e2e/**` |
| Chỉ phiên chính | `prisma/schema.prisma`, migration, compose, Dockerfile, `.env*`, docs |

## Quyết định kiến trúc
- Một tổ chức; khi lên hệ thống lớn: nhân bản `ai`, thêm worker RTSP gọi cùng `/analyze`, tracker chuyển ra Redis hoặc định tuyến dính theo `stream_id`, giới hạn đăng nhập chuyển ra DB.

## v2 (xem PRD-v2.md)

### Phần dùng chung đã có, các module chỉ gọi
| File | Dùng để |
|---|---|
| `src/i18n/{core,server,client}` + `src/i18n/messages/<module>.ts` | song ngữ: `defineMessages`, `getT`, `useT`, `useLocale`, `LanguageSwitch` |
| `src/lib/rate.ts` | `hit(key,max,windowMs)`, `clearHits` (lưu DB) |
| `src/lib/door-types.ts`, `door-access.ts` | mã lý do, `canEnterDoor(personId, doorId)` |
| `src/lib/door-hooks.ts` | `onDoorEvent(eventId)` — M4 hiện thực |
| `src/lib/enrollment-retention.ts` | `purgeEnrollments` — M3 hiện thực |
| `ai` `/analyze` | mỗi mặt có thêm `landmarks` 5 điểm (mắt, mắt, mũi, miệng, miệng) 0..1 |

### Sự kiện ở cửa
`Event{type: DOOR, source: KIOSK, doorId, decision: GRANTED|DENIED|UNKNOWN, reasonCode, liveness, livenessScore?, personId?, label, snapshot}`.

**Chống giả mạo thụ động:** kiosk xin `/analyze` chấm từng khung (`liveness` 0..1, `null` = thiếu model hoặc lỗi), lấy trung vị của lượt làm `livenessScore`. `KIOSK_PASSIVE_MODE` (`src/lib/liveness.ts`): `monitor` chỉ ghi; `enforce` dưới `KIOSK_PASSIVE_MIN` thì `LIVENESS_FAILED`, không có điểm thì trả 503 (kiosk tạm ngưng); `off` không chấm. Điểm không bao giờ gửi về kiosk.
Kiosk tạo event rồi `await onDoorEvent(id)`. Chấm công chỉ tính `type=DOOR, source=KIOSK, decision=GRANTED`; chiều lấy từ `door.direction`.

### Trang
M2: `/doors` (quản lý, kích hoạt), `/kiosk`. M3: `/enrollments`, `/join/[token]`, `/doors/[id]/access`. M4: `/attendance`, `/alerts`, `/doors/[id]/webhook`.
Trang cửa (M2) chỉ link tới `/doors/[id]/access` và `/doors/[id]/webhook`, không import component của module khác.

### Triển khai Vercel
Một repo, `vercel.json` kiểu Services: `web` (Next.js, gốc repo) và `ai` (FastAPI, `ai/`, không mở ra ngoài, gọi qua binding đặt vào `AI_URL`). Postgres: Neon (pgvector).

## v4: camera RTSP, nhóm, đếm lượt người

**Dữ liệu:** `Camera.source` (BROWSER | RTSP), `rtspUrl` (không chứa user/mật khẩu), `rtspUser`, `rtspSecret` (AES-256-GCM, khoá suy từ env `CAMERA_SECRET`, dạng `v1.<iv>.<tag>.<cipher>` base64url; hàm ở `src/lib/camera-secret.ts`). `CameraGroup` n-n `Camera`. `PeopleDaily(cameraId, day "YYYY-MM-DD" theo APP_TIMEZONE, total)`.

**AI service (một tiến trình, trạng thái trong bộ nhớ):**
- `PUT /sources` JSON `{"sources":[{"id","url","username","password"}],"acks":{id:{"run","people","sighting"}}}` = trạng thái mong muốn: mở nguồn mới, dừng nguồn thiếu, mở lại nguồn đổi cấu hình; rỗng = dừng hết. Trả `{"sources":[{"id","state":"connecting|running|error","error":str|null,"count":int,"run":str,"people":int,"newPeople":int,"sightings":[{"seq","at","image","box":[x,y,rộng,cao]}],"width","height","updatedAt":epoch_giây}]}`. Lượt và ảnh được giữ tới khi web xác nhận đã lưu: `newPeople` = `people` (tổng của bộ đếm `run`) trừ phần đã ack; `sightings` tối đa 32 ảnh chưa ack mỗi lần, AI giữ tối đa 100. Web ack ở lần gọi sau, chỉ phần đã ghi vào database. Web khởi động lại đúng giữa hai lần thì AI gửi lại phần đó; bảng `MonitorMark(cameraId, run, people, sighting)`, ghi cùng transaction với `PeopleDaily` và `PersonSighting`, giữ mốc đã ghi nên không cộng trùng. Đổi cấu hình camera giữ nguyên bộ đếm; khởi động lại dịch vụ AI thì mất phần chưa ack. Không gửi `acks` (web cũ): đọc xong là xoá. Tối đa 1024 nguồn mỗi lần, quá `MAX_SOURCES` thì từng nguồn thừa báo lỗi. `error` là câu chung, không chứa URL hay mật khẩu. Chỉ nhận scheme rtsp/rtsps.
- `GET /sources/stream?ids=a,b` → luồng gói `dòng JSON {id,size,boxes,analyzed,runs}` + JPEG (rộng 960), tối đa 60 giây mỗi lượt. Khung được chọn và phát theo PTS của camera qua đệm 0,4 giây (`LIVE_DELAY`, tối đa 20 khung mỗi camera) nên đường truyền giao khung dồn cục vẫn phát đều; PTS thiếu thì dùng lúc đến. Hình trễ thêm 0,4 giây; khung bao được ghép theo lúc đọc của hình đang phát.
- `GET /sources/{id}/frame` → 200 `image/jpeg` khung mới nhất, header `X-Boxes` = JSON `[{"box":[x,y,w,h],"trackId":n}]` (toạ độ 0..1), `X-Count`; 404 nếu chưa có khung.
- `/analyze` với `crowd`: `persons` thêm `newPeople` cho stream đó.

**Web:** `src/instrumentation.ts` chạy vòng 1 giây (chỉ Docker/Node, không chạy khi có `VERCEL`): gửi camera RTSP đang dùng vào `PUT /sources`, ghi `CrowdSample`, sự kiện CROWD khi đạt ngưỡng (chống lặp như cũ), cộng `PeopleDaily`, lưu `PersonSighting`. Trình duyệt chỉ gọi web: `GET /api/cameras/[id]/frame` (quyền `live.crowd`) chuyển tiếp khung.

**Action** (`src/app/actions/cameras.ts`, quyền `cameras.manage`, trả `ActionResult`): `saveCamera` thêm `source`, `rtspUrl`, `rtspUser`, `rtspPassword` (trống = giữ), `clearPassword`; `saveCameraGroup` (form `id?`, `name`, `cameraIds` nhiều giá trị); `deleteCameraGroup(id)`.

**Truy vấn và route:** `listCameraSetup()`, `listCameraGroups()` (`src/lib/queries.ts`); `monitorGroups()`, `monitorStatus(groupId, locale)` (`src/lib/monitor-data.ts`); `GET /api/monitor?group=<id>` (quyền `live.crowd`) → `MonitorStatus`.

**Env:** `CAMERA_SECRET` (web, ít nhất 16 ký tự); `MAX_SOURCES` (8), `STREAM_FPS` (5), `AI_MAX_PARALLEL` (3) cho dịch vụ `ai`; `COMPOSE_PROFILES=rtsp-demo` bật camera RTSP giả. **RTSP không chạy trên Vercel** (không có tiến trình thường trực).
