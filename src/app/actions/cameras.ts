"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { cameraSchema, idSchema, parse } from "@/lib/forms";

const refresh = () => {
  revalidatePath("/cameras");
  revalidatePath("/live");
  revalidatePath("/live-demo");
};

export async function saveCamera(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const { id, ...data } = parse(cameraSchema, Object.fromEntries(form));
    const camera = id ? await db.camera.update({ where: { id }, data }) : await db.camera.create({ data });
    await audit(user.id, id ? "camera.update" : "camera.create", camera.name);
    refresh();
    return camera.id;
  }, "Tên camera đã tồn tại");
}

export async function deleteCamera(id: string): Promise<ActionResult> {
  const user = await requirePermission("cameras.manage");
  return runAction(async () => {
    const camera = await db.camera.delete({ where: { id: parse(idSchema, id) } });
    await audit(user.id, "camera.delete", camera.name);
    refresh();
  });
}
