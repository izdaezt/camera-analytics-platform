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
import { listPersonOptions, listVehicles } from "@/lib/queries";

const WIDE = "hidden @3xl:table-cell";

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requirePermission("plates.view");
  const { q, page } = await searchParams;
  const manage = can(user, "plates.manage");
  const locale = await getLocale();
  const t = await getT(views);
  const c = await getT(common);
  const [data, people] = await Promise.all([
    listVehicles({ q, page: Math.max(1, Number(page) || 1) }),
    manage && can(user, "faces.view") ? listPersonOptions() : null,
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
        <div className="@container rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("vehicles.plate")}</TableHead>
                <TableHead className={WIDE}>{t("vehicles.owner")}</TableHead>
                <TableHead className={WIDE}>{t("vehicles.type")}</TableHead>
                <TableHead className={WIDE}>{c("status")}</TableHead>
                <TableHead className={WIDE}>{t("people.validUntil")}</TableHead>
                {manage && <TableHead className="text-right">{c("actions")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((v) => {
                const status = <ActiveBadge active={v.status === "ALLOWED"} on={t("vehicles.allowed")} off={t("vehicles.blocked")} />;
                const until = v.validUntil ? formatDate(v.validUntil, locale) : c("unlimited");
                return (
                  <TableRow key={v.id}>
                    <TableCell className="whitespace-normal">
                      <div className="min-w-32 [overflow-wrap:anywhere]">
                        <span className="font-mono font-semibold">{v.plate}</span>
                        <div className="mt-1 space-y-1 text-xs text-muted-foreground @3xl:hidden">
                          <p>{v.ownerName} · {vehicleTypeLabel(v.type, c)}</p>
                          <p>{t("people.validUntil")}: {until}</p>
                          <p>{status}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className={`${WIDE} whitespace-normal [overflow-wrap:anywhere]`}>{v.ownerName}</TableCell>
                    <TableCell className={WIDE}>{vehicleTypeLabel(v.type, c)}</TableCell>
                    <TableCell className={WIDE}>{status}</TableCell>
                    <TableCell className={WIDE}>{until}</TableCell>
                    {manage && (
                      <TableCell>
                        <div className="flex flex-col items-end gap-2 @3xl:flex-row @3xl:justify-end">
                          <VehicleDialog
                            people={people}
                            vehicle={{ id: v.id, plate: v.plate, ownerName: v.ownerName, personId: v.personId, type: v.type, status: v.status, validUntil: dateInput(v.validUntil) }}
                          />
                          <DeleteVehicleButton id={v.id} plate={v.plate} />
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/vehicles?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
    </>
  );
}
