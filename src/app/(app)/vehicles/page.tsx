import { Car } from "lucide-react";
import { ActiveBadge } from "@/components/badges";
import { dateInput, formatDate } from "@/components/labels";
import { EmptyState, PageHeader } from "@/components/page";
import { Pagination, SearchBar } from "@/components/search-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteVehicleButton, VehicleDialog } from "@/components/vehicle-controls";
import { can, requirePermission } from "@/lib/auth";
import { listPeople, listVehicles } from "@/lib/queries";

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requirePermission("plates.view");
  const { q, page } = await searchParams;
  const manage = can(user, "plates.manage");
  const [data, people] = await Promise.all([
    listVehicles({ q, page: Math.max(1, Number(page) || 1) }),
    manage && can(user, "faces.view")
      ? listPeople({}).then((r) => r.items.map(({ id, name, code }) => ({ id, name, code })))
      : null,
  ]);

  return (
    <>
      <PageHeader title="Biển số" description="Xe đã đăng ký ra vào">
        {manage && <VehicleDialog people={people} />}
      </PageHeader>
      <SearchBar q={q} path="/vehicles" label="Tìm theo biển số hoặc chủ xe" />
      {data.items.length === 0 ? (
        <EmptyState icon={Car} title={q ? "Không có xe khớp" : "Chưa có biển số nào"} description={q ? "Thử từ khoá khác." : "Thêm biển số để hệ thống cho phép hoặc từ chối xe."} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Biển số</TableHead>
                <TableHead>Chủ xe</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Hiệu lực đến</TableHead>
                {manage && <TableHead className="text-right">Thao tác</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-mono font-semibold">{v.plate}</TableCell>
                  <TableCell>{v.ownerName}</TableCell>
                  <TableCell>{v.type}</TableCell>
                  <TableCell><ActiveBadge active={v.status === "ALLOWED"} on="Được phép" off="Bị chặn" /></TableCell>
                  <TableCell>{v.validUntil ? formatDate(v.validUntil) : "Không giới hạn"}</TableCell>
                  {manage && (
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <VehicleDialog
                          people={people}
                          vehicle={{ id: v.id, plate: v.plate, ownerName: v.ownerName, personId: v.personId, type: v.type, status: v.status, validUntil: dateInput(v.validUntil) }}
                        />
                        <DeleteVehicleButton id={v.id} plate={v.plate} />
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/vehicles?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
    </>
  );
}
