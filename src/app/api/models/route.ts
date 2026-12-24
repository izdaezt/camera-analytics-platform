import { aiModels } from "@/lib/ai";
import { apiUser } from "@/lib/auth";
import { localizedError } from "@/lib/errors-server";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser("models.manage");
  if (user instanceof Response) return user;
  try {
    return Response.json(await aiModels());
  } catch (error) {
    const { message, status } = await localizedError(error);
    return jsonError(message, status);
  }
}
