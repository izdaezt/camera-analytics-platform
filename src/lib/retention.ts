// Xoá dữ liệu quá hạn; chạy tối đa 1 lần/giờ khi có lượt dùng.
import { db } from "./db";
import { purgeEnrollments } from "./enrollment-retention";

export function retentionCutoff(now = new Date(), days = Number(process.env.EVENT_RETENTION_DAYS || 30)) {
  const keep = Number.isFinite(days) && days >= 1 ? days : 30;
  return new Date(now.getTime() - keep * 86_400_000);
}

/** Số ngày từ biến môi trường; trống hoặc sai thì dùng mặc định. */
export function keepDays(value: string | undefined, fallback: number) {
  const days = Number(value || NaN);
  return Number.isFinite(days) && days >= 1 ? days : fallback;
}

/** Trần số ảnh lượt người mỗi camera; 0 = không giới hạn. */
export function sightingCap(value = process.env.SIGHTING_MAX_PER_CAMERA) {
  const max = Number(value?.trim() || NaN);
  return Number.isInteger(max) && max >= 0 ? max : 20_000;
}

async function trimSightings() {
  const max = sightingCap();
  if (!max) return;
  for (const { id: cameraId } of await db.camera.findMany({ select: { id: true } })) {
    // id là UUID v7 nên tăng theo thời gian ghi: xoá từ ảnh thứ max + 1 trở về trước.
    const [oldest] = await db.personSighting.findMany({ where: { cameraId }, select: { id: true }, orderBy: { id: "desc" }, skip: max, take: 1 });
    if (oldest) await db.personSighting.deleteMany({ where: { cameraId, id: { lte: oldest.id } } });
  }
}

/** Chạy lần lượt mọi bước; một bước lỗi không chặn bước sau, cuối cùng mới báo lỗi. */
export async function runSteps(steps: [name: string, run: () => Promise<unknown>][]) {
  const failed: string[] = [];
  const errors: unknown[] = [];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      failed.push(name);
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, `dọn dữ liệu lỗi ở: ${failed.join(", ")}`);
}

export async function purgeOld(now = new Date()) {
  const createdAt = { lt: retentionCutoff(now) };
  // Sự kiện vào cửa là dữ liệu chấm công nên giữ lâu hơn; ảnh chụp vẫn xoá theo hạn chung.
  const doorCreatedAt = { lt: retentionCutoff(now, Number(process.env.ATTENDANCE_RETENTION_DAYS || 365)) };
  const sightingCreatedAt = { lt: retentionCutoff(now, keepDays(process.env.SIGHTING_RETENTION_DAYS, keepDays(process.env.EVENT_RETENTION_DAYS, 30))) };
  const before = (value: string | undefined) => ({ lt: retentionCutoff(now, keepDays(value, 365)) });
  await runSteps([
    ["sự kiện", () => db.event.deleteMany({ where: { createdAt, type: { not: "DOOR" } } })],
    ["sự kiện cửa", () => db.event.deleteMany({ where: { createdAt: doorCreatedAt, type: "DOOR" } })],
    ["ảnh sự kiện cửa", () => db.event.updateMany({ where: { createdAt, type: "DOOR", snapshot: { not: null } }, data: { snapshot: null } })],
    ["mẫu đếm người", () => db.crowdSample.deleteMany({ where: { createdAt } })],
    ["ảnh lượt người", () => db.personSighting.deleteMany({ where: { createdAt: sightingCreatedAt } })],
    ["trần ảnh lượt người", trimSightings],
    ["nhật ký thao tác", () => db.auditLog.deleteMany({ where: { createdAt: before(process.env.AUDIT_RETENTION_DAYS) } })],
    ["lần gửi lệnh cửa", () => db.doorDelivery.deleteMany({ where: { createdAt: before(process.env.DELIVERY_RETENTION_DAYS) } })],
    // Cảnh báo chưa có người xử lý thì giữ.
    ["cảnh báo", () => db.alert.deleteMany({ where: { createdAt: before(process.env.ALERT_RETENTION_DAYS), ackAt: { not: null } } })],
    ["phiên đăng nhập", () => db.session.deleteMany({ where: { expiresAt: { lt: now } } })],
    ["thử thách ở cửa", () => db.livenessChallenge.deleteMany({ where: { expiresAt: { lt: now } } })],
    ["giới hạn tần suất", () => db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 86_400_000) } } })],
    ["đăng ký", () => purgeEnrollments(now)],
  ]);
}

let lastRun = 0;

export function maybePurge() {
  if (Date.now() - lastRun < 3_500_000) return;
  lastRun = Date.now();
  void purgeOld().catch((error) => console.error("xoá dữ liệu cũ:", error));
}
