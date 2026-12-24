import { aiModels } from "@/lib/ai";
import { apiUser } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import { jsonError } from "@/lib/request";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser("models.manage");
  if (user instanceof Response) return user;
  try {
    return Response.json(await aiModels());
  } catch (error) {
    const { message, status } = errorMessage(error);
    return jsonError(message, status);
  }
}
