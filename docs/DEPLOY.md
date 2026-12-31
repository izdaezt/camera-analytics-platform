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
| `RTSP_TRANSPORT` | `auto` | đường truyền hình từ camera: `auto`, `udp`, `tcp` (xem dưới) |
| `AI_MAX_PARALLEL` | 3 | số khung suy luận đồng thời; máy yếu đặt 2 |
| `COMPOSE_PROFILES` | trống | `rtsp-demo` bật camera giả `rtsp://rtsp-demo:8554/walk` (tài khoản demo trong `.env.example`) |

**UDP hay TCP (`RTSP_TRANSPORT`).** `auto` (mặc định) dùng TCP. `udp` chỉ dùng khi camera không phát qua TCP. `rtsps` luôn dùng TCP. Log ghi `Camera <id>: đọc RTSP qua UDP/TCP`.
- Đo 2026-12-28 trên 4 camera thật 1080p H.264 (mạng gia đình/đường xa): qua UDP 2-34% khung bị vỡ (FFmpeg báo `error while decoding MB`), cả khi chỉ một chương trình đọc (2-5%, có lúc 33%); qua TCP gần như 0 khung vỡ.
- TCP gửi lại gói mất nên khung về dồn cục (đo được trễ tới 1,5 giây). Hình trực tiếp có đệm tự nới theo độ trễ thấy trong 30 giây gần nhất, từ 0,4 tới 1,6 giây: hình mượt nhưng trễ hơn thực tế chừng đó. RAM đệm khi mạng xấu tới khoảng 90 MB mỗi camera.

### Đếm người và phương tiện từ camera RTSP
- Đếm người, xe đạp, xe máy, ô tô, xe buýt, xe tải (lớp COCO của YOLOX). Vì khó phân biệt, người, xe máy, xe đạp gộp thành một loại "Người / xe máy"; ô tô, xe buýt, xe tải là "Ô tô". Người ngồi trên xe đạp/xe máy chỉ tính một lượt. Ảnh đã lưu trước đây được xếp lại theo hai loại này, còn số đã cộng trong ngày nâng cấp giữ nguyên (hết ngày đó mới khớp số dòng).
- Phương tiện phải di chuyển mới thành một lượt, nên xe đỗ không bị đếm lại. Số "đang có mặt" và cảnh báo đông vẫn chỉ tính người.
- Mỗi lượt có hướng (`left`/`right`/`toward`/`away`, trống nếu quãng đi quá ngắn) và nửa khung nơi đi qua. Lượt được báo chậm khoảng 3 giây để có đủ quỹ đạo.
- Máy có GPU dùng `yolox-s` (tải tự động, đổi được ở trang Model); ảnh 16:9 chạy đầu vào 384x640. Với `yolox-s`, mỗi camera nhận diện tối đa 10 khung/giây. Ước tính từ số đo ở dưới (**chưa đo tải**): 25 ms mỗi lượt ở 640x640, 384x640 không chậm hơn, 4 camera x 10 khung là tối đa 1 giây GPU mỗi giây, thực tế dự kiến khoảng 0,7. Không kịp thì khung cũ nhất bị bỏ, không treo; khi đó chọn lại `yolox-tiny`.
- Camera quay (PTZ, đi tuần nhiều góc): tạm ngưng đếm khi hình đang quay và bám lại từ đầu. Xe đi qua đúng lúc đó bị sót; người đứng yên có thể được đếm lại sau mỗi vòng. Nên để camera đếm đứng cố định.

**Giới hạn do hình ảnh** (đo trên hình đêm thật): đèn pha chiếu thẳng vào camera thành quầng trắng, model gần như không thấy xe (điểm dưới 0,2), kể cả model lớn hơn (`yolox-m`, `yolox-l`) hay đầu vào 736x1280. Vật cao dưới khoảng 3-4% khung (xa) cũng bị sót. Muốn đếm được ban đêm: camera có chống loá (WDR/HLC), đặt nhìn chéo làn đường thay vì đối đầu đèn pha, đủ sáng, không phóng quá xa.

## Nối Nx Witness (tuỳ chọn)

