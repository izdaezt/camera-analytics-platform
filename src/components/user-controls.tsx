"use client";

import { useT } from "@/i18n/client";
import { common, permissionNames, roleLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { Pencil, Plus, UserPlus } from "lucide-react";
import { deleteRole, saveRole } from "@/app/actions/roles";
import { deleteUser, saveUser } from "@/app/actions/users";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { RoleRow, UserRow } from "@/lib/contracts";
import { ALL_PERMISSIONS } from "@/lib/permissions";

export function UserDialog({ user, roles }: { user?: Omit<UserRow, "createdAt">; roles: { id: string; name: string }[] }) {
  const t = useT(views);
  const c = useT(common);
  return (
    <FormDialog
      title={user ? t("users.editTitle", { name: user.name }) : t("users.add")}
      trigger={
        user ? (
          <Button variant="outline" size="icon-sm" aria-label={t("users.edit", { email: user.email })}><Pencil aria-hidden /></Button>
        ) : (
          <Button><UserPlus aria-hidden />{t("users.add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveUser} onSuccess={close}>
          {user && <input type="hidden" name="id" value={user.id} />}
          <Field id="email" name="email" type="email" label={t("login.email")} required autoComplete="off" defaultValue={user?.email} autoFocus />
          <Field id="name" name="name" label={t("users.fullName")} required maxLength={100} defaultValue={user?.name} />
          <div className="space-y-2">
            <Label htmlFor="roleId">{t("users.role")}</Label>
            <NativeSelect id="roleId" name="roleId" required defaultValue={user?.roleId ?? ""} className="w-full">
              <NativeSelectOption value="" disabled>{t("users.chooseRole")}</NativeSelectOption>
              {roles.map((r) => <NativeSelectOption key={r.id} value={r.id}>{roleLabel(r.name, c)}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <Field
            id="password" name="password" type="password" label={t("users.password")} autoComplete="new-password" minLength={8} required={!user}
            hint={t(user ? "users.keepPassword" : "users.minPassword")}
          />
          <CheckField id="active" name="active" label={t("users.canSignIn")} defaultChecked={user?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteUserButton({ id, email }: { id: string; email: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteUser(id)} label={t("users.deleteLabel", { email })} title={t("users.deleteTitle", { email })} description={t("users.deleteHint")} />;
}

export function RoleDialog({ role }: { role?: RoleRow }) {
  const t = useT(views);
  const c = useT(common);
  const permission = useT(permissionNames);
  return (
    <FormDialog
      title={role ? t("roles.editTitle", { name: roleLabel(role.name, c) }) : t("roles.add")}
      trigger={
        role ? (
          <Button variant="outline" size="icon-sm" aria-label={t("roles.editTitle", { name: roleLabel(role.name, c) })}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />{t("roles.add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveRole} onSuccess={close}>
          {role && <input type="hidden" name="id" value={role.id} />}
          <Field id="role-name" name="name" label={t("roles.name")} required maxLength={60} defaultValue={role?.name} autoFocus />
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{t("roles.permission")}</legend>
            {ALL_PERMISSIONS.map((p) => (
              <CheckField key={p} id={`perm-${p}`} name="permissions" value={p} label={permission(p)} defaultChecked={role?.permissions.includes(p)} />
            ))}
          </fieldset>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteRoleButton({ id, name }: { id: string; name: string }) {
  const t = useT(views);
  const c = useT(common);
  const shown = roleLabel(name, c);
  return <ConfirmButton iconOnly run={() => deleteRole(id)} label={t("roles.deleteLabel", { name: shown })} title={t("roles.deleteTitle", { name: shown })} description={t("roles.deleteHint")} />;
}
