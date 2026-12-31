"use client";

import { Images, LayoutGrid, Table2 } from "lucide-react";
import { useRef, useState } from "react";
import { NxTestButton, type NxOptions } from "@/components/monitor/nx-test";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import { groupOf, type Direction, type Kind, type KindFilter, type Side } from "@/lib/sightings";

type Sighting = { id: string; time: string; at: string; kind: Kind; direction: Direction | null; side: Side | null; hasBox: boolean };
type Filter = { today: boolean; kind: KindFilter };
type View = "grid" | "table";

const VIEW_KEY = "sightingView";
const FILTERS = { all: "filterAll", person: "filterPerson", vehicle: "filterVehicle" } as const;

/** Số lượt hôm nay của một loại và nút mở lịch sử (thời gian, loại, hướng, ảnh) lọc sẵn đúng loại đó. */
export function SightingStat({ cameraId, name, total, kind, testId, canSend }: {
  cameraId: string; name: string; total: number; kind: "person" | "vehicle"; testId: string;
  canSend: boolean; // được gửi lượt sang Nx (máy chủ vẫn kiểm quyền khi gửi)
}) {
  const t = useT(monitor);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Sighting[]>([]);
  const [nx, setNx] = useState<NxOptions>(); // chỉ có với người được gửi sang Nx
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"loading" | "failed" | "ready">("loading");
  const [filter, setFilter] = useState<Filter>({ today: true, kind });
  const [view, setView] = useState<View>("grid");
  const [day, setDay] = useState<string | null>(null); // ngày máy chủ đã lọc, trang sau gửi lại đúng ngày này
  const latest = useRef(0); // bỏ phản hồi về muộn của lần tải trước khi đổi bộ lọc hoặc mở lại

  const load = async (wanted: Filter, next?: { before: string; day: string | null }) => {
    const request = ++latest.current;
    setState("loading");
    try {
      const query = new URLSearchParams({ camera: cameraId });
      if (wanted.today) query.set("day", next?.day ?? "today");
      if (wanted.kind !== "all") query.set("kind", wanted.kind);
      if (next) query.set("before", next.before);
      const response = await fetch(`/api/sightings?${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data: { items: Sighting[]; more: boolean; day: string | null; nx?: NxOptions } = await response.json();
      if (request !== latest.current) return;
      setItems((old) => (next ? [...old, ...data.items] : data.items));
      setMore(data.more);
      setDay(data.day);
      setNx(data.nx);
      setState("ready");
    } catch {
      if (request === latest.current) setState("failed");
    }
  };

  const show = (wanted: Filter) => {
    setFilter(wanted);
    setItems([]);
    setMore(false);
    void load(wanted);
  };

  const openLog = () => {
    // Trình duyệt chặn localStorage thì dùng kiểu lưới, không nhớ.
    try {
      setView(localStorage.getItem(VIEW_KEY) === "table" ? "table" : "grid");
    } catch {}
    setOpen(true);
    show({ today: true, kind });
  };

  const choose = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {}
  };

  const toggle = (label: string, pressed: boolean, onClick: () => void, icon?: React.ReactNode) => (
    <Button key={label} size="sm" variant={pressed ? "default" : "outline"} aria-pressed={pressed} onClick={() => { if (!pressed) onClick(); }}>
      {icon}{label}
    </Button>
  );
  const kindOf = (item: Sighting) => t(`kind_${groupOf(item.kind)}`);
  const directionOf = (item: Sighting) => (item.direction ? t(`direction_${item.direction}`) : "—");
  const sendButton = (item: Sighting) => canSend && nx && <span className="mt-1 block"><NxTestButton item={item} cameraName={name} nx={nx} /></span>;
  const photo = (item: Sighting, className: string) => (
    <a href={`/api/sightings/${item.id}/photo`} target="_blank" rel="noreferrer" className="block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/sightings/${item.id}/photo`} alt={t("sightingAlt", { kind: kindOf(item), time: item.time })} loading="lazy" className={className} />
    </a>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? openLog() : setOpen(false))}>
      <dd className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={openLog} aria-label={t(kind === "person" ? "openPeople" : "openVehicles", { n: total })} className="min-h-7 min-w-7 cursor-pointer text-left text-lg font-semibold tabular-nums hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11">
          <span data-testid={testId}>{total}</span>
        </button>
        <DialogTrigger asChild>
          <Button variant="outline" size="icon-sm" title={t(kind === "person" ? "viewPeopleShort" : "viewVehiclesShort")} aria-label={t(kind === "person" ? "viewPeople" : "viewVehicles", { name, n: total })}>
            <Images aria-hidden />
          </Button>
        </DialogTrigger>
      </dd>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("sightingLog", { name })}</DialogTitle>
          <DialogDescription>{t("sightingLogNote")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div role="group" aria-label={t("peopleLogRange")} className="flex gap-2">
              {[true, false].map((today) => toggle(t(today ? "rangeToday" : "rangeAll"), filter.today === today, () => show({ ...filter, today })))}
            </div>
            <div role="group" aria-label={t("viewMode")} className="flex gap-2">
              {toggle(t("viewTable"), view === "table", () => choose("table"), <Table2 aria-hidden />)}
              {toggle(t("viewGrid"), view === "grid", () => choose("grid"), <LayoutGrid aria-hidden />)}
            </div>
            <div role="group" aria-label={t("kindFilter")} className="flex w-full flex-wrap gap-2">
              {(["all", "person", "vehicle"] as const).map((value) => toggle(t(FILTERS[value]), filter.kind === value, () => show({ ...filter, kind: value })))}
            </div>
          </div>
          {state === "ready" && items.length === 0 && <p className="text-muted-foreground">{t(filter.today ? "peopleLogEmptyToday" : "peopleLogEmpty")}</p>}
          {view === "grid" ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <li key={item.id}>
                  {photo(item, "w-full rounded-lg border")}
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">{item.time}</p>
                  <div className="text-xs">{[kindOf(item), directionOf(item), item.side && t(`side_${item.side}`)].filter(Boolean).join(" · ")}</div>
                  {sendButton(item)}
                </li>
              ))}
            </ul>
          ) : items.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-1 sm:px-2">{t("colTime")}</TableHead>
                  <TableHead className="px-1 sm:px-2">{t("colKind")}</TableHead>
                  <TableHead className="px-1 sm:px-2">{t("colDirection")}</TableHead>
                  <TableHead className="px-1 text-right sm:px-2">{t("colImage")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="px-1 whitespace-normal tabular-nums sm:px-2">{item.time}{sendButton(item)}</TableCell>
                    <TableCell className="px-1 whitespace-normal sm:px-2">{kindOf(item)}</TableCell>
                    <TableCell className="px-1 whitespace-normal sm:px-2">
                      {directionOf(item)}
                      {item.side && <span className="block text-xs text-muted-foreground">{t(`side_${item.side}`)}</span>}
                    </TableCell>
                    <TableCell className="w-px px-1 sm:px-2">{photo(item, "ml-auto h-12 w-20 max-w-none rounded border object-cover sm:h-16 sm:w-28")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {state === "failed" && <p role="alert" className="text-danger">{t("peopleLogFailed")}</p>}
          {state === "loading" && <p className="text-muted-foreground">{t("loading")}</p>}
          {more && <Button variant="outline" disabled={state === "loading"} onClick={() => void load(filter, { before: items[items.length - 1].id, day })}>{t("loadMore")}</Button>}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
