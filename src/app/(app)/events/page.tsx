import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { Decision, EventType } from "@/generated/prisma/enums";
import { Download, Filter, History } from "lucide-react";
import Link from "next/link";
import { EventTable } from "@/components/event-table";
import { EmptyState, PageHeader } from "@/components/page";
import { Pagination } from "@/components/search-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { requirePermission } from "@/lib/auth";
import type { EventFilter } from "@/lib/contracts";
import { listCameras, listEvents } from "@/lib/queries";

type Params = { type?: string; decision?: string; cameraId?: string; from?: string; to?: string; page?: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function EventsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermission("events.view");
  const p = await searchParams;
  const t = await getT(views);
  const c = await getT(common);
  const filter: EventFilter = {
    type: p.type && Object.hasOwn(EventType, p.type) ? (p.type as EventFilter["type"]) : undefined,
    decision: p.decision && Object.hasOwn(Decision, p.decision) ? (p.decision as EventFilter["decision"]) : undefined,
    cameraId: p.cameraId || undefined,
    from: p.from && DATE.test(p.from) ? p.from : undefined,
    to: p.to && DATE.test(p.to) ? p.to : undefined,
  };
  const query = Object.fromEntries(Object.entries(filter).filter(([, v]) => v)) as Record<string, string>;
  const filtered = Object.keys(query).length > 0;
  const [data, cameras] = await Promise.all([listEvents({ ...filter, page: Math.max(1, Number(p.page) || 1) }), listCameras()]);
  const selects = [
    { name: "type", label: t("events.type"), options: Object.values(EventType).map((v) => [v, c(`type.${v}`)]), value: filter.type },
    { name: "decision", label: t("events.decision"), options: Object.values(Decision).map((v) => [v, c(`decision.${v}`)]), value: filter.decision },
    { name: "cameraId", label: t("events.camera"), options: cameras.map((c) => [c.id, c.name]), value: filter.cameraId },
  ];

  return (
    <>
      <PageHeader title={t("events.title")} description={t("events.description")}>
        <Button asChild variant="outline">
          <a href={`/api/events/export?${new URLSearchParams(query)}`} download>
            <Download aria-hidden />
            {t("events.export")}
          </a>
        </Button>
      </PageHeader>
      <form key={JSON.stringify(query)} action="/events" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3 lg:grid-cols-6">
        {selects.map((s) => (
          <div key={s.name} className="space-y-2">
            <Label htmlFor={s.name}>{s.label}</Label>
            <NativeSelect id={s.name} name={s.name} defaultValue={s.value ?? ""} className="w-full">
              <NativeSelectOption value="">{t("events.all")}</NativeSelectOption>
              {s.options.map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
            </NativeSelect>
          </div>
        ))}
        <div className="space-y-2">
          <Label htmlFor="from">{t("events.from")}</Label>
          <Input id="from" type="date" name="from" defaultValue={filter.from} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">{t("events.to")}</Label>
          <Input id="to" type="date" name="to" defaultValue={filter.to} />
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit"><Filter aria-hidden />{t("events.filter")}</Button>
          <Button asChild variant="ghost"><Link href="/events">{c("clearFilter")}</Link></Button>
        </div>
      </form>
      {data.items.length === 0 ? (
        // Có bộ lọc mà trống là do lọc, không phải do chưa có sự kiện.
        <EmptyState
          icon={History}
          title={t(filtered ? "events.noMatch" : "events.empty")}
          description={t(filtered ? "events.noMatchHint" : "events.emptyHint")}
        />
      ) : (
        <div className="rounded-xl border bg-card"><EventTable items={data.items} /></div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/events?${new URLSearchParams({ ...query, page: String(n) })}`} />
    </>
  );
}