Ở danh sách lượt (trang Giám sát), người có quyền `cameras.manage` thấy nút **Test** trên từng lượt: chọn loại gửi sang Nx (Notification, Bookmark, Object, Event), gắn camera tương ứng, mang thời điểm của lượt. Motion không gửi được: Nx tự tạo khi đang ghi hình.

1. Trên Nx tạo tài khoản **Local** (không phải tài khoản Nx Cloud) được tạo sự kiện trên các camera cần gửi.
2. Thêm vào `.env`, rồi dừng và chạy lại có build (`scripts\local.ps1 stop`, `scripts\local.ps1 start`; lệnh `start` tự áp migration `camera_nx_id`):

| Biến | Ý nghĩa |
|---|---|
| `NX_URL` | ví dụ `https://192.168.1.20:7001`. Dùng `http` thì mật khẩu đi dạng chữ thường |
| `NX_USER`, `NX_PASSWORD` | mật khẩu có `#`, `$` hay dấu cách thì đặt trong dấu nháy |
| `NX_TLS_INSECURE` | `true` khi Nx dùng chứng chỉ tự ký. Chỉ bỏ kiểm chứng chỉ của kết nối tới Nx; lúc đó không chống được kẻ đứng giữa, chỉ dùng trong mạng tin cậy |
| `NX_INTEGRATION_USER`, `NX_INTEGRATION_PASSWORD` | tài khoản của integration "AI Camera" (đăng ký và duyệt một lần, xem `docs/NX_API.md`). Cần cho Object và Event; trống thì hai loại đó không chọn được |
| `NX_TIME_OFFSET_MS` | mili giây (được âm) cộng vào giờ gửi của mọi loại cho khớp video bên Nx. Mặc định 250 (tạm, độ lệch còn dao động: `docs/NX_API.md`); `0` = không cộng |

   Bản Docker Compose chưa chuyển các biến này vào container web: thêm chúng vào `environment` của dịch vụ web trong `docker-compose.yml`.
3. Trang Camera: sửa từng camera, bấm **Lấy danh sách camera từ Nx** và chọn (hoặc dán ID vào ô **ID camera trong Nx**).
4. Trên Nx tạo Event Rule: sự kiện **Generic Event**, ô Source chứa `AI-Camera-red` (hoặc `-yellow`, `-green`), hành động **Show Desktop Notification**.
5. Loại **Event (analytics)**: app tự tạo Event Rule `AI Camera - analytics event` (ghi vào Event Log) và thêm camera đang gửi vào đó, bằng `NX_USER` (cần quyền quản trị). Không phải tạo tay; rule bị tắt thì app báo lỗi.
6. Loại **Object** và **Event**: nếu integration "AI Camera" đang tắt cho camera, app tự bật cho camera đó (bằng `NX_USER`, cần quyền sửa thiết bị) và để bật.

**Object:** khung đối tượng lấy từ lượt (lưu từ migration `sighting_box`, `scripts\local.ps1 start` tự áp; cần khởi động lại cả dịch vụ AI). Lượt cũ không có khung thì gửi khung bằng cả hình. Ảnh thu nhỏ trên Nx là ảnh của lượt do app gửi, không cắt từ video; máy chủ Nx chạy ARM chưa nhận được ảnh này.

**Màu:** API không có tham số chọn màu. Theo mã nguồn `networkoptix/nx_open` (tag 6.1.3, chưa nhìn tận mắt trên app Nx): Generic Event luôn ở mức `common` (xanh lá/thường); luật bật **Force Acknowledgment** thì thông báo thành mức `critical` (đỏ); không có cách ra vàng. Vậy loại vàng chỉ phân biệt được bằng chữ (Source), không bằng màu.

**Thời gian:** lấy theo đồng hồ máy chạy app, nên máy này và máy chủ Nx cần đồng bộ giờ. Muốn tua tới được thì Nx phải đang ghi hình camera đó vào lúc ấy. Giờ đếm có thể trễ vài giây so với lúc người vừa xuất hiện; sửa được trong hộp thoại trước khi gửi.

