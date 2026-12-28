import { BellOff, Users } from "lucide-react";
import Link from "next/link";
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
import { appTimezone, localDate, startOfDay } from "@/lib/time";

const PAGE_SIZE = 20;
const WIDE = "hidden @3xl:table-cell";
const WRAP = `${WIDE} whitespace-normal [overflow-wrap:anywhere]`;

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requirePermission("events.view");
  const canAck = can(user, "enroll.approve") || can(user, "doors.manage");
  const page = Math.min(Math.max(1, Math.floor(Number((await searchParams).page)) || 1), 10_000);
  const include = { door: { select: { name: true } }, event: { select: { type: true, label: true, inCount: true, outCount: true } }, ackBy: { select: { name: true } } };
  // Sự kiện đông người không phải bản ghi Alert (không có cửa, không xử lý tay): mục riêng, cùng quyền events.view
  // với trang Sự kiện; số hôm nay đếm như thẻ Cảnh báo đông ở Dashboard.
  const crowdWhere = { type: "CROWD" as const, decision: "ALERT" as const };
  const [open, openCount, done, crowd, crowdToday] = await Promise.all([
    db.alert.findMany({ where: { ackAt: null }, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.alert.count({ where: { ackAt: null } }),
    db.alert.findMany({ where: { ackAt: { not: null } }, include, orderBy: { ackAt: "desc" }, take: PAGE_SIZE }),
    db.event.findMany({
      where: crowdWhere,
      select: { id: true, type: true, label: true, inCount: true, outCount: true, createdAt: true, camera: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE,
    }),
    db.event.count({ where: { ...crowdWhere, createdAt: { gte: startOfDay(localDate(new Date())) } } }),
  ]);
  const locale = await getLocale();
  const t = translator(ops, locale);
  const c = translator(common, locale);
  const stamp = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: appTimezone(), dateStyle: "short", timeStyle: "medium" });
  const typeName = (type: string) => (ALERT_TYPES.includes(type as AlertType) ? t(type as AlertType) : type);

  const handler = (alert: (typeof open)[number]) => (alert.ackBy ? userNameLabel(alert.ackBy.name, c) : t("deletedUser"));
  const table = (rows: typeof open, handled: boolean) => (
    <div className="@container rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className={WIDE}>{t("time")}</TableHead>
            <TableHead>{t("type")}</TableHead>
            <TableHead className={WIDE}>{t("door")}</TableHead>
            <TableHead className={WIDE}>{t("detail")}</TableHead>
            {handled ? (
              <>
                <TableHead className={WIDE}>{t("handledBy")}</TableHead>
                <TableHead className={WIDE}>{t("handledAt")}</TableHead>
              </>
            ) : (
              canAck && <TableHead><span className="sr-only">{t("resolve")}</span></TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((alert) => (
            <TableRow key={alert.id}>
              <TableCell className={WIDE}>{stamp.format(alert.createdAt)}</TableCell>
              <TableCell className="font-medium whitespace-normal">
                <div className="min-w-32 [overflow-wrap:anywhere]">
                  {typeName(alert.type)}
                  <div className="mt-1 space-y-1 text-xs font-normal text-muted-foreground @3xl:hidden">
                    <p>{[alert.door?.name, alert.event && eventLabel(alert.event, c)].filter(Boolean).join(" · ")}</p>
                    <p>{stamp.format(alert.createdAt)}</p>
                    {handled && <p>{t("handledBy")}: {handler(alert)} · {alert.ackAt && stamp.format(alert.ackAt)}</p>}
                  </div>
                </div>
              </TableCell>
              <TableCell className={WRAP}>{alert.door?.name ?? "-"}</TableCell>
              <TableCell className={WRAP}>{alert.event ? eventLabel(alert.event, c) : "-"}</TableCell>
              {handled ? (
                <>
                  <TableCell className={WRAP}>{handler(alert)}</TableCell>
                  <TableCell className={WIDE}>{alert.ackAt && stamp.format(alert.ackAt)}</TableCell>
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
      <PageHeader title={t("alerts")} description={`${t("openCount", { count: openCount })} · ${t("crowdToday", { count: crowdToday })}`} />
      <section className="space-y-3" aria-labelledby="open-alerts">
        <h2 id="open-alerts" className="font-medium">{t("openAlerts")}</h2>
        {open.length === 0 ? <EmptyState icon={BellOff} title={t("noOpen")} /> : table(open, false)}
        {openCount > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={openCount} href={(n) => `/alerts?page=${n}`} />}
      </section>
      <section className="space-y-3" aria-labelledby="crowd-alerts">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="crowd-alerts" className="font-medium">{t("crowdAlerts")}</h2>
            <p className="text-sm text-muted-foreground">{t("crowdHint", { n: PAGE_SIZE })}</p>
          </div>
          <Link href="/events?type=CROWD" className="text-sm text-primary underline-offset-4 hover:underline">{t("crowdAll")}</Link>
        </div>
        {crowd.length === 0 ? (
          <EmptyState icon={Users} title={t("noCrowd")} />
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {crowd.map((event) => (
              <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-3 [overflow-wrap:anywhere]">
                <p className="min-w-0"><span className="font-medium">{event.camera?.name ?? "-"}</span> · {eventLabel(event, c)}</p>
                <p className="text-muted-foreground tabular-nums">{stamp.format(event.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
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
