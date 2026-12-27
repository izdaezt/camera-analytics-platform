// Xoá sự kiện và mẫu đếm người cũ hơn EVENT_RETENTION_DAYS; chạy tối đa 1 lần/giờ khi có lượt dùng.
import { db } from "./db";
import { purgeEnrollments } from "./enrollment-retention";

export function retentionCutoff(now = new Date(), days = Number(process.env.EVENT_RETENTION_DAYS || 30)) {
  const keep = Number.isFinite(days) && days >= 1 ? days : 30;
  return new Date(now.getTime() - keep * 86_400_000);
}

export async function purgeOld(now = new Date()) {
  const createdAt = { lt: retentionCutoff(now) };
  // Sự kiện vào cửa là dữ liệu chấm công nên giữ lâu hơn; ảnh chụp vẫn xoá theo hạn chung.
  const doorCreatedAt = { lt: retentionCutoff(now, Number(process.env.ATTENDANCE_RETENTION_DAYS || 365)) };
  await db.event.deleteMany({ where: { createdAt, type: { not: "DOOR" } } });
  await db.event.deleteMany({ where: { createdAt: doorCreatedAt, type: "DOOR" } });
  await db.event.updateMany({ where: { createdAt, type: "DOOR", snapshot: { not: null } }, data: { snapshot: null } });
  await db.crowdSample.deleteMany({ where: { createdAt } });
  await db.personSighting.deleteMany({ where: { createdAt } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.livenessChallenge.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 86_400_000) } } });
  await purgeEnrollments(now);
}

let lastRun = 0;

export function maybePurge() {
  if (Date.now() - lastRun < 3_500_000) return;
  lastRun = Date.now();
  void purgeOld().catch((error) => console.error("xoá sự kiện cũ:", error));
}
