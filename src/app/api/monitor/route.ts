import { getLocale } from "@/i18n/server";
import { apiUser } from "@/lib/auth";
import { localizedError, tr } from "@/lib/errors-server";
import { isUuid } from "@/lib/ids";
import { monitorStatus } from "@/lib/monitor-data";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await apiUser("live.crowd");
  if (user instanceof Response) return user;
  const group = new URL(request.url).searchParams.get("group") ?? "";
  if (!isUuid(group)) return jsonError(await tr("Mã bản ghi không hợp lệ"), 400);
  try {
    return Response.json(await monitorStatus(group, await getLocale()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
