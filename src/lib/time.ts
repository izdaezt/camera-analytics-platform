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

/** Thời điểm UTC ứng với 00:00 của ngày YYYY-MM-DD theo múi giờ. */
export function startOfDay(day: string, timeZone = appTimezone()) {
  const guess = Date.parse(`${day}T00:00:00Z`);
  const first = guess - offsetMs(guess, timeZone);
  return new Date(guess - offsetMs(first, timeZone));
}

export const endOfDay = (day: string, timeZone = appTimezone()) => new Date(startOfDay(addDays(day, 1), timeZone).getTime() - 1);
