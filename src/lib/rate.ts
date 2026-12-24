// Giới hạn tần suất lưu trong DB (cửa sổ cố định), đúng khi nhiều tiến trình hoặc serverless.
import { db } from "./db";

/** Ghi một lượt và trả true nếu còn trong hạn mức. Một câu lệnh nên các yêu cầu song song không lọt. */
export async function hit(key: string, max: number, windowMs: number, now = new Date()) {
  const limit = new Date(now.getTime() - windowMs);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" <= ${limit} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" <= ${limit} THEN ${now} ELSE "RateLimit"."windowStart" END
    RETURNING "count"`;
  return rows[0].count <= max;
}

export const clearHits = (key: string) => db.rateLimit.deleteMany({ where: { key } });
