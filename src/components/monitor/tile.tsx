"use client";

import { TriangleAlert } from "lucide-react";
import { PeopleLog } from "@/components/monitor/people-log";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { Box, MonitorStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

export function Tile({ camera, count, canViewImages, children }: {
  camera: MonitorStatus["cameras"][number]; count: number | null; canViewImages: boolean; children: React.ReactNode;
}) {
  const t = useT(monitor);
  const crowded = count !== null && count >= camera.crowdThreshold;
  return (
    <section aria-label={camera.name} data-crowded={crowded}>
      <Card className={cn(crowded && "ring-2 ring-danger")}>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="font-medium">{camera.name}</h2>
              <p className="text-xs text-muted-foreground">{[camera.location, t("threshold", { n: camera.crowdThreshold })].filter(Boolean).join(" · ")}</p>
            </div>
            {!camera.detect && <Badge variant="secondary" data-testid="detect-off">{t("detectOff")}</Badge>}
            {crowded && (
              <Badge variant="destructive" role="alert"><TriangleAlert aria-hidden />{t("crowded")}</Badge>
            )}
          </div>
          {children}
          <dl className="grid grid-cols-2 gap-2">
            <div>
              <dt className="text-xs text-muted-foreground">{t("peopleNow")}</dt>
              <dd className={cn("text-3xl font-semibold tabular-nums", crowded && "text-danger")} data-testid="now">{count ?? "-"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("totalToday")}</dt>
              <dd className="text-3xl font-semibold tabular-nums" data-testid="total">{camera.total}</dd>
              {canViewImages && camera.source === "RTSP" && (
                <dd className="mt-1"><PeopleLog cameraId={camera.id} name={camera.name} total={camera.total} /></dd>
              )}
            </div>
          </dl>
        </CardContent>
      </Card>
    </section>
  );
}

// Toạ độ 0..1 theo khung gốc; khung chứa phải cùng tỉ lệ với hình.
export function Boxes({ boxes }: { boxes: { box: Box; trackId: number }[] }) {
  return boxes.map(({ box: [x, y, w, h], trackId }) => (
    <div
      key={trackId}
      aria-hidden
      data-testid="person-box"
      className="pointer-events-none absolute border-2 border-sky-400"
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
    >
      <span className="absolute top-0 left-0 bg-sky-400 px-1 text-[10px] leading-4 font-semibold text-black">#{trackId}</span>
    </div>
  ));
}
