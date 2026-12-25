"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { messages } from "@/i18n/messages/enroll";
import { getT } from "@/i18n/server";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { photosFrom } from "@/lib/enroll";
import * as enrollment from "@/lib/enrollment";
import { appOrigin } from "@/lib/enrollment-rules";
import { UserError } from "@/lib/errors";

// Lỗi của module là khoá dịch; chuỗi khác (lỗi dùng chung) giữ nguyên.
async function run(work: () => Promise<string | void>): Promise<ActionResult> {
  const t = await getT(messages);
  let vars: Record<string, string | number> | undefined;
  const result = await runAction(
    () =>
      work().catch((error) => {
        if (error instanceof UserError) vars = error.vars;
        throw error;
      }),
    "errDuplicateCode",
  );
  return result.ok ? result : { ok: false, error: t(result.error as keyof typeof messages.vi, vars) };
}

const refresh = () => {
  revalidatePath("/enrollments");
  revalidatePath("/people");
  revalidatePath("/doors/[id]/access", "page");
};

export type InviteResult = { ok: true; link: string; qr: string } | { ok: false; error: string };

export async function createInvite(form: FormData): Promise<InviteResult> {
  const user = await requirePermission("enroll.approve");
  let made: { link: string; qr: string } | undefined;
  const result = await run(async () => {
    const origin = appOrigin(await headers());
    const { id, token } = await enrollment.createInvite(Object.fromEntries(form), user.id);
    const link = `${origin}/join/${token}`;
    made = { link, qr: await QRCode.toDataURL(link, { margin: 2, width: 320 }) };
    await audit(user.id, "invite.create", id);
    revalidatePath("/enrollments");
  });
  return result.ok ? { ok: true, ...made! } : result;
}

export async function revokeInvite(id: string): Promise<ActionResult> {
  const user = await requirePermission("enroll.approve");
  return run(async () => {
    await enrollment.revokeInvite(id);
    await audit(user.id, "invite.revoke", id);
    revalidatePath("/enrollments");
  });
}

// Công khai: quyền gửi là token của link mời, giới hạn trong submitRequest.
export async function submitJoin(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(async () => {
    await enrollment.submitRequest(String(form.get("token") ?? ""), Object.fromEntries(form), photosFrom(form));
  });
}

export async function approveRequest(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("enroll.approve");
  return run(async () => {
    const input = { ...Object.fromEntries(form), doorIds: form.getAll("doorIds") };
    const person = await enrollment.approveRequest(form.get("requestId"), input, user.id);
    await audit(user.id, "enrollment.approve", person.code);
    refresh();
    return person.id;
  });
}

export async function rejectRequest(id: string): Promise<ActionResult> {
  const user = await requirePermission("enroll.approve");
  return run(async () => {
    await enrollment.rejectRequest(id, user.id);
    await audit(user.id, "enrollment.reject", id);
    refresh();
  });
}

export async function grantAccess(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return run(async () => {
    const doorId = String(form.get("doorId"));
    const target = form.has("department") ? { department: form.get("department") } : { personId: form.get("personId") };
    const count = await enrollment.grantDoor(doorId, target);
    await audit(user.id, "door.grant", `${doorId}: ${count}`);
    refresh();
  });
}

export async function revokeAccess(doorId: string, target: { personId?: string; department?: string }): Promise<ActionResult> {
  const user = await requirePermission("doors.manage");
  return run(async () => {
    await enrollment.revokeDoor(doorId, target);
    await audit(user.id, "door.revoke", `${doorId}: ${target.department ?? target.personId}`);
    refresh();
  });
}
