# AI Camera Analytics: deploy và vận hành

## Trên máy này
Cần Docker Desktop đang chạy. Lần đầu cần mạng (build, tải font và model).

    docker compose up -d --build --wait   # chạy, mở http://localhost:3100
    docker compose stop                   # dừng, giữ dữ liệu
    docker compose logs -f web ai         # xem log

`docker compose down -v` xoá cả dữ liệu và model.

## Lên server (chưa thực hiện)
1. Máy Linux có Docker; bản đầu 4 vCPU, 8 GB là đủ cho vài camera trình duyệt (ước lượng, chưa đo tải).
2. Tạo `.env` theo `.env.example` với mật khẩu và `AI_TOKEN` mới; `SEED_DEMO=false`, `COOKIE_SECURE=true`.
3. Đặt reverse proxy HTTPS (Caddy/Nginx) trước cổng web, giới hạn cỡ request. **Trình duyệt chỉ cho dùng webcam qua HTTPS hoặc localhost.**
4. `docker compose up -d --build --wait`.

### Mở rộng cho hệ thống lớn
- `ai` tách sang máy GPU (đổi `AI_URL`, dùng onnxruntime-gpu), nhân bản nhiều bản; bộ đếm vào/ra giữ trong bộ nhớ nên phải định tuyến dính theo camera hoặc chuyển sang Redis.
- PostgreSQL dùng dịch vụ quản lý có pgvector; thêm index HNSW khi mẫu khuôn mặt lên hàng chục nghìn.
- Camera RTSP: worker riêng gọi cùng API `/analyze`.
- Ảnh sự kiện chuyển từ DB sang object storage.

## Trước khi mở cho người dùng
- [ ] Mật khẩu admin mới, `COOKIE_SECURE=true`, HTTPS
- [ ] Database không mở ra internet
- [ ] Sao lưu chạy được và đã thử khôi phục
- [ ] Xác nhận giấy phép model biển số, có thông báo và chính sách dữ liệu khuôn mặt

## Sao lưu và khôi phục
    docker compose exec -T db pg_dump -U app -Fc app > backup.dump
    docker compose exec -T db pg_restore -U app -d app --clean --if-exists < backup.dump
File sao lưu chứa dữ liệu khuôn mặt: mã hoá và giới hạn người đọc.

## Quay lại bản trước
`git checkout <commit>` rồi `docker compose up -d --build --wait`. Migration đã chạy không tự lùi: khôi phục từ bản sao lưu.

## Theo dõi
`/api/health`, trạng thái AI trên Dashboard, `docker compose logs`.