**API dùng** (chi tiết ở `docs/NX_API.md`): đăng nhập `/rest/v4/login/sessions` rồi `POST /rest/v4/events/generic`. Máy chủ cũ hơn 6.1 (trả 404) thì tự lùi về đăng nhập v3/v1 và `GET /api/createEvent`; nhánh lùi này mới thử bằng máy chủ giả.

## Dung lượng đĩa, hạn lưu và giới hạn container

### Ảnh lượt người (camera RTSP)
Mỗi lượt người lưu một khung hình (rộng 640, JPEG) trong database. Đây là phần tốn đĩa nhất khi camera đông người. Đặt trong `.env` rồi `docker compose up -d`:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SIGHTING_PHOTOS` | bật | `false`: chỉ đếm lượt, không lưu ảnh (ảnh đã lưu vẫn còn tới hết hạn) |
| `SIGHTING_RETENTION_DAYS` | theo `EVENT_RETENTION_DAYS` (30) | số ngày giữ ảnh lượt người |
| `SIGHTING_MAX_PER_CAMERA` | 20000 | trần số ảnh mỗi camera, xoá ảnh cũ nhất; `0` = không giới hạn |

Hạn và trần được áp mỗi giờ một lần, nên giữa hai lần có thể vượt một ít. Ước lượng đĩa (chưa đo): ảnh vài chục KB, nên 20.000 ảnh cỡ một GB mỗi camera. PostgreSQL không trả đĩa lại cho hệ điều hành ngay sau khi xoá; chỗ trống được dùng lại cho ảnh mới.

### Hạn lưu các bảng khác
| Biến | Mặc định | Xoá gì |
|---|---|---|
| `EVENT_RETENTION_DAYS` | 30 | sự kiện (trừ cửa), mẫu đếm người, ảnh sự kiện cửa |
| `ATTENDANCE_RETENTION_DAYS` | 365 | sự kiện vào cửa |
| `AUDIT_RETENTION_DAYS` | 365 | nhật ký thao tác |
| `DELIVERY_RETENTION_DAYS` | 365 | lịch sử gửi lệnh mở cửa |
| `ALERT_RETENTION_DAYS` | 365 | cảnh báo **đã xử lý**; cảnh báo chưa xử lý không bị xoá |

**Nâng cấp từ trước đợt này (đọc trước khi chạy bản mới):** lần dọn đầu tiên, ngay khi có lượt dùng sau khi khởi động, xoá:
- ảnh lượt người vượt `SIGHTING_MAX_PER_CAMERA` (mặc định 20.000 ảnh mỗi camera, ảnh cũ nhất bị xoá **kể cả còn trong hạn ngày**);
- nhật ký thao tác, lịch sử gửi lệnh mở cửa và cảnh báo đã xử lý cũ hơn 365 ngày.

Đã xoá thì không lấy lại được. Cần giữ thì sao lưu database, hoặc đặt số lớn hơn trong `.env` (`SIGHTING_MAX_PER_CAMERA=0` là không giới hạn) **trước** khi nâng cấp. Một bước dọn lỗi không chặn các bước còn lại; log ghi `dọn dữ liệu lỗi ở: ...`.

### Log, RAM, hạn truy vấn, GPU
| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `LOG_MAX_SIZE`, `LOG_MAX_FILE` | `10m`, `5` | xoay log mỗi container |
| `DB_MEM_LIMIT`, `WEB_MEM_LIMIT`, `AI_MEM_LIMIT`, `RTSP_DEMO_MEM_LIMIT` | `1g`, `2g`, `4g`, `512m` | trần RAM; container vượt trần bị khởi động lại (xem `docker inspect`, trường `OOMKilled`). Chưa đo tải: nhiều camera hay model lớn thì tăng `AI_MEM_LIMIT`. Máy Docker ít RAM hơn tổng trần vẫn chạy |
| `DB_TIMEOUT_MS` | 30000 | hạn một câu truy vấn của web |
| `GPU_RETRY_SECONDS` | 600 | GPU lỗi thì model chạy CPU, sau ngần này giây thử lại. Trong lúc đó `/health` của AI trả `"status":"degraded"` kèm danh sách `degraded` (vẫn HTTP 200) |

## Chạy bằng GPU

Docker CPU ở trên vẫn là mặc định và không đổi. Dịch vụ AI chọn thiết bị bằng biến môi trường; thiếu phần cứng hay thư viện thì tự lùi về CPU và ghi cảnh báo.

| Biến | Giá trị | Ý nghĩa |
|---|---|---|
| `AI_DEVICE` | `auto` (mặc định), `cpu`, `coreml`, `cuda`, `directml` (Windows) | thiết bị suy luận. YuNet và SFace chạy bằng OpenCV trên CPU, trừ `directml`: chạy qua ONNX Runtime trên GPU |
| `AI_DECODE` | `auto` (mặc định), `cpu`, `videotoolbox`, `cuda`, `dxva2`, `d3d11va` (Windows) | giải mã video RTSP; `auto` đi theo `AI_DEVICE` |

Đang chạy trên gì: `GET /health` của dịch vụ AI trả `device`, `decode` và `models` (thiết bị thật của từng model đã nạp); log có dòng `Suy luận: ..., giải mã video: ...` và `Model <id> chạy trên <thiết bị>`.

### macOS Apple Silicon (AI chạy ngoài Docker)
Docker trên Mac không dùng được GPU, nên chỉ web và database ở trong Docker. Cần Docker Desktop, `python3.12` (đã có thì không cài gì toàn hệ thống; thư viện nằm trong `ai/.venv`) và `.env` như bản Docker.

    scripts/gpu.sh start    # tạo venv, chạy AI trên 127.0.0.1:8010, chạy web + db (+ camera giả)
    scripts/gpu.sh status
    scripts/gpu.sh logs
    scripts/gpu.sh stop
    scripts/gpu.sh stop && docker compose up -d --wait   # quay về bản Docker CPU

Nếu ở chế độ GPU đã đổi model khuôn mặt trên trang Model thì sau khi quay về Docker, vào Model > Tạo lại đặc trưng; nếu không, mọi người sẽ hiện "Không xác định" (hai chế độ giữ model đang chọn riêng).


- Dịch vụ AI chỉ nghe `127.0.0.1` (web trong Docker gọi qua `host.docker.internal`) và vẫn đòi `AI_TOKEN`. Đổi cổng: `AI_PORT`, `RTSP_PORT` trong `.env`.
- Camera giả `rtsp://rtsp-demo:8554/walk`: cấu hình GPU mở cổng ở `127.0.0.1` và dịch vụ AI đổi tên đó sang `127.0.0.1` (`AI_HOST_ALIASES`), nên không phải sửa camera đã lưu.
- **Model nằm riêng ở `ai/.models`.** Lần đầu, nếu container `ai` của bản Docker đang có thì model và lựa chọn model được chép sang; sau đó hai bên độc lập (đổi model ở bên này không đổi bên kia; đổi model nhúng mặt thì phải tạo lại đặc trưng).
- Không tự chạy lại sau khi khởi động lại máy: gọi lại `scripts/gpu.sh start`.
- `docker compose up` thường (và `verify.py`) đưa web về dùng AI trong Docker. Chạy `scripts/gpu.sh stop` trước, không thì dịch vụ AI trên máy vẫn đọc các camera đã nhận.
- Bộ E2E viết cho cấu hình Docker: các test gọi `docker compose exec/logs ai` không chạy được ở chế độ GPU.
- Log khởi động có cảnh báo `objc ... AVFFrameReceiver is implemented in both`: OpenCV và PyAV cùng mang một bản FFmpeg; chỉ liên quan thu hình từ thiết bị (AVFoundation), dịch vụ không dùng.
- Giải mã VideoToolbox đi qua PyAV (FFmpeg): OpenCV cài bằng pip chỉ hỗ trợ VAAPI. PyAV đóng kèm x264/x265 (GPL): xem lại giấy phép nếu phân phối kèm sản phẩm.

