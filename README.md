# AI Camera Analytics

## Chạy

Cần Docker. File `.env` đã có cổng và mật khẩu (chưa có thì copy từ `.env.example`).

```bash
docker compose up -d --build --wait
```

Mở `http://localhost:<WEB_PORT>` và đăng nhập bằng `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `.env`.

Dừng: `docker compose down` (giữ dữ liệu).

## Phát triển

```bash
npm ci
docker compose up -d db
npm run db:seed
npm run dev
```

| Lệnh | Việc |
|---|---|
| `npm run typecheck` | kiểm tra kiểu |
| `npm test` | unit test |
| `npm run e2e` | test luồng trên trình duyệt (app phải đang chạy) |
| `npm run db:migrate -- --name <ten>` | tạo migration sau khi sửa `prisma/schema.prisma` |

## Tài liệu

Trong `docs/`: yêu cầu, thiết kế, kiến trúc, tiến độ, kết quả test, bảo mật, deploy.
