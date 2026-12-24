import { revalidatePath } from "next/cache";
import { aiUploadModel } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { apiUser } from "@/lib/auth";
import { localizedError, tr } from "@/lib/errors-server";
import { checkModelUpload, MAX_MODEL_BYTES } from "@/lib/model-upload";
import { jsonError, limitedFormData, sameOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError(await tr("Nguồn yêu cầu không hợp lệ"), 403);
  const user = await apiUser("models.manage");
  if (user instanceof Response) return user;
  if (Number(request.headers.get("content-length")) > MAX_MODEL_BYTES + 64 * 1024) return fail(await tr("File tối đa 500 MB"), 413);
  const form = await limitedFormData(request, MAX_MODEL_BYTES + 64 * 1024);
  if (!form) return fail(await tr("Dữ liệu gửi lên không hợp lệ"), 400);
  try {
    const { file, task, name } = await checkModelUpload(form);
    const { id } = await aiUploadModel(file, file.name, task, name);
    await audit(user.id, "model.upload", `${task} ${name}`);
    revalidatePath("/models");
    return Response.json({ ok: true, id });
  } catch (error) {
    const { message, status } = await localizedError(error);
    return fail(message, status);
  }
}
