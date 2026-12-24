import type { Prisma } from "@/generated/prisma/client";
import { UserError } from "./errors";

// Tuần tự hoá thay đổi người dùng/vai trò và đọc lại quyền người gọi trong transaction,
// để hai quản trị viên không thể khoá lẫn nhau cùng lúc.
export async function lockedActor(tx: Prisma.TransactionClient, id: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('access-control'))`;
  const user = await tx.user.findUnique({ where: { id }, include: { role: true } });
  if (!user?.active || !user.role.permissions.includes("users.manage")) throw new UserError("Không đủ quyền", 403);
  return { id, permissions: user.role.permissions };
}
