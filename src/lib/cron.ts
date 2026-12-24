// Xác thực lệnh cron: header "Authorization: Bearer $CRON_SECRET", so sánh thời gian cố định.
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isCronCall(authorization: string | null, secret = process.env.CRON_SECRET) {
  if (!secret || !authorization) return false; // chưa đặt secret thì đóng
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}
