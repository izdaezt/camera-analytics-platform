import { Check, Minus } from "lucide-react";
import { PageHeader } from "@/components/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteRoleButton, RoleDialog } from "@/components/user-controls";
import { requirePermission } from "@/lib/auth";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";
import { listRoles } from "@/lib/queries";

export default async function RolesPage() {
  await requirePermission("users.manage");
  const roles = await listRoles();

  return (
    <>
      <PageHeader title="Vai trò" description="Ma trận quyền theo vai trò"><RoleDialog /></PageHeader>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quyền</TableHead>
              {roles.map((r) => (
                <TableHead key={r.id} className="h-auto py-2 text-center align-top">
                  <div className="flex flex-col items-center gap-1">
                    <span>{r.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">{r.userCount} người dùng</span>
                    {r.system ? (
                      <span className="text-xs font-normal text-muted-foreground">Cố định</span>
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
                <TableCell>{PERMISSIONS[p]}</TableCell>
                {roles.map((r) => (
                  <TableCell key={r.id} className="text-center">
                    {r.permissions.includes(p) ? (
                      <Check className="mx-auto size-4 text-success" aria-label="Có" />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted-foreground" aria-label="Không" />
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
