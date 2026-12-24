import { Download, Filter, History } from "lucide-react";
import Link from "next/link";
import { EventTable } from "@/components/event-table";
import { DECISION_LABEL, TYPE_LABEL } from "@/components/labels";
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
  const filter: EventFilter = {
    type: p.type && Object.hasOwn(TYPE_LABEL, p.type) ? (p.type as EventFilter["type"]) : undefined,
    decision: p.decision && Object.hasOwn(DECISION_LABEL, p.decision) ? (p.decision as EventFilter["decision"]) : undefined,
    cameraId: p.cameraId || undefined,
    from: p.from && DATE.test(p.from) ? p.from : undefined,
    to: p.to && DATE.test(p.to) ? p.to : undefined,
  };
  const query = Object.fromEntries(Object.entries(filter).filter(([, v]) => v)) as Record<string, string>;
  const [data, cameras] = await Promise.all([listEvents({ ...filter, page: Math.max(1, Number(p.page) || 1) }), listCameras()]);
  const selects = [
    { name: "type", label: "Loại", options: Object.entries(TYPE_LABEL), value: filter.type },
    { name: "decision", label: "Quyết định", options: Object.entries(DECISION_LABEL), value: filter.decision },
    { name: "cameraId", label: "Camera", options: cameras.map((c) => [c.id, c.name]), value: filter.cameraId },
  ];

  return (
    <>
      <PageHeader title="Sự kiện" description="Lịch sử nhận diện">
        <Button asChild variant="outline">
          <a href={`/api/events/export?${new URLSearchParams(query)}`} download>
            <Download aria-hidden />
            Xuất CSV
          </a>
        </Button>
      </PageHeader>
      <form key={JSON.stringify(query)} action="/events" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3 lg:grid-cols-6">
        {selects.map((s) => (
          <div key={s.name} className="space-y-2">
            <Label htmlFor={s.name}>{s.label}</Label>
            <NativeSelect id={s.name} name={s.name} defaultValue={s.value ?? ""} className="w-full">
              <NativeSelectOption value="">Tất cả</NativeSelectOption>
              {s.options.map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
            </NativeSelect>
          </div>
        ))}
        <div className="space-y-2">
          <Label htmlFor="from">Từ ngày</Label>
          <Input id="from" type="date" name="from" defaultValue={filter.from} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">Đến ngày</Label>
          <Input id="to" type="date" name="to" defaultValue={filter.to} />
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit"><Filter aria-hidden />Lọc</Button>
          <Button asChild variant="ghost"><Link href="/events">Bỏ lọc</Link></Button>
        </div>
      </form>
      {data.items.length === 0 ? (
        <EmptyState icon={History} title="Không có sự kiện" description="Mở Giám sát để nhận diện, hoặc nới bộ lọc." />
      ) : (
        <div className="rounded-xl border bg-card"><EventTable items={data.items} /></div>
      )}
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} href={(n) => `/events?${new URLSearchParams({ ...query, page: String(n) })}`} />
    </>
  );
}
