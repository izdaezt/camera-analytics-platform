import { common, permissionNames, roleLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { Check, Minus } from "lucide-react";
import { PageHeader } from "@/components/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteRoleButton, RoleDialog } from "@/components/user-controls";
import { requirePermission } from "@/lib/auth";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import { listRoles } from "@/lib/queries";

export default async function RolesPage() {
  await requirePermission("users.manage");
  const roles = await listRoles();
  const t = await getT(views);
  const c = await getT(common);
  const permission = await getT(permissionNames);

  return (
    <>
      <PageHeader title={t("roles.title")} description={t("roles.description")}><RoleDialog /></PageHeader>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("roles.permission")}</TableHead>
              {roles.map((r) => (
                <TableHead key={r.id} className="h-auto py-2 text-center align-top">
                  <div className="flex flex-col items-center gap-1">
                    <span>{roleLabel(r.name, c)}</span>
                    <span className="text-xs font-normal text-muted-foreground">{t("roles.userCount", { n: r.userCount })}</span>
                    {r.system ? (
                      <span className="text-xs font-normal text-muted-foreground">{t("roles.fixed")}</span>
                    ) : (
                      <span className="flex gap-1">
                        <RoleDialog role={r} />
                        <DeleteRoleButton id={r.id} name={r.name} />
                      </span>
                    )}
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ALL_PERMISSIONS.map((p) => (
              <TableRow key={p}>
                <TableCell>{permission(p)}</TableCell>
                {roles.map((r) => (
                  <TableCell key={r.id} className="text-center">
                    {r.permissions.includes(p) ? (
                      <Check className="mx-auto size-4 text-success" aria-label={t("roles.yes")} />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted-foreground" aria-label={t("roles.no")} />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
