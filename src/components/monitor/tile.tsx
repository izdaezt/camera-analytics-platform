"use client";

import { TriangleAlert } from "lucide-react";
import { SightingStat } from "@/components/monitor/people-log";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { Box, MonitorStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

/** Kiểu chữ xanh của trạng thái đang hoạt động, giống nhãn "online" ở Dashboard. */
export const ONLINE = "border-success/40 text-success";

// Hàng đầu thẻ: khung hình biết trạng thái của mình, thẻ biết tên và ngưỡng.
export type TileHead = (status: React.ReactNode) => React.ReactNode;

export function Tile({ camera, count, canViewImages, canSend, children }: {
  camera: MonitorStatus["cameras"][number]; count: number | null; canViewImages: boolean; canSend: boolean; children: (head: TileHead) => React.ReactNode;
}) {
  const t = useT(monitor);
  const crowded = count !== null && count >= camera.crowdThreshold;
  const head: TileHead = (status) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {status}
      <h2 className="min-w-0 font-bold [overflow-wrap:anywhere]">{camera.name}</h2>
      <span className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">{[camera.location, t("threshold", { n: camera.crowdThreshold })].filter(Boolean).join(" · ")}</span>
      {camera.source === "RTSP" && <span className="text-xs text-muted-foreground">RTSP</span>}
      {!camera.detect && <Badge variant="secondary" data-testid="detect-off">{t("detectOff")}</Badge>}
      {crowded && (
        <Badge variant="destructive" role="alert"><TriangleAlert aria-hidden />{t("crowded")}</Badge>
      )}
    </div>
  );
  const value = "text-lg leading-7 font-semibold tabular-nums";
  const label = "text-[11px] leading-tight text-muted-foreground";
  const stat = "flex min-w-0 flex-col justify-between";
  return (
    <section aria-label={camera.name} data-crowded={crowded}>
      <Card size="sm" className={cn(crowded && "ring-2 ring-danger")}>
        <CardContent className="space-y-2">
          {children(head)}
          <dl className="grid grid-cols-3 gap-x-2">
            <div className={stat}>
              <dt className={label}>{t("peopleNow")}</dt>
              <dd className={cn(value, crowded && "text-danger")} data-testid="now">{count ?? "-"}</dd>
            </div>
            <div className={stat}>
              <dt className={label}>{t("totalToday")}</dt>
              {canViewImages && camera.source === "RTSP" ? (
                <SightingStat cameraId={camera.id} name={camera.name} total={camera.total} kind="person" testId="total" canSend={canSend} />
              ) : (
                <dd className={value} data-testid="total">{camera.total}</dd>
              )}
            </div>
            {/* Webcam không đếm xe: hiện số 0 sẽ làm người xem tưởng không có xe. */}
            {camera.source === "RTSP" && (
              <div className={stat}>
                <dt className={label}>{t("vehiclesToday")}</dt>
                {canViewImages ? (
                  <SightingStat cameraId={camera.id} name={camera.name} total={camera.vehicles} kind="vehicle" testId="vehicles" canSend={canSend} />
                ) : (
                  <dd className={value} data-testid="vehicles">{camera.vehicles}</dd>
                )}
              </div>
            )}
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
