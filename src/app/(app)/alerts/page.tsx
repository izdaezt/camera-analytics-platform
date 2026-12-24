import { BellOff } from "lucide-react";
import { AckButton } from "@/components/ops/ack-button";
import { EmptyState, PageHeader } from "@/components/page";
import { Pagination } from "@/components/search-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { intlLocale, translator } from "@/i18n/core";
import { getLocale } from "@/i18n/server";
import { common, eventLabel, userNameLabel } from "@/i18n/messages/common";
import { ops } from "@/i18n/messages/ops";
import { ALERT_TYPES, type AlertType } from "@/lib/alerts";
import { can, requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { appTimezone } from "@/lib/time";

const PAGE_SIZE = 20;

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requirePermission("events.view");
  const canAck = can(user, "enroll.approve") || can(user, "doors.manage");
  const page = Math.min(Math.max(1, Math.floor(Number((await searchParams).page)) || 1), 10_000);
  const include = { door: { select: { name: true } }, event: { select: { type: true, label: true, inCount: true, outCount: true } }, ackBy: { select: { name: true } } };
  const [open, openCount, done] = await Promise.all([
    db.alert.findMany({ where: { ackAt: null }, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.alert.count({ where: { ackAt: null } }),
    db.alert.findMany({ where: { ackAt: { not: null } }, include, orderBy: { ackAt: "desc" }, take: PAGE_SIZE }),
  ]);
  const locale = await getLocale();
  const t = translator(ops, locale);
  const c = translator(common, locale);
  const stamp = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: appTimezone(), dateStyle: "short", timeStyle: "medium" });
  const typeName = (type: string) => (ALERT_TYPES.includes(type as AlertType) ? t(type as AlertType) : type);

  const table = (rows: typeof open, handled: boolean) => (
    <div className="rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("time")}</TableHead>
            <TableHead>{t("type")}</TableHead>
            <TableHead>{t("door")}</TableHead>
            <TableHead>{t("detail")}</TableHead>
            {handled ? (
              <>
                <TableHead>{t("handledBy")}</TableHead>
                <TableHead>{t("handledAt")}</TableHead>
              </>
            ) : (
              canAck && <TableHead><span className="sr-only">{t("resolve")}</span></TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((alert) => (
            <TableRow key={alert.id}>
              <TableCell>{stamp.format(alert.createdAt)}</TableCell>
              <TableCell className="font-medium">{typeName(alert.type)}</TableCell>
              <TableCell>{alert.door?.name ?? "-"}</TableCell>
              <TableCell>{alert.event ? eventLabel(alert.event, c) : "-"}</TableCell>
              {handled ? (
                <>
                  <TableCell>{alert.ackBy ? userNameLabel(alert.ackBy.name, c) : t("deletedUser")}</TableCell>
                  <TableCell>{alert.ackAt && stamp.format(alert.ackAt)}</TableCell>
                </>
              ) : (
                canAck && (
                  <TableCell className="text-right">
                    <AckButton id={alert.id} label={t("resolveLabel", { type: typeName(alert.type), door: alert.door?.name ?? "-" })} />
                  </TableCell>
                )
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <>
      <PageHeader title={t("alerts")} description={t("openCount", { count: openCount })} />
      <section className="space-y-3" aria-labelledby="open-alerts">
        <h2 id="open-alerts" className="font-medium">{t("openAlerts")}</h2>
        {open.length === 0 ? <EmptyState icon={BellOff} title={t("noOpen")} /> : table(open, false)}
        {openCount > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={openCount} href={(n) => `/alerts?page=${n}`} />}
      </section>
      {done.length > 0 && (
        <section className="space-y-3" aria-labelledby="done-alerts">
          <h2 id="done-alerts" className="font-medium">{t("doneAlerts")}</h2>
          {table(done, true)}
        </section>
      )}
    </>
  );
}
