"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import { ops } from "@/i18n/messages/ops";
import { audit } from "@/lib/audit";
import { can, requirePermission, requireUser } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { errorMessage, UserError } from "@/lib/errors";
import { isUuid } from "@/lib/ids";
import { urlProblem } from "@/lib/webhook";
import { sendCommand } from "@/lib/webhook-delivery";

export type SecretResult = { ok: true; secret?: string } | { ok: false; error: string };

const newSecret = () => randomBytes(32).toString("base64url");

async function attempt<T extends object>(work: () => Promise<T | void>) {
  try {
    return { ok: true as const, ...((await work()) as T) };
  } catch (error) {
    if (error instanceof UserError) return { ok: false as const, error: error.message };
    errorMessage(error); // ghi log, không lộ chi tiết
    return { ok: false as const, error: (await getT(ops))("errorGeneric") };
  }
}

async function findDoor(doorId: string) {
  const door = isUuid(doorId) ? await db.door.findUnique({ where: { id: doorId } }) : null;
  if (!door) throw new UserError((await getT(ops))("errorNoDoor"), 404);
  return door;
}

export async function saveWebhook(doorId: string, url: string): Promise<SecretResult> {
  const user = await requirePermission("doors.manage");
  return attempt<{ secret?: string }>(async () => {
    const t = await getT(ops);
    const door = await findDoor(doorId);
    const value = typeof url === "string" ? url.trim().slice(0, 500) : "";
    if (value) {
      const problem = await urlProblem(value);
      if (problem) throw new UserError(t(`url_${problem}`));
    }
    const secret = value && !door.webhookSecret ? newSecret() : undefined;
    await db.door.update({
      where: { id: door.id },
      data: { webhookUrl: value || null, ...(value ? (secret ? { webhookSecret: secret } : {}) : { webhookSecret: null }) },
    });
    await audit(user.id, "doors.webhook.save", door.name);
    revalidatePath(`/doors/${door.id}/webhook`);
    return { secret };
  });
}

export async function rotateWebhookSecret(doorId: string): Promise<SecretResult> {
  const user = await requirePermission("doors.manage");
  return attempt(async () => {
    const door = await findDoor(doorId);
    if (!door.webhookUrl) throw new UserError((await getT(ops))("errorNotConfigured"));
    const secret = newSecret();
    await db.door.update({ where: { id: door.id }, data: { webhookSecret: secret } });
    await audit(user.id, "doors.webhook.secret", door.name);
    revalidatePath(`/doors/${door.id}/webhook`);
    return { secret };
  });
}

async function command(doorId: string, kind: "test" | "remote") {
  const door = await findDoor(doorId);
  const t = await getT(ops);
  const { webhookUrl, webhookSecret } = door;
  if (!webhookUrl || !webhookSecret) throw new UserError(t("errorNotConfigured"));
  if (kind === "remote" && !door.active) throw new UserError(t("errorDisabled"));
  // Gửi thử, mở từ xa: chỉ là khoá chống gửi trùng của webhook, không phải ID bản ghi.
  const result = await sendCommand({ door: { id: door.id, webhookUrl, webhookSecret }, kind, key: randomUUID(), seconds: door.unlockSeconds });
  revalidatePath(`/doors/${door.id}/webhook`);
  return { door, ok: Boolean(result?.ok), t };
}

export async function testWebhook(doorId: string): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return attempt(async () => {
    const { door, ok, t } = await command(doorId, "test");
    await audit(user.id, "doors.webhook.test", door.name);
    if (!ok) throw new UserError(t("testFailed"));
  });
}

export async function remoteUnlock(doorId: string): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return attempt(async () => {
    const { door, ok, t } = await command(doorId, "remote");
    await audit(user.id, "doors.remote_unlock", `${door.name}${ok ? "" : " (thất bại)"}`);
    if (!ok) throw new UserError(t("errorNoResponse"));
  });
}

/** Vận hành (enroll.approve) hoặc người quản lý cửa mới được đóng cảnh báo; vai chỉ xem thì không. */
export async function ackAlert(alertId: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!can(user, "events.view") || !(can(user, "enroll.approve") || can(user, "doors.manage"))) redirect("/forbidden");
  return attempt(async () => {
    // Chỉ ghi lần đầu: người bấm sau không đè người đã xử lý.
    const { count } = isUuid(alertId)
      ? await db.alert.updateMany({ where: { id: alertId, ackAt: null }, data: { ackAt: new Date(), ackById: user.id } })
      : { count: 0 };
    if (count) await audit(user.id, "alerts.ack", alertId);
    revalidatePath("/alerts");
  });
}
