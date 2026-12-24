import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Lúc build image chưa có DATABASE_URL: "prisma generate" chỉ cần một URL đúng cú pháp.
  // Migration cần kết nối trực tiếp: Neon đặt sẵn DATABASE_URL_UNPOOLED; app chạy thì dùng DATABASE_URL (có pool).
  datasource: { url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "postgresql://build:build@localhost:5432/build" },
});