Model nào lên GPU (`COREML_MODELS` trong `ai/app/device.py`) là theo số đo. Đo lại trên máy khác:

    cd ai && MODELS_DIR=$PWD/.models .venv/bin/python scripts/bench_device.py

#### Số đo (26/12/2026, Mac Apple Silicon 10 CPU)
Cùng máy, cùng nguồn; stack khác vẫn chạy nền (tải máy 4-5) nên coi là số gần đúng. "Trước" = dịch vụ AI trong Docker CPU. "Sau" = chạy trên macOS.

Từng model (trung vị 100 lượt, cùng tiến trình trên macOS, ảnh thật; `scripts/bench_device.py`):

| Model | CPU ms | CoreML ms | Chạy trên |
|---|---|---|---|
| yolox-tiny (người, mặc định) | 12,3 | 4,4 | CoreML |
| yolox-s | 39,7 | 12,3 | CoreML |
| youtureid (nhận lại người) | 12,7 | 4,5 | CoreML |
| w600k-r50 (mặt) | 28,7 | 6,8 | CoreML |
| adaface-ir101 (mặt) | 45,6 | 11,9 | CoreML |
| lpd-yunet (biển số) | 3,9 | 2,3 | CoreML |
| yolov9-t-384 / s-608 (biển số) | 8,9 / 48,8 | 6,3 / 13,1 khi có biển | **CPU**: CoreML lỗi khi khung không có biển số |
| cct-s / cct-xs OCR | 5,7 / 1,1 | không biên dịch được | CPU |
| MiniFASNet (người thật) | 1,4 | 2,0, điểm lệch tới 0,19 | CPU |
| YuNet, SFace (OpenCV) | 6,8 / 4,0 | không chạy qua ONNX Runtime | CPU (SFace thử qua ONNX Runtime: CoreML chậm hơn) |

