"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { assertCanDeleteUser, assertCanSaveUser } from "@/lib/access-rules";
import { runAction } from "@/lib/action";
import { lockedActor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { idSchema, parse, userSchema } from "@/lib/forms";

const refresh = () => {
  revalidatePath("/users");
  revalidatePath("/roles");
};

export async function saveUser(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await requirePermission("users.manage");
  return runAction(async () => {
    const { id, password, ...data } = parse(userSchema, Object.fromEntries(form));
    const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
    const saved = await db.$transaction(async (tx) => {
      const actor = await lockedActor(tx, me.id);
      const role = await tx.role.findUnique({ where: { id: data.roleId } });
      if (!role) throw new UserError("Vai trò không tồn tại");
      const target = id ? await tx.user.findUnique({ where: { id }, include: { role: true } }) : null;
      if (id && !target) throw new UserError("Không tìm thấy người dùng", 404);
      assertCanSaveUser(
        actor,
        target && { id: target.id, roleId: target.roleId, permissions: target.role.permissions },
        { roleId: role.id, permissions: role.permissions, active: data.active },
      );
      if (!id) return tx.user.create({ data: { ...data, passwordHash: passwordHash! } });
      // Khoá hoặc đổi mật khẩu người khác thì đẩy họ ra ngay.
      if (!data.active || (passwordHash && id !== actor.id)) await tx.session.deleteMany({ where: { userId: id } });
      return tx.user.update({ where: { id }, data: { ...data, ...(passwordHash && { passwordHash }) } });
    });
    await audit(me.id, id ? "user.update" : "user.create", saved.email);
    refresh();
    return saved.id;
  }, "Email đã được dùng");
}

export async function deleteUser(id: string): Promise<ActionResult> {
  const me = await requirePermission("users.manage");
  return runAction(async () => {
    const userId = parse(idSchema, id);
    const email = await db.$transaction(async (tx) => {
      const actor = await lockedActor(tx, me.id);
      const target = await tx.user.findUnique({ where: { id: userId }, include: { role: true } });
      if (!target) throw new UserError("Không tìm thấy người dùng", 404);
      assertCanDeleteUser(actor, { id: target.id, permissions: target.role.permissions });
      await tx.user.delete({ where: { id: userId } }); // phiên xoá theo cascade
      return target.email;
    });
    await audit(me.id, "user.delete", email);
    refresh();
  });
}
