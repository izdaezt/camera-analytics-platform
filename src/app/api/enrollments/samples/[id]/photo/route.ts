import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("enroll.approve");
  if (user instanceof Response) return user;
  const { id } = await params;
  const sample = isUuid(id) ? await db.enrollmentSample.findUnique({ where: { id }, select: { photo: true } }) : null;
  if (!sample) return jsonError("Không có ảnh", 404);
  // no-store: từ chối là ảnh phải biến mất hẳn.
  return new Response(new Uint8Array(sample.photo), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
