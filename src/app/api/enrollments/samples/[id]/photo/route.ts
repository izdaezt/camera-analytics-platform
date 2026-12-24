import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("enroll.approve");
  if (user instanceof Response) return user;
  const sample = await db.enrollmentSample.findUnique({ where: { id: (await params).id }, select: { photo: true } });
  if (!sample) return jsonError("Không có ảnh", 404);
  // no-store: từ chối là ảnh phải biến mất hẳn.
  return new Response(new Uint8Array(sample.photo), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
