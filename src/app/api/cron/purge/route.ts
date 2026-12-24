import { isCronCall } from "@/lib/cron";
import { purgeOld } from "@/lib/retention";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isCronCall(request.headers.get("authorization"))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await purgeOld();
    return Response.json({ ok: true });
  } catch (error) {
    console.error("cron purge:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
