// Mọi quy đổi ngày giờ theo APP_TIMEZONE; DB lưu UTC.
export const appTimezone = () => process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh";

export function localParts(date: Date, timeZone = appTimezone()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

export function localDate(date: Date, timeZone = appTimezone()) {
  const p = localParts(date, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function localTime(date: Date, timeZone = appTimezone()) {
  const p = localParts(date, timeZone);
  return `${p.hour}:${p.minute}`;
}

function offsetMs(at: number, timeZone: string) {
  const p = localParts(new Date(at), timeZone);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(at / 1000) * 1000;
}

export function isDateString(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Giờ địa phương viết như thể là UTC (mili giây) đổi ra thời điểm thật. */
function fromWallClock(guess: number, timeZone: string) {
  const first = guess - offsetMs(guess, timeZone);
  return new Date(guess - offsetMs(first, timeZone));
}

/** Thời điểm UTC ứng với 00:00 của ngày YYYY-MM-DD theo múi giờ. */
export const startOfDay = (day: string, timeZone = appTimezone()) => fromWallClock(Date.parse(`${day}T00:00:00Z`), timeZone);

/** Giá trị cho ô datetime-local: YYYY-MM-DDTHH:mm:ss theo múi giờ. */
export function localDateTime(date: Date, timeZone = appTimezone()) {
  const p = localParts(date, timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** Ngược lại của localDateTime (ô datetime-local bỏ phần giây khi là 00). null = không hợp lệ. */
export function parseLocalDateTime(value: string, timeZone = appTimezone()) {
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  if (!match || !isDateString(match[1])) return null;
  const [, day, hour, minute, second = "00"] = match;
  return fromWallClock(Date.parse(`${day}T${hour}:${minute}:${second}Z`), timeZone);
}

export const endOfDay = (day: string, timeZone = appTimezone()) => new Date(startOfDay(addDays(day, 1), timeZone).getTime() - 1);
