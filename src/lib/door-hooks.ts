// Việc làm sau mỗi sự kiện ở cửa: gửi lệnh mở (chỉ khi decision = GRANTED) và tạo cảnh báo.
// Serverless: mọi việc được chờ xong trong request. Không được ném lỗi.
import { ALERT_WINDOW_MS, DENIED_LIMIT, raiseAlert, type AlertType } from "./alerts";
import { db } from "./db";
import { DEDUPE_SECONDS } from "./dedupe";
import type { UnlockResult } from "./door-types";
import { isUuid } from "./ids";
import { sendCommand } from "./webhook-delivery";

/** Sự kiện cũ hơn mức này không còn được mở cửa (không phát lại lệnh cũ). */
const MAX_EVENT_AGE_MS = 30_000;

function loadEvent(id: string) {
  return db.event.findUnique({
    where: { id },
    select: {
      id: true, type: true, source: true, decision: true, liveness: true, reasonCode: true, createdAt: true,
      door: { select: { id: true, name: true, active: true, unlockSeconds: true, webhookUrl: true, webhookSecret: true } },
    },
  });
}

type DoorEvent = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
type Door = NonNullable<DoorEvent["door"]>;

async function unlock(event: DoorEvent, door: Door): Promise<UnlockResult> {
  const { webhookUrl, webhookSecret } = door;
  if (event.decision !== "GRANTED" || !door.active || !webhookUrl || !webhookSecret) return { unlock: "none" };
  if (Date.now() - event.createdAt.getTime() > MAX_EVENT_AGE_MS) return { unlock: "none" };
  const sent = await sendCommand({
    door: { id: door.id, webhookUrl, webhookSecret },
    kind: "unlock",
    key: event.id,
    seconds: door.unlockSeconds,
  });
  if (sent) return { unlock: sent.ok ? "sent" : "failed" };
  // Lượt khác đang hoặc đã gửi: trả kết quả đã biết, chưa biết thì "none".
  const delivery = await db.doorDelivery.findUnique({ where: { key: `unlock_${event.id}` } });
  if (delivery?.status === "SENT") return { unlock: "sent" };
  return { unlock: delivery && delivery.durationMs > 0 ? "failed" : "none" };
}

/** Đếm số LƯỢT bị từ chối trong 5 phút, kể cả lượt đã gộp vào sự kiện trước đó. */
async function deniedRepeatedly(doorId: string, at: Date) {
  const since = at.getTime() - ALERT_WINDOW_MS;
  const events = await db.event.findMany({
    where: {
      doorId,
      type: "DOOR",
      source: "KIOSK",
      decision: { in: ["DENIED", "UNKNOWN"] },
      // Sự kiện ghi trước mốc một chút vẫn có thể chứa lượt gộp nằm trong mốc.
      createdAt: { gte: new Date(since - DEDUPE_SECONDS * 1000), lte: at },
    },
    select: { createdAt: true, repeatedAt: true },
  });
  const attempts = events.flatMap((e) => [e.createdAt, ...e.repeatedAt]);
  return attempts.filter((t) => t.getTime() >= since && t <= at).length >= DENIED_LIMIT;
}

/** Lượt bị từ chối đã gộp (không có sự kiện mới): vẫn tính vào cảnh báo. Không được ném lỗi. */
export async function onDoorRepeat(eventId: string, at: Date) {
  try {
    const door = (await loadEvent(eventId))?.door;
    if (door && (await deniedRepeatedly(door.id, at))) await raiseAlert("DENIED_REPEAT", door, eventId);
  } catch (error) {
    console.error("tạo cảnh báo:", error);
  }
}

async function alertTypes(event: DoorEvent, door: Door, result: UnlockResult) {
  const types: AlertType[] = [];
  if (event.liveness === "FAIL" || event.reasonCode === "LIVENESS_FAILED") types.push("LIVENESS_FAILED");
  if (event.reasonCode === "INACTIVE") types.push("BLOCKED_PERSON");
  if (result.unlock === "failed") types.push("WEBHOOK_FAILED");
  if (event.decision === "DENIED" || event.decision === "UNKNOWN") {
    if (await deniedRepeatedly(door.id, event.createdAt)) types.push("DENIED_REPEAT");
  }
  return types;
}

export async function onDoorEvent(eventId: string): Promise<UnlockResult> {
  if (!isUuid(eventId)) return { unlock: "none" };
  let event: DoorEvent | null;
  try {
    event = await loadEvent(eventId);
  } catch (error) {
    console.error("onDoorEvent:", error);
    return { unlock: "failed" };
  }
  // Chỉ lượt ở kiosk: ảnh tải lên hay giám sát không bao giờ mở cửa (AC37).
  const door = event?.door;
  if (!event || !door || event.type !== "DOOR" || event.source !== "KIOSK") return { unlock: "none" };

  let result: UnlockResult;
  try {
    result = await unlock(event, door);
  } catch (error) {
    console.error("gửi lệnh mở cửa:", error);
    result = { unlock: "failed" };
  }
  try {
    for (const type of await alertTypes(event, door, result)) await raiseAlert(type, door, event.id);
  } catch (error) {
    console.error("tạo cảnh báo:", error);
  }
  return result;
}
