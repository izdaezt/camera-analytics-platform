import { activateDevice } from "@/lib/kiosk";
import { errorMessage } from "@/lib/errors";
import { jsonError, sameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError("forbidden", 403);
  try {
    const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
    const token = typeof body?.token === "string" ? body.token : "";
    if (!token || token.length > 100 || !(await activateDevice(token))) return jsonError("invalid", 410);
    return Response.json({ ok: true });
  } catch (error) {
    const { status } = errorMessage(error);
    return jsonError("error", status);
  }
}
