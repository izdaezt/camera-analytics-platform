import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { tr } from "@/lib/errors-server";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser("events.view");
  if (user instanceof Response) return user;
  const event = await db.event.findUnique({ where: { id: (await params).id }, select: { snapshot: true } });
  if (!event?.snapshot) return jsonError(await tr("Không có ảnh"), 404);
  return new Response(new Uint8Array(event.snapshot), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
