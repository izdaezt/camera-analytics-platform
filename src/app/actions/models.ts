"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { aiActivateModel, aiDeleteModel, aiDownloadModel } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { idSchema, parse } from "@/lib/forms";

async function modelAction(id: string, action: string, call: (id: string) => Promise<unknown>): Promise<ActionResult> {
  const user = await requirePermission("models.manage");
  return runAction(async () => {
    const modelId = parse(idSchema, id);
    await call(modelId);
    await audit(user.id, action, modelId);
    revalidatePath("/models");
    revalidatePath("/people"); // đổi model nhúng thì cảnh báo mẫu cũ
  });
}

export async function downloadModel(id: string) {
  return modelAction(id, "model.download", aiDownloadModel);
}

export async function activateModel(id: string) {
  return modelAction(id, "model.activate", aiActivateModel);
}

export async function deleteModel(id: string) {
  return modelAction(id, "model.delete", aiDeleteModel);
}
