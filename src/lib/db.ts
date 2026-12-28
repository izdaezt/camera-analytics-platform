import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForDb = globalThis as unknown as { db?: PrismaClient };

// Có hạn chờ để một truy vấn hay kết nối treo không làm vòng giám sát đứng mãi.
function adapter() {
  const timeout = Number(process.env.DB_TIMEOUT_MS) || 30_000;
  return new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10_000,
    query_timeout: timeout + 5_000, // phía web: database không trả lời gì
    // Phía database tự huỷ câu lệnh. Kết nối qua pool của Neon (Vercel) không nhận tham số này.
    ...(!process.env.VERCEL && { statement_timeout: timeout }),
  });
}

export const db = globalForDb.db ?? new PrismaClient({ adapter: adapter() });

if (process.env.NODE_ENV !== "production") globalForDb.db = db;
