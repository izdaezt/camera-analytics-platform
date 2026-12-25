"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { doorsMessages } from "@/i18n/messages/doors";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { idSchema, parse } from "@/lib/forms";
import { ACTIVATION_MS, hashToken, newToken } from "@/lib/kiosk";

const refresh = () => revalidatePath("/doors");

export async function saveDoor(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  const t = await getT(doorsMessages);
  const checkbox = z.preprocess((v) => v === "on", z.boolean());
  const schema = z.object({
    id: z.union([z.literal(""), idSchema]).optional(),
    name: z.string({ error: t("needName") }).trim().min(1, t("needName")).max(100, t("invalid")),
    location: z.string().trim().max(200, t("invalid")).default(""),
    direction: z.enum(["IN", "OUT", "BOTH"], t("invalid")),
    accessMode: z.enum(["ALL", "LIST"], t("invalid")),
    unlockSeconds: z.coerce.number(t("badSeconds")).int(t("badSeconds")).min(1, t("badSeconds")).max(60, t("badSeconds")),
    livenessRequired: checkbox,
    showName: checkbox,
    active: checkbox,
  });
  return runAction(async () => {
    const { id, ...data } = parse(schema, Object.fromEntries(form));
    const door = id ? await db.door.update({ where: { id }, data }) : await db.door.create({ data });
    await audit(user.id, id ? "door.update" : "door.create", door.name);
    refresh();
    return door.id;
  }, t("duplicate"));
}

export async function deleteDoor(id: string): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return runAction(async () => {
    const door = await db.door.delete({ where: { id: parse(idSchema, id) } });
    await audit(user.id, "door.delete", door.name);
    refresh();
  });
}

/** Mã chỉ trả về đúng lần này; DB giữ hash. */
export async function createActivation(id: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const user = await requirePermission("doors.manage");
  const t = await getT(doorsMessages);
  const token = newToken();
  const result = await runAction(async () => {
    const { count } = await db.door.updateMany({
      where: { id: parse(idSchema, id) },
      data: { activationHash: hashToken(token), activationExpires: new Date(Date.now() + ACTIVATION_MS) },
    });
    if (!count) throw new UserError(t("notFound"));
    await audit(user.id, "door.activation", id);
  });
  return result.ok ? { ok: true, token } : result;
}

export async function revokeDevice(id: string): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return runAction(async () => {
    const door = await db.door.update({
      where: { id: parse(idSchema, id) },
      data: { deviceTokenHash: null, activationHash: null, activationExpires: null },
    });
    await audit(user.id, "door.revoke", door.name);
    refresh();
  });
}