`/analyze` (trung vị 30 lượt, ms):

| Ảnh | Docker CPU | macOS CPU | macOS CoreML |
|---|---|---|---|
| 1 mặt (SFace) | 23 | 16 | 16 |
| 7 mặt | 55 | 46 | 41 |
| biển số | 32 | 22 | 21 |
| đếm người (7 người) | 224 | 109 | 44 |

Camera RTSP giả, đặt nhận diện 10 và hình 25 khung/giây (nguồn 15 khung/giây), đo 30 giây. Ô ghi: hình / nhận diện mỗi giây mỗi camera; CPU của dịch vụ AI (100% = 1 nhân; VideoToolbox gồm cả tiến trình giải mã của macOS):

| Nguồn | Docker CPU | macOS CPU | CoreML, giải mã CPU | CoreML + VideoToolbox |
|---|---|---|---|---|
| 960x540 x1 | 15 / 10; 114% | 15 / 10; 86% | 15 / 10; 19% | 15 / 10; 21% |
| 960x540 x4 | 15 / 9,8; 455% | 15 / 10; 185% | 15 / 10; 58% | 15 / 10; 58% |
| 960x540 x8 | 14,0 / **4,3**; 479% | 14,2 / 9,4; 345% | 14,1 / 9,5; 69% | 15 / 10; 66% |
| 1920x1080 x1 | 15 / 10; 135% | 15 / 10; 94% | 15 / 10; 79% | 15 / 10; 74% |
| 1920x1080 x4 | 15 / 9,1; 543% | 15 / 10; 253% | 15 / 10; 127% | 15 / 10; 119% |

- Một phần lợi ích đến từ việc ra khỏi Docker (cột macOS CPU), phần còn lại từ CoreML.
- VideoToolbox chỉ tiết kiệm ít (vài % một nhân) ở các nguồn đã đo; muốn bỏ thì đặt `AI_DECODE=cpu`.
- Kết quả khớp: số mặt, số người, chữ biển số giống nhau ở cả ba cấu hình; vector khuôn mặt SFace, w600k-r50, adaface-ir101 giữa CPU và GPU có cosine 1,0000, không phải đăng ký lại.
- Chưa đo: camera IP thật, H.265, chạy nhiều giờ (bộ nhớ, nhiệt), webcam thật.

### Linux có GPU NVIDIA (CUDA + NVDEC): CHƯA CHẠY THỬ
Không có máy để thử. Mới kiểm: cấu hình compose hợp lệ, pip phân giải được thư viện cho linux/amd64, bản PyAV cho Linux được build với `--enable-nvdec`. **Chưa** build image, chưa chạy CUDA hay NVDEC, chưa đo.

