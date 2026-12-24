// Đọc dữ liệu bảng công. Không tự kiểm tra quyền: trang/route kiểm tra trước.
import { buildAttendance, dateRange } from "./attendance";
import { db } from "./db";
import { appTimezone, endOfDay, isDateString, localDate, startOfDay } from "./time";
import { likeEscape } from "./utils";

export type AttendanceParams = { from?: string; to?: string; q?: string; department?: string };

const text = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim().slice(0, 100) : "");

export async function getAttendance(params: AttendanceParams) {
  const today = localDate(new Date());
  const range = dateRange(text(params.from), text(params.to), today, isDateString);
  // Mặc định khi không chọn gì là hôm nay.
  const q = text(params.q);
  const department = text(params.department);
  const contains = { contains: likeEscape(q), mode: "insensitive" as const };
  const events = await db.event.findMany({
    where: {
      type: "DOOR",
      source: "KIOSK",
      decision: "GRANTED",
      createdAt: { gte: startOfDay(range.from), lte: endOfDay(range.to) },
      personId: { not: null },
      person: {
        ...(department ? { department } : {}),
        ...(q ? { OR: [{ name: contains }, { code: contains }] } : {}),
      },
    },
    select: {
      createdAt: true,
      doorDirection: true,
      door: { select: { direction: true } },
      person: { select: { id: true, code: true, name: true, department: true } },
    },
  });
  const rows = buildAttendance(
    events.map((e) => ({
      personId: e.person!.id,
      code: e.person!.code,
      name: e.person!.name,
      department: e.person!.department,
      // Chiều lúc ghi sự kiện: đổi chiều hay xoá cửa về sau không viết lại bảng công cũ.
      direction: e.doorDirection ?? e.door?.direction ?? "BOTH",
      at: e.createdAt,
    })),
    { timeZone: appTimezone(), workStart: process.env.WORK_START, workEnd: process.env.WORK_END },
  );
  const to = text(params.to);
  const clipped = isDateString(to) && to > range.to;
  return { ...range, clipped, q, department, rows };
}

export async function listDepartments() {
  const rows = await db.person.findMany({ where: { department: { not: "" } }, distinct: ["department"], select: { department: true }, orderBy: { department: "asc" } });
  return rows.map((r) => r.department);
}
