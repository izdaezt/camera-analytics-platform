// Hợp đồng dùng chung giữa kiosk, đăng ký và vận hành cửa. Chỉ phiên chính sửa.
export const REASON_CODES = [
  "NO_MATCH", "INACTIVE", "NOT_YET_VALID", "EXPIRED", "OUTSIDE_HOURS", "NO_DOOR_ACCESS",
  "DOOR_DISABLED", "LIVENESS_FAILED", "MULTIPLE_FACES", "NO_FACE", "LOCKED", "AMBIGUOUS_MATCH",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export type DoorVerdict = { allowed: true; reasonCode: null } | { allowed: false; reasonCode: ReasonCode };

/** Kết quả gửi lệnh mở cửa tới thiết bị. "none": cửa không cấu hình webhook. */
export type UnlockResult = { unlock: "sent" | "failed" | "none" };