Cần driver NVIDIA đủ mới cho CUDA 13 và NVIDIA Container Toolkit.

    docker compose -f docker-compose.yml -f docker-compose.nvidia.yml up -d --build --wait
    docker compose exec ai python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"

`/health` phải trả `"device":"cuda"`. `models` chỉ có sau khi đã phân tích ít nhất một khung; `cpu` ở đó nghĩa là model đã lùi về CPU. Quay lại CPU: bỏ `-f docker-compose.nvidia.yml`.

### Windows (DirectML + DXVA2, `scripts/local.ps1`)
`local.ps1 start` cài `onnxruntime-directml` thay cho `onnxruntime` (hai gói chung thư mục, chỉ cài một) và PyAV (`ai/requirements-windows.txt`). Chạy được với mọi card DirectX 12, không cần CUDA hay driver mới. Không có GPU dùng được thì tự lùi về CPU. Tắt: `AI_DEVICE=cpu` trong `.env`. `/health` phải trả `"device":"directml","decode":"dxva2"`.

Nguyên tắc (27/12/2026): khâu nào GPU tốt hơn CPU thì chạy GPU, còn lại để CPU. "Tốt hơn" = nhanh hơn, hoặc nhanh tương đương mà tốn ít CPU hơn.

Số đo trên i5-12400F, GTX 1660 SUPER, driver 461.92 (`scripts/bench_device.py 30`). "ms" là thời gian mỗi lượt (trung vị), "CPU" là thời gian CPU mà tiến trình tiêu tốn mỗi lượt, gồm cả chép dữ liệu CPU-GPU. App đang chạy camera thật trong lúc đo nên số có nhiễu, coi là gần đúng.

| Model | CPU: ms / CPU | DirectML: ms / CPU | Lệch kết quả | Chạy trên |
|---|---|---|---|---|
| yolox-tiny (người, mặc định) | 31,4 / 92 | 9,0 / 10 | 5e-6 | GPU |
| yolox-s | 109 / 341 | 24,9 / 23 | 6e-5 | GPU |
| youtureid (nhận lại người) | 24,2 / 85 | 8,0 / 8 | 2e-7 | GPU |
| yunet-2023mar (tìm mặt) | 18,6 / 62 | 13,3 / 17 | 1e-4 pixel | GPU |
| sface-2021dec | 8,5 / 34 | 3,1 / 3 | 1-cos 7e-7 | GPU |
| sface-2021dec-int8 | 18,8 / 61 | 20,5 / 18 | 1-cos 2e-4 | GPU (tốc độ tương đương, ít CPU hơn) |
| w600k-r50 / adaface-ir101 | 90 / 350 và 662 / 2506 | 13 / 13 và 21 / 19 | 1-cos 1e-6 | GPU |
| yolov9-t-384 / s-608 (biển số) | 21,5 / 89 và 129 / 484 | 13,1 / 14 và 30 / 28 | 1e-4 | GPU |
| lpd-yunet (biển số) | 11,7 / 39 | 4,2 / 5 | 0 | GPU |
| cct-s OCR | 14,9 / 58 | 7,5 / 8 | 0 | GPU |
| MiniFASNet (người thật, 2 tệp) | 3,9 / 26 | 3,9 / 4 | 0 | GPU (tốc độ tương đương, ít CPU hơn) |
| cct-xs OCR | 2,0 / 10 | 4,0 / 5 | 0 | **CPU**: GPU chậm gấp đôi |
| yunet-2023mar-int8 | 35 / 96 | 74 / 79 | lệch tới 290 pixel | **CPU**: GPU chậm và sai |
| Model tải lên | đo lúc nạp | đo lúc nạp | phải dưới 1% | GPU chỉ khi khớp và không chậm hơn quá 10% |

