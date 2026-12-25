// Gửi một lệnh tới thiết bị cửa và ghi DoorDelivery.
// Bản ghi được tạo TRƯỚC khi gửi: cột key duy nhất bảo đảm mỗi lệnh chỉ gửi một lần, kể cả gọi song song.
import { db } from "./db";
import { isUniqueViolation } from "./errors";
import { COMMAND_TTL_MS, postSigned } from "./webhook";

type Command = {
  door: { id: string; webhookUrl: string; webhookSecret: string };
  kind: "unlock" | "remote" | "test";
  key: string; // eventId thật, hoặc mã ngẫu nhiên cho gửi thử / mở từ xa
  seconds: number;
};

/** null = lệnh này đã có người nhận gửi. */
export async function sendCommand({ door, kind, key, seconds }: Command) {
  const deliveryKey = `${kind}_${key}`;
  const eventId = kind === "unlock" ? key : `${kind}-${key}`;
  let id: string;
  try {
    // FAILED + durationMs 0 cho tới khi có kết quả: tiến trình chết giữa chừng thì vẫn là thất bại.
    ({ id } = await db.doorDelivery.create({
      data: { key: deliveryKey, doorId: door.id, eventId: kind === "unlock" ? key : null, status: "FAILED", durationMs: 0 },
      select: { id: true },
    }));
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
  const now = Date.now();
  const result = await postSigned(door.webhookUrl, door.webhookSecret, {
    eventId,
    doorId: door.id,
    action: kind === "test" ? "test" : "unlock",
    seconds: kind === "test" ? 0 : seconds,
    at: new Date(now).toISOString(),
    expiresAt: new Date(now + COMMAND_TTL_MS).toISOString(),
  });
  // Lệnh đã đi rồi: ghi kết quả lỗi cũng không được đổi câu trả lời.
  await db.doorDelivery
    .update({
      where: { id },
      data: { status: result.ok ? "SENT" : "FAILED", httpStatus: result.httpStatus, durationMs: Math.max(1, result.durationMs) }, // 0 = chưa gửi xong
    })
    .catch((error) => console.error("ghi kết quả gửi:", error));
  return result;
}
