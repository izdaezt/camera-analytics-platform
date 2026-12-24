// Cảnh báo cửa (AC52) và chuyển tiếp ra webhook chung (AC53).
import { db } from "./db";
import { postSigned } from "./webhook";

export const ALERT_TYPES = ["DENIED_REPEAT", "LIVENESS_FAILED", "BLOCKED_PERSON", "WEBHOOK_FAILED"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_WINDOW_MS = 5 * 60_000;
export const DENIED_LIMIT = 3;

/** Cùng loại, cùng cửa không lặp trong 5 phút; một sự kiện chỉ sinh một cảnh báo mỗi loại. */
export async function raiseAlert(type: AlertType, door: { id: string; name: string }, eventId: string | null) {
  const created = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`alert:${type}:${door.id}`}))`;
    const same = await tx.alert.findFirst({
      where: {
        type,
        doorId: door.id,
        OR: [{ createdAt: { gt: new Date(Date.now() - ALERT_WINDOW_MS) } }, ...(eventId ? [{ eventId }] : [])],
      },
      select: { id: true },
    });
    return same ? null : tx.alert.create({ data: { type, doorId: door.id, eventId } });
  });
  const url = process.env.ALERT_WEBHOOK_URL;
  if (created && url) {
    const result = await postSigned(url, process.env.ALERT_WEBHOOK_SECRET || null, {
      alertId: created.id,
      type,
      doorId: door.id,
      doorName: door.name,
      eventId,
      at: created.createdAt.toISOString(),
      text: `${type} - ${door.name}`,
    });
    if (!result.ok) console.error("webhook cảnh báo thất bại:", result.httpStatus);
  }
  return Boolean(created);
}
