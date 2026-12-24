"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { ActionResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { idSchema, parse, vehicleSchema } from "@/lib/forms";

export async function saveVehicle(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requirePermission("plates.manage");
  return runAction(async () => {
    const { id, ...data } = parse(vehicleSchema, Object.fromEntries(form));
    if (data.personId && !(await db.person.findUnique({ where: { id: data.personId }, select: { id: true } }))) {
      throw new UserError("Người được liên kết không tồn tại");
    }
    const vehicle = id ? await db.vehicle.update({ where: { id }, data }) : await db.vehicle.create({ data });
    await audit(user.id, id ? "vehicle.update" : "vehicle.create", vehicle.plate);
    revalidatePath("/vehicles");
    return vehicle.id;
  }, "Biển số này đã được đăng ký");
}

export async function deleteVehicle(id: string): Promise<ActionResult> {
  const user = await requirePermission("plates.manage");
  return runAction(async () => {
    const vehicle = await db.vehicle.delete({ where: { id: parse(idSchema, id) } });
    await audit(user.id, "vehicle.delete", vehicle.plate);
    revalidatePath("/vehicles");
  });
}
