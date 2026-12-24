import { common, roleLabel, userNameLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
import { ActiveBadge } from "@/components/badges";
import { formatDate } from "@/components/labels";
import { PageHeader } from "@/components/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteUserButton, UserDialog } from "@/components/user-controls";
import { requirePermission } from "@/lib/auth";
import { listRoles, listUsers } from "@/lib/queries";

export default async function UsersPage() {
  const me = await requirePermission("users.manage");
  const [users, roles] = await Promise.all([listUsers(), listRoles()]);
  const options = roles.map(({ id, name }) => ({ id, name }));
  const locale = await getLocale();
  const t = await getT(views);
  const c = await getT(common);

  return (
    <>
      <PageHeader title={t("users.title")} description={t("users.description")}><UserDialog roles={options} /></PageHeader>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("login.email")}</TableHead>
              <TableHead>{t("users.fullName")}</TableHead>
              <TableHead>{t("users.role")}</TableHead>
              <TableHead>{c("status")}</TableHead>
              <TableHead>{t("users.created")}</TableHead>
              <TableHead className="text-right">{c("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map(({ createdAt, ...u }) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.email}</TableCell>
                <TableCell>{userNameLabel(u.name, c)}</TableCell>
                <TableCell>{roleLabel(u.roleName, c)}</TableCell>
                <TableCell><ActiveBadge active={u.active} /></TableCell>
                <TableCell>{formatDate(createdAt, locale)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <UserDialog user={u} roles={options} />
                    {u.id !== me.id && <DeleteUserButton id={u.id} email={u.email} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
