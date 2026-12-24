// Bảng công từ lượt vào ra ở cửa. Hàm thuần: không đụng DB.
import { DEDUPE_SECONDS } from "./dedupe";
import { addDays, localDate, localTime } from "./time";

export type Direction = "IN" | "OUT" | "BOTH";
export type Pass = { personId: string; code: string; name: string; department: string; direction: Direction; at: Date };

export type AttendanceRow = {
  date: string;
  personId: string;
  code: string;
  name: string;
  department: string;
  firstIn: Date | null;
  lastOut: Date | null;
  minutes: number | null; // null khi thiếu giờ vào hoặc giờ ra
  late: boolean;
  early: boolean;
};

export type AttendanceOptions = { timeZone: string; workStart?: string | null; workEnd?: string | null; now?: Date };

/** "H:mm" hoặc "HH:mm" hợp lệ thành "HH:mm"; sai thì bỏ qua. */
export function workTime(value: string | null | undefined) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value?.trim() ?? "");
  return match && +match[1] < 24 ? `${match[1].padStart(2, "0")}:${match[2]}` : null;
}

export function buildAttendance(passes: Pass[], { timeZone, workStart, workEnd, now = new Date() }: AttendanceOptions): AttendanceRow[] {
  const start = workTime(workStart);
  const end = workTime(workEnd);
  const groups = new Map<string, Pass[]>();
  for (const pass of [...passes].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const key = `${localDate(pass.at, timeZone)}|${pass.personId}`;
    const group = groups.get(key);
    if (group) group.push(pass);
    else groups.set(key, [pass]);
  }
  const today = localDate(now, timeZone);
  const rows = [...groups].map(([key, group]) => {
    const date = key.slice(0, 10);
    const { personId, code, name, department } = group[0];
    const entry = group.find((p) => p.direction !== "OUT");
    // Giờ ra phải là một lượt khác, sau giờ vào; không có thì để trống, không tự bịa.
    // Cửa hai chiều: lượt quét lại sát giờ vào (vd cửa không phản hồi) chưa phải là giờ ra.
    const found = [...group].reverse().find((p) => p.direction !== "IN" && p !== entry
      && (!entry || (p.at > entry.at && (p.direction === "OUT" || p.at.getTime() - entry.at.getTime() >= DEDUPE_SECONDS * 1000))));
    // Vào lại sau lần ra cuối mà chưa ra nữa thì đang thiếu giờ ra, không lấy giờ ra cũ.
    const exit = found && group.some((p) => p.direction === "IN" && p.at > found.at) ? undefined : found;
    const firstIn = entry?.at ?? null;
    const lastOut = exit?.at ?? null;
    // Hôm nay chưa hết giờ làm thì chưa thể kết luận về sớm.
    const dayOver = date !== today || (end !== null && localTime(now, timeZone) >= end);
    return {
      date, personId, code, name, department, firstIn, lastOut,
      minutes: firstIn && lastOut ? Math.floor((lastOut.getTime() - firstIn.getTime()) / 60_000) : null,
      late: Boolean(start && firstIn && localTime(firstIn, timeZone) > start),
      early: Boolean(end && lastOut && dayOver && localTime(lastOut, timeZone) < end),
    };
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "vi") || a.personId.localeCompare(b.personId));
}

export const formatMinutes = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

export const MAX_RANGE_DAYS = 92;

/** Chuẩn hoá khoảng ngày từ URL: thiếu/sai thì hôm nay, đảo ngược thì lấy một ngày, tối đa 92 ngày. */
export function dateRange(from: string | undefined, to: string | undefined, today: string, valid: (value: string) => boolean) {
  const start = from && valid(from) ? from : to && valid(to) ? to : today;
  let end = to && valid(to) ? to : start > today ? start : today;
  if (end < start) end = start;
  const max = addDays(start, MAX_RANGE_DAYS - 1);
  return { from: start, to: end > max ? max : end };
}