- YuNet trên GPU: mỗi cỡ ảnh một phiên có đầu vào cố định (giữ 16 cỡ gần nhất). Lần đầu gặp một cỡ ảnh mới mất thêm khoảng 0,1 giây. Phiên cỡ tự do thì ảnh nhỏ chậm hơn CPU (320x240: 8 ms so với 2 ms).
- Kết quả `/analyze` trên 5 ảnh mẫu (mặt, người, biển số) giữa `AI_DEVICE=cpu` và `directml`: cùng số mặt, người, chữ biển số, điểm người thật; vector mặt lệch từng phần tử tối đa 4e-4 (không phải đăng ký lại).
- Model tải lên có chiều đầu vào để trống ngoài chiều batch thì không đo được, chạy CPU.
- DirectML chạy từng lệnh một (khoá chung trong `app/device.py`). GPU lỗi lúc nạp hay lúc chạy thì model đó tạm chuyển sang CPU, sau `GPU_RETRY_SECONDS` thử lại (riêng YuNet và SFace lỗi ngay lúc nạp thì ở CPU tới khi khởi động lại).

Phần còn lại của đường camera (khung 1080p; ms / CPU mỗi lượt):

| Khâu | CPU | GPU | Chọn |
|---|---|---|---|
| Giải mã H.264/H.265 | OpenCV: 5,3 / 10,8 (đổi mọi khung) | DXVA2: 3,8 / 7,0 | GPU (DXVA2) |
| Đổi NV12 sang BGR | 1,5 / 5,1 | OpenCL: 4,4 / 4,3 | CPU: chậm gần gấp ba |
| Thu 1080p về 1280 | 2,8 / 9,4 | OpenCL: 4,1 / 2,7 | CPU: GPU chậm hơn rõ (khoảng 1,5 lần) dù ít CPU hơn |
| Thu 1080p về 960 | 0,5 / 1,6 | OpenCL: 3,0 / 2,3 | CPU |
| Thu nhỏ cho model (1080p về 416) | 0,2 | OpenCL: 2,2 / 2,0 | CPU |
| Cắt căn mặt (warpAffine 112) | 0,04 | OpenCL: 3,3 / 2,3 | CPU |
| Đổi thứ tự kênh, chuẩn hoá đầu vào | 0,6 | chưa đo (quá nhỏ so với chi phí chép đi về) | CPU |
| Hậu xử lý (lọc trùng, bám người) | dưới 1 ms, mã tuần tự | không có bản GPU | CPU |
| Nén JPEG 960 xem trực tiếp | 0,9 / 0,8 | không có: NVIDIA không nén MJPEG qua DXVA/NVENC, `mjpeg_qsv` cần GPU Intel (máy không có), nvJPEG cần CUDA và thêm thư viện | CPU |

- Giải mã xong, khung vẫn được tải về RAM vì mọi khâu sau chạy trên CPU hoặc nhận mảng từ CPU.
- NVDEC qua CUDA (`AI_DECODE=cuda`) mở được trên máy này, ảnh giống DXVA2 từng pixel, tốn CPU ít hơn 0-30% trên tệp thử. Chưa đổi mặc định vì chưa thử với camera RTSP thật và mỗi luồng tạo thêm ngữ cảnh CUDA trên GPU 6 GB.
- Giải mã 4 luồng tệp 1080p25 (% một nhân CPU, lấy 1 khung trên 5 / lấy mọi khung): H.264 OpenCV 67 / 129, DXVA2 36 / 103; H.265 OpenCV 85 / 177, DXVA2 37 / 113. D3D11VA tốn hơn DXVA2 (H.264: 86 / 150).
- Cả dịch vụ AI với 4 camera giả 1080p25 (RTSP/TCP, nhận diện 5 khung/giây), % toàn CPU: không ai xem 26% còn 7%; đang xem 25 khung/giây 50% còn 17% (riêng việc hoãn thu nhỏ khung nhận diện: 50% còn 39% khi chưa dùng GPU). Đo trước khi chuyển thêm model mặt lên GPU; đường camera không dùng các model đó.

Chưa đo: chạy nhiều giờ, bộ nhớ GPU khi nhiều camera và nhiều cỡ ảnh.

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
- `ai` tách sang máy GPU (đổi `AI_URL`, xem "Chạy bằng GPU"), nhân bản nhiều bản; bộ đếm vào/ra giữ trong bộ nhớ nên phải định tuyến dính theo camera hoặc chuyển sang Redis.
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
