import { formatDateTime } from "@/components/labels";
import { getLocale } from "@/i18n/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";
import { sightingDay } from "@/lib/sighting-day";

export const dynamic = "force-dynamic";

const PAGE = 24;

// Lượt người của một camera, mới nhất trước. Trang sau: before = id cuối của trang trước (UUID v7 tăng theo thời gian ghi).
// day = today | YYYY-MM-DD để chỉ lấy một ngày, bỏ trống là mọi ngày; phản hồi trả lại ngày đã lọc.
export async function GET(request: Request) {
  const user = await apiUser("events.view");
  if (user instanceof Response) return user;
  const query = new URL(request.url).searchParams;
  const camera = query.get("camera");
  const before = query.get("before");
  const range = sightingDay(query.get("day"));
  if (!isUuid(camera) || (before !== null && !isUuid(before)) || !range) return jsonError(await tr("Dữ liệu gửi lên không hợp lệ"), 400);
  const rows = await db.personSighting.findMany({
    where: { cameraId: camera, ...(before && { id: { lt: before } }), ...(range.createdAt && { createdAt: range.createdAt }) },
    select: { id: true, createdAt: true },
    orderBy: { id: "desc" },
    take: PAGE + 1,
  });
  const locale = await getLocale();
  const items = rows.slice(0, PAGE).map((r) => ({ id: r.id, time: formatDateTime(r.createdAt, locale) }));
  return Response.json({ items, more: rows.length > PAGE, day: range.day },{ headers: { "Cache-Control": "private, no-store" } });
}
