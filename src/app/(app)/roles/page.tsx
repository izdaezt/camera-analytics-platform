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

  const meta = (r: (typeof roles)[number]) => (
    <>
      <span className="text-xs font-normal text-muted-foreground">{t("roles.userCount", { n: r.userCount })}</span>
      {r.system ? (
        <span className="text-xs font-normal text-muted-foreground">{t("roles.fixed")}</span>
      ) : (
        <span className="flex gap-1">
          <RoleDialog role={r} />
          <DeleteRoleButton id={r.id} name={r.name} />
        </span>
      )}
    </>
  );

  return (
    <>
      <PageHeader title={t("roles.title")} description={t("roles.description")}><RoleDialog /></PageHeader>
      <div className="@container space-y-3">
      {/* Khung hẹp: ma trận không đủ chỗ cho cột vai, mỗi vai một khối. */}
      <ul className="space-y-3 @3xl:hidden">
        {roles.map((r) => (
          <li key={r.id} aria-label={roleLabel(r.name, c)} className="space-y-2 rounded-xl border bg-card p-4 [overflow-wrap:anywhere]">
            <h2 className="font-medium">{roleLabel(r.name, c)}</h2>
            <div className="flex flex-wrap items-center gap-2">{meta(r)}</div>
            <ul className="space-y-1 text-sm">
              {r.permissions.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {permission(p)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
        <div className="hidden rounded-xl border bg-card @3xl:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("roles.permission")}</TableHead>
                {roles.map((r) => (
                  <TableHead key={r.id} className="h-auto py-2 text-center align-top">
                    <div className="flex min-w-24 flex-col items-center gap-1 whitespace-normal [overflow-wrap:anywhere]">
                      <span>{roleLabel(r.name, c)}</span>
                      {meta(r)}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ALL_PERMISSIONS.map((p) => (
                <TableRow key={p}>
                  <TableCell className="whitespace-normal">{permission(p)}</TableCell>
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
      </div>
    </>
  );
}
