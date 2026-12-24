import { common, vehicleTypeLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getLocale, getT } from "@/i18n/server";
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
  const locale = await getLocale();
  const t = await getT(views);
  const c = await getT(common);
  const [data, people] = await Promise.all([
    listVehicles({ q, page: Math.max(1, Number(page) || 1) }),
    manage && can(user, "faces.view")
      ? listPeople({}).then((r) => r.items.map(({ id, name, code }) => ({ id, name, code })))
      : null,
  ]);

  return (
    <>
      <PageHeader title={t("vehicles.title")} description={t("vehicles.description")}>
        {manage && <VehicleDialog people={people} />}
      </PageHeader>
      <SearchBar q={q} path="/vehicles" label={t("vehicles.search")} />
      {data.items.length === 0 ? (
        <EmptyState icon={Car} title={t(q ? "vehicles.noMatch" : "vehicles.empty")} description={t(q ? "people.tryOther" : "vehicles.emptyHint")} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("vehicles.plate")}</TableHead>
                <TableHead>{t("vehicles.owner")}</TableHead>
                <TableHead>{t("vehicles.type")}</TableHead>
                <TableHead>{c("status")}</TableHead>
                <TableHead>{t("people.validUntil")}</TableHead>
                {manage && <TableHead className="text-right">{c("actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-mono font-semibold">{v.plate}</TableCell>
                  <TableCell>{v.ownerName}</TableCell>
                  <TableCell>{vehicleTypeLabel(v.type, c)}</TableCell>
                  <TableCell><ActiveBadge active={v.status === "ALLOWED"} on={t("vehicles.allowed")} off={t("vehicles.blocked")} /></TableCell>
                  <TableCell>{v.validUntil ? formatDate(v.validUntil, locale) : c("unlimited")}</TableCell>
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
