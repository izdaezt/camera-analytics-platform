import { audit } from "@/lib/audit";
import { apiUser } from "@/lib/auth";
import type { EventFilter } from "@/lib/contracts";
import { toCsv } from "@/lib/csv";
import { eventWhere, findEvents } from "@/lib/queries";
import { localDate, localParts } from "@/lib/time";

export const dynamic = "force-dynamic";

const MAX_ROWS = 10_000;
const TYPES = { FACE: "Khuôn mặt", PLATE: "Biển số", CROWD: "Đông người", LINE: "Qua vạch", DOOR: "Vào cửa" };
const DECISIONS = { GRANTED: "Cho phép", DENIED: "Từ chối", UNKNOWN: "Không xác định", ALERT: "Cảnh báo", INFO: "Thông tin" };

export async function GET(request: Request) {
  const user = await apiUser("events.view");
  if (user instanceof Response) return user;
  const filter = Object.fromEntries(new URL(request.url).searchParams) as EventFilter;
  const events = await findEvents(eventWhere(filter), MAX_ROWS);
  const stamp = (date: Date) => {
    const p = localParts(date);
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
  };
  const csv = toCsv([
    ["Thời gian", "Loại", "Quyết định", "Camera", "Nội dung", "Độ khớp", "Số người", "Vào", "Ra"],
    ...events.map((e) => [
      stamp(e.createdAt), TYPES[e.type], DECISIONS[e.decision], e.cameraName, e.label, e.score, e.count, e.inCount, e.outCount,
    ]),
  ]);
  await audit(user.id, "events.export", `${events.length} dòng`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="su-kien-${localDate(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
