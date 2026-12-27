// Lọc ảnh lượt người theo ngày, cùng định nghĩa "hôm nay" với bộ đếm PeopleDaily (ngày theo APP_TIMEZONE).
import { appTimezone, endOfDay, isDateString, localDate, startOfDay } from "./time";

/**
 * param: null = mọi ngày, "today" = hôm nay, YYYY-MM-DD = đúng ngày đó (trang sau giữ ngày của trang đầu, kể cả khi đã qua nửa đêm).
 * Trả null nếu param không hợp lệ.
 */
export function sightingDay(param: string | null, now = new Date(), timeZone = appTimezone()) {
  if (param === null) return { day: null, createdAt: undefined };
  const day = param === "today" ? localDate(now, timeZone) : param;
  if (!isDateString(day)) return null;
  return { day, createdAt: { gte: startOfDay(day, timeZone), lte: endOfDay(day, timeZone) } };
}
