// Việc làm sau mỗi sự kiện ở cửa: gửi lệnh mở (chỉ khi decision = GRANTED) và tạo cảnh báo.
// Serverless: mọi việc được chờ xong trong request. Không được ném lỗi.
import { ALERT_WINDOW_MS, DENIED_LIMIT, raiseAlert, type AlertType } from "./alerts";
import { db } from "./db";
import type { UnlockResult } from "./door-types";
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
  const delivery = await db.doorDelivery.findUnique({ where: { id: `unlock_${event.id}` } });
  if (delivery?.status === "SENT") return { unlock: "sent" };
  return { unlock: delivery && delivery.durationMs > 0 ? "failed" : "none" };
}

async function alertTypes(event: DoorEvent, door: Door, result: UnlockResult) {
  const types: AlertType[] = [];
  if (event.liveness === "FAIL" || event.reasonCode === "LIVENESS_FAILED") types.push("LIVENESS_FAILED");
  if (event.reasonCode === "INACTIVE") types.push("BLOCKED_PERSON");
  if (result.unlock === "failed") types.push("WEBHOOK_FAILED");
  if (event.decision === "DENIED" || event.decision === "UNKNOWN") {
    const denied = await db.event.count({
      where: {
        doorId: door.id,
        type: "DOOR",
        source: "KIOSK",
        decision: { in: ["DENIED", "UNKNOWN"] },
        createdAt: { gte: new Date(event.createdAt.getTime() - ALERT_WINDOW_MS), lte: event.createdAt },
      },
    });
    if (denied >= DENIED_LIMIT) types.push("DENIED_REPEAT");
  }
  return types;
}

export async function onDoorEvent(eventId: string): Promise<UnlockResult> {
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
