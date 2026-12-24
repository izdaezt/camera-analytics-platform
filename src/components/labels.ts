import type { Decision, EventType } from "@/generated/prisma/enums";

export const DECISION_LABEL: Record<Decision, string> = {
  GRANTED: "Cho phép",
  DENIED: "Từ chối",
  UNKNOWN: "Không xác định",
  ALERT: "Cảnh báo",
  INFO: "Thông tin",
};

export const TYPE_LABEL: Record<EventType, string> = {
  FACE: "Khuôn mặt",
  PLATE: "Biển số",
  CROWD: "Đông người",
  LINE: "Qua vạch",
  DOOR: "Vào cửa",
};

const TZ = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";

// Gọi ở server component (đọc APP_TIMEZONE).
export const formatDateTime = (d: Date) =>
  new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, dateStyle: "short", timeStyle: "medium" }).format(d);
export const formatDate = (d: Date) => new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, dateStyle: "short" }).format(d);
// YYYY-MM-DD cho <input type="date">
export const dateInput = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d) : "");
