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

const WIDE = "hidden @3xl:table-cell";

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
      <div className="@container rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("login.email")}</TableHead>
              <TableHead className={WIDE}>{t("users.fullName")}</TableHead>
              <TableHead className={WIDE}>{t("users.role")}</TableHead>
              <TableHead className={WIDE}>{c("status")}</TableHead>
              <TableHead className={WIDE}>{t("users.created")}</TableHead>
              <TableHead className="text-right">{c("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map(({ createdAt, ...u }) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium whitespace-normal">
                  <div className="min-w-32 [overflow-wrap:anywhere]">
                    {u.email}
                    <div className="mt-1 space-y-1 text-xs font-normal text-muted-foreground @3xl:hidden">
                      <p>{userNameLabel(u.name, c)} · {roleLabel(u.roleName, c)}</p>
                      <p>{t("users.created")}: {formatDate(createdAt, locale)}</p>
                      <p><ActiveBadge active={u.active} /></p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className={`${WIDE} whitespace-normal [overflow-wrap:anywhere]`}>{userNameLabel(u.name, c)}</TableCell>
                <TableCell className={`${WIDE} whitespace-normal [overflow-wrap:anywhere]`}>{roleLabel(u.roleName, c)}</TableCell>
                <TableCell className={WIDE}><ActiveBadge active={u.active} /></TableCell>
                <TableCell className={WIDE}>{formatDate(createdAt, locale)}</TableCell>
                <TableCell>
                  <div className="flex flex-col items-end gap-2 @3xl:flex-row @3xl:justify-end">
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
