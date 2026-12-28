import { getT } from "@/i18n/server";
import { views } from "@/i18n/messages/views";
import { Ban, Car, History, ScanFace, ServerCrash, ServerCog, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { AutoRefresh, DashboardCharts } from "@/components/dashboard-charts";
import { EventTable } from "@/components/event-table";
import { EmptyState, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth";
import { getDashboard } from "@/lib/queries";
import { localDate } from "@/lib/time";

export default async function DashboardPage() {
  const user = await requirePermission("dashboard.view");
  const [data, t] = await Promise.all([getDashboard(), getT(views)]);
  const { today, registered } = data;
  const day = localDate(new Date());
  const events = (filter: string) => `/events?${filter}&from=${day}&to=${day}` as Route;
  const stats = [
    { label: t("dash.faces"), value: today.faces, note: t("dash.facesNote", { n: registered.people }), icon: ScanFace, href: events("type=FACE") },
    { label: t("dash.plates"), value: today.plates, note: t("dash.platesNote", { n: registered.vehicles }), icon: Car, href: events("type=PLATE") },
    { label: t("dash.denied"), value: today.denied, note: t("dash.deniedNote"), icon: Ban, href: events("decision=DENIED") },
    { label: t("dash.alerts"), value: today.alerts, note: t("dash.alertsNote"), icon: TriangleAlert, href: "/alerts" as Route },
  ];
  const Status = data.aiOnline ? ServerCog : ServerCrash;

  return (
    <>
      <AutoRefresh />
      <PageHeader title={t("dash.title")} description={t("dash.today")}>
        <Badge variant="outline" className={data.aiOnline ? "border-success/40 text-success" : "border-danger/40 text-danger"}>
          <Status aria-hidden />
          {t(data.aiOnline ? "dash.aiOnline" : "dash.aiOffline")}
        </Badge>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, note, icon: Icon, href }) => {
          const card = (
            <Card key={label} role="group" aria-label={label} className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
                  {label}
                  <Icon className="size-4" aria-hidden />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-semibold">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{note}</p>
              </CardContent>
            </Card>
          );
          // Trang đích cần events.view.
          return can(user, "events.view") ? (
            <Link key={label} href={href} className="rounded-xl outline-none hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring">{card}</Link>
          ) : card;
        })}
      </div>
      <DashboardCharts hourly={data.hourly} daily={data.daily} crowd={data.crowd} />
      {/* Tên, biển số trong sự kiện cần quyền events.view */}
      {can(user, "events.view") && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            {t("dash.recent")}
            <Link href="/events" className="text-sm font-normal text-primary hover:underline">{t("dash.viewAll")}</Link>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.recent.length === 0 ? (
            <EmptyState icon={History} title={t("dash.noEvents")} description={t("dash.noEventsHint")} />
          ) : (
            <EventTable items={data.recent} />
          )}
        </CardContent>
      </Card>
      )}
    </>
  );
}
