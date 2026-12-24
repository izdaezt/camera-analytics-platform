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

  return (
    <>
      <PageHeader title="Người dùng" description="Tài khoản đăng nhập hệ thống"><UserDialog roles={options} /></PageHeader>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead>Họ tên</TableHead>
              <TableHead>Vai trò</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Tạo ngày</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map(({ createdAt, ...u }) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.email}</TableCell>
                <TableCell>{u.name}</TableCell>
                <TableCell>{u.roleName}</TableCell>
                <TableCell><ActiveBadge active={u.active} /></TableCell>
                <TableCell>{formatDate(createdAt)}</TableCell>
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
