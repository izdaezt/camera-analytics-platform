import { aiSourceFrame } from "@/lib/ai";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { localizedError, tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

// Trình duyệt không gọi AI hay camera trực tiếp: web chuyển tiếp khung mới nhất.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("live.crowd");
  if (user instanceof Response) return user;
  try {
    const { id } = await params;
    const camera = isUuid(id) ? await db.camera.findFirst({ where: { id, active: true, source: "RTSP" }, select: { id: true } }) : null;
    const frame = camera && (await aiSourceFrame(camera.id));
    if (!frame) return jsonError(await tr("Không có ảnh"), 404);
    return new Response(new Uint8Array(frame.image), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Boxes": frame.boxes, "X-Count": frame.count },
    });
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
