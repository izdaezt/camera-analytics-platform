"use server";

import { revalidatePath } from "next/cache";
import { assertCanDeleteRole, assertCanSaveRole, knownPermissions } from "@/lib/access-rules";
import { runAction } from "@/lib/action";
import { lockedActor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { idSchema, parse, roleSchema } from "@/lib/forms";

const refresh = () => {
  revalidatePath("/roles");
  revalidatePath("/users");
};

export async function saveRole(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await requirePermission("users.manage");
  return runAction(async () => {
    const { id, name } = parse(roleSchema, Object.fromEntries(form));
    const permissions = knownPermissions(form.getAll("permissions"));
    const saved = await db.$transaction(async (tx) => {
      const actor = await lockedActor(tx, me.id);
      const role = id ? await tx.role.findUnique({ where: { id } }) : null;
      if (id && !role) throw new UserError("Không tìm thấy vai trò", 404);
      assertCanSaveRole(actor, role, permissions);
      const data = { name, permissions };
      return id ? tx.role.update({ where: { id }, data }) : tx.role.create({ data });
    });
    await audit(me.id, id ? "role.update" : "role.create", saved.name);
    refresh();
    return saved.id;
  }, "Tên vai trò đã tồn tại");
}

export async function deleteRole(id: string): Promise<ActionResult> {
  const me = await requirePermission("users.manage");
  return runAction(async () => {
    const roleId = parse(idSchema, id);
    const name = await db.$transaction(async (tx) => {
      const actor = await lockedActor(tx, me.id);
      const role = await tx.role.findUnique({ where: { id: roleId }, include: { _count: { select: { users: true } } } });
      if (!role) throw new UserError("Không tìm thấy vai trò", 404);
      assertCanDeleteRole(actor, { system: role.system, permissions: role.permissions, userCount: role._count.users });
      await tx.role.delete({ where: { id: roleId } });
      return role.name;
    });
    await audit(me.id, "role.delete", name);
    refresh();
  });
}
