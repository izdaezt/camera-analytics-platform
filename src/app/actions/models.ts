"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { aiActivateModel, aiDeleteModel, aiDownloadModel } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { localizedError } from "@/lib/errors-server";
import { z } from "zod";
import { parse } from "@/lib/forms";
import { reembedBatch, reembedStatus, type ReembedBatch, type ReembedStatus } from "@/lib/reembed";

type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };

async function reply<T>(work: () => Promise<T>): Promise<Reply<T>> {
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    return { ok: false, error: (await localizedError(error)).message };
  }
}

export async function reembedInfo(): Promise<Reply<ReembedStatus>> {
  await requirePermission("models.manage");
  return reply(reembedStatus);
}

export async function reembedFaces(cursor: string | null): Promise<Reply<ReembedBatch>> {
  const user = await requirePermission("models.manage");
  return reply(async () => {
    const batch = await reembedBatch(typeof cursor === "string" ? cursor.slice(0, 80) : null);
    if (batch.done) await audit(user.id, "model.reembed", `${batch.model}: ${batch.done} mẫu, còn ${batch.remaining}`);
    if (!batch.cursor) revalidatePath("/people");
    return batch;
  });
}

// Mã model là chữ (ví dụ "sface-2021dec"), không phải ID bản ghi.
const modelIdSchema = z.string().min(1, "Thiếu mã bản ghi").max(64);

async function modelAction(id: string, action: string, call: (id: string) => Promise<unknown>): Promise<ActionResult> {
  const user = await requirePermission("models.manage");
  return runAction(async () => {
    const modelId = parse(modelIdSchema, id);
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
