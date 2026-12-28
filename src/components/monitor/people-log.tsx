"use client";

import { Images } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";

type Sighting = { id: string; time: string };

/** Nút mở danh sách thời gian và ảnh của từng lượt người. */
export function PeopleLog({ cameraId, name, total }: { cameraId: string; name: string; total: number }) {
  const t = useT(monitor);
  const [items, setItems] = useState<Sighting[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"loading" | "failed" | "ready">("loading");
  const [todayOnly, setTodayOnly] = useState(true);
  const [day, setDay] = useState<string | null>(null); // ngày máy chủ đã lọc, trang sau gửi lại đúng ngày này
  const latest = useRef(0); // bỏ phản hồi về muộn của lần tải trước khi đổi chế độ hoặc mở lại

  const load = async (today: boolean, next?: { before: string; day: string | null }) => {
    const request = ++latest.current;
    setState("loading");
    try {
      const query = new URLSearchParams({ camera: cameraId });
      if (today) query.set("day", next?.day ?? "today");
      if (next) query.set("before", next.before);
      const response = await fetch(`/api/sightings?${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data: { items: Sighting[]; more: boolean; day: string | null } = await response.json();
      if (request !== latest.current) return;
      setItems((old) => (next ? [...old, ...data.items] : data.items));
      setMore(data.more);
      setDay(data.day);
      setState("ready");
    } catch {
      if (request === latest.current) setState("failed");
    }
  };

  const show = (today: boolean) => {
    setTodayOnly(today);
    setItems([]);
    setMore(false);
    void load(today);
  };

  return (
    <Dialog onOpenChange={(open) => { if (open) show(true); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" aria-label={t("viewPeople", { name, n: total })}>
          <Images aria-hidden />{t("viewPeopleShort")}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("peopleLog", { name })}</DialogTitle>
          <DialogDescription>{t("peopleLogNote")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div role="group" aria-label={t("peopleLogRange")} className="flex gap-2">
            {[true, false].map((today) => (
              <Button key={String(today)} size="sm" variant={todayOnly === today ? "default" : "outline"} aria-pressed={todayOnly === today} onClick={() => { if (todayOnly !== today) show(today); }}>
                {t(today ? "rangeToday" : "rangeAll")}
              </Button>
            ))}
          </div>
          {state === "ready" && items.length === 0 && <p className="text-muted-foreground">{t(todayOnly ? "peopleLogEmptyToday" : "peopleLogEmpty")}</p>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <li key={item.id}>
                <a href={`/api/sightings/${item.id}/photo`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/sightings/${item.id}/photo`} alt={t("sightingAlt", { time: item.time })} loading="lazy" className="w-full rounded-lg border" />
                </a>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">{item.time}</p>
              </li>
            ))}
          </ul>
          {state === "failed" && <p role="alert" className="text-danger">{t("peopleLogFailed")}</p>}
          {state === "loading" && <p className="text-muted-foreground">{t("loading")}</p>}
          {more && <Button variant="outline" disabled={state === "loading"} onClick={() => void load(todayOnly, { before: items[items.length - 1].id, day })}>{t("loadMore")}</Button>}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
