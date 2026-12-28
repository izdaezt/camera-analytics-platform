import { formatDateTime } from "@/components/labels";
import { getLocale } from "@/i18n/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";
import { sightingDay } from "@/lib/sighting-day";
import { kindWhere, NEWEST_FIRST, olderThan, sightingFields } from "@/lib/sightings";

export const dynamic = "force-dynamic";

const PAGE = 24;

// Lịch sử lượt của một camera, mới nhất trước. Trang sau: before = id cuối của trang trước.
// day = today | YYYY-MM-DD để chỉ lấy một ngày, bỏ trống là mọi ngày; phản hồi trả lại ngày đã lọc.
// kind = person | vehicle, bỏ trống là mọi loại.
export async function GET(request: Request) {
  const user = await apiUser("events.view");
  if (user instanceof Response) return user;
  const query = new URL(request.url).searchParams;
  const camera = query.get("camera");
  const before = query.get("before");
  const range = sightingDay(query.get("day"));
  const kind = kindWhere(query.get("kind"));
  if (!isUuid(camera) || (before !== null && !isUuid(before)) || !range || !kind) return jsonError(await tr("Dữ liệu gửi lên không hợp lệ"), 400);
  // Mốc đã bị dọn (chỉ xoá ảnh cũ nhất) thì không còn gì cũ hơn để trả.
  const last = before === null ? null : await db.personSighting.findFirst({ where: { id: before, cameraId: camera }, select: { id: true, createdAt: true } });
  const rows = before !== null && !last ? [] : await db.personSighting.findMany({
    where: { cameraId: camera, ...kind, ...(range.createdAt && { createdAt: range.createdAt }), ...(last && olderThan(last)) },
    select: { id: true, createdAt: true, kind: true, direction: true, side: true },
    orderBy: [...NEWEST_FIRST],
    take: PAGE + 1,
  });
  const locale = await getLocale();
  const items = rows.slice(0, PAGE).map((r) => ({ id: r.id, time: formatDateTime(r.createdAt, locale), ...sightingFields(r) }));
  return Response.json({ items, more: rows.length > PAGE, day: range.day }, { headers: { "Cache-Control": "private, no-store" } });
}
