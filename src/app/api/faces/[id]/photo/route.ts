import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("faces.view");
  if (user instanceof Response) return user;
  const { id } = await params;
  const face = isUuid(id) ? await db.faceSample.findUnique({ where: { id }, select: { photo: true } }) : null;
  if (!face) return jsonError(await tr("Không có ảnh"), 404);
  // no-store: xoá người là ảnh phải biến mất hẳn, không còn trong cache trình duyệt.
  return new Response(new Uint8Array(face.photo), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
