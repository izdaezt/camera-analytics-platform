// Build trên Vercel: kiểm biến môi trường, tạo client, chạy migration và seed (chạy lại được), rồi build Next.js.
import { execSync } from "node:child_process";

const missing = ["DATABASE_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD", "AI_TOKEN", "CRON_SECRET"].filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`Thiếu biến môi trường: ${missing.join(", ")}. Xem docs/DEPLOY.md, rồi deploy lại.`);
  process.exit(1);
}
if (process.env.ADMIN_PASSWORD.length < 12) {
  console.error("ADMIN_PASSWORD phải từ 12 ký tự: app mở công khai trên internet.");
  process.exit(1);
}

for (const command of ["prisma generate", "prisma migrate deploy", "tsx prisma/seed.ts", "next build"]) {
  execSync(command, { stdio: "inherit" });
}
