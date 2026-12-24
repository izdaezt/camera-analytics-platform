// Quy tắc quản trị người dùng/vai trò: không ai được cấp hay đụng vào quyền mình không có.
import { ALL_PERMISSIONS, type Permission } from "./permissions";
import { UserError } from "./errors";

export const covers = (actor: readonly string[], permissions: readonly string[]) => permissions.every((p) => actor.includes(p));

export const knownPermissions = (values: unknown[]) => ALL_PERMISSIONS.filter((p) => values.includes(p));

type Actor = { id: string; permissions: readonly string[] };

export function assertCanSaveUser(
  actor: Actor,
  target: { id: string; roleId: string; permissions: readonly string[] } | null,
  next: { roleId: string; permissions: readonly string[]; active: boolean },
) {
  if (target && target.id === actor.id) {
    if (!next.active) throw new UserError("Không thể khoá chính mình");
    if (next.roleId !== target.roleId) throw new UserError("Không thể tự đổi vai trò của mình");
  }
  if (target && !covers(actor.permissions, target.permissions)) throw new UserError("Người này có quyền cao hơn bạn", 403);
  if (!covers(actor.permissions, next.permissions)) throw new UserError("Không thể gán vai trò có quyền bạn không có", 403);
}

export function assertCanDeleteUser(actor: Actor, target: { id: string; permissions: readonly string[] }) {
  if (target.id === actor.id) throw new UserError("Không thể xoá chính mình");
  if (!covers(actor.permissions, target.permissions)) throw new UserError("Người này có quyền cao hơn bạn", 403);
}

export function assertCanSaveRole(actor: Actor, role: { system: boolean; permissions: readonly string[] } | null, next: readonly Permission[]) {
  if (role?.system) throw new UserError("Không sửa được vai hệ thống");
  if (role && !covers(actor.permissions, role.permissions)) throw new UserError("Vai này có quyền cao hơn bạn", 403);
  if (!covers(actor.permissions, next)) throw new UserError("Không thể cấp quyền bạn không có", 403);
}

export function assertCanDeleteRole(actor: Actor, role: { system: boolean; permissions: readonly string[]; userCount: number }) {
  if (role.system) throw new UserError("Không xoá được vai hệ thống");
  if (role.userCount > 0) throw new UserError("Vai đang có người dùng, hãy chuyển họ sang vai khác trước");
  if (!covers(actor.permissions, role.permissions)) throw new UserError("Vai này có quyền cao hơn bạn", 403);
}
