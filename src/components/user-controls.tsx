"use client";

import { Pencil, Plus, UserPlus } from "lucide-react";
import { deleteRole, saveRole } from "@/app/actions/roles";
import { deleteUser, saveUser } from "@/app/actions/users";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { RoleRow, UserRow } from "@/lib/contracts";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";

export function UserDialog({ user, roles }: { user?: Omit<UserRow, "createdAt">; roles: { id: string; name: string }[] }) {
  return (
    <FormDialog
      title={user ? `Sửa ${user.name}` : "Thêm người dùng"}
      trigger={
        user ? (
          <Button variant="outline" size="icon-sm" aria-label={`Sửa ${user.email}`}><Pencil aria-hidden /></Button>
        ) : (
          <Button><UserPlus aria-hidden />Thêm người dùng</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveUser} onSuccess={close}>
          {user && <input type="hidden" name="id" value={user.id} />}
          <Field id="email" name="email" type="email" label="Email" required autoComplete="off" defaultValue={user?.email} autoFocus />
          <Field id="name" name="name" label="Họ tên" required maxLength={100} defaultValue={user?.name} />
          <div className="space-y-2">
            <Label htmlFor="roleId">Vai trò</Label>
            <NativeSelect id="roleId" name="roleId" required defaultValue={user?.roleId ?? ""} className="w-full">
              <NativeSelectOption value="" disabled>Chọn vai trò</NativeSelectOption>
              {roles.map((r) => <NativeSelectOption key={r.id} value={r.id}>{r.name}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <Field
            id="password" name="password" type="password" label="Mật khẩu" autoComplete="new-password" minLength={8} required={!user}
            hint={user ? "Để trống = giữ mật khẩu cũ" : "Ít nhất 8 ký tự"}
          />
          <CheckField id="active" name="active" label="Được đăng nhập" defaultChecked={user?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteUserButton({ id, email }: { id: string; email: string }) {
  return <ConfirmButton iconOnly run={() => deleteUser(id)} label={`Xoá ${email}`} title={`Xoá tài khoản ${email}?`} description="Người này không đăng nhập được nữa. Không khôi phục được." />;
}

export function RoleDialog({ role }: { role?: RoleRow }) {
  return (
    <FormDialog
      title={role ? `Sửa vai trò ${role.name}` : "Thêm vai trò"}
      trigger={
        role ? (
          <Button variant="outline" size="icon-sm" aria-label={`Sửa vai trò ${role.name}`}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />Thêm vai trò</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveRole} onSuccess={close}>
          {role && <input type="hidden" name="id" value={role.id} />}
          <Field id="role-name" name="name" label="Tên vai trò" required maxLength={60} defaultValue={role?.name} autoFocus />
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Quyền</legend>
            {ALL_PERMISSIONS.map((p) => (
              <CheckField key={p} id={`perm-${p}`} name="permissions" value={p} label={PERMISSIONS[p]} defaultChecked={role?.permissions.includes(p)} />
            ))}
          </fieldset>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteRoleButton({ id, name }: { id: string; name: string }) {
  return <ConfirmButton iconOnly run={() => deleteRole(id)} label={`Xoá vai trò ${name}`} title={`Xoá vai trò ${name}?`} description="Chỉ xoá được vai trò không còn người dùng." />;
}
