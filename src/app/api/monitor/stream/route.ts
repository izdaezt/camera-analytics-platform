import { aiSourceStream } from "@/lib/ai";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { localizedError, tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

// Hình trực tiếp của cả nhóm đi chung một kết nối: trình duyệt chỉ mở được vài kết nối cùng lúc.
export async function GET(request: Request) {
  const user = await apiUser("live.crowd");
  if (user instanceof Response) return user;
  try {
    const group = new URL(request.url).searchParams.get("group") ?? "";
    const cameras = isUuid(group)
      ? await db.camera.findMany({ where: { active: true, source: "RTSP", groups: { some: { id: group } } }, select: { id: true } })
      : [];
    if (!cameras.length) return jsonError(await tr("Không có ảnh"), 404);
    return new Response(await aiSourceStream(cameras.map((c) => c.id), request.signal), {
      headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
