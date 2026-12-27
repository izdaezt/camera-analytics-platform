"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLiveFeed } from "@/components/monitor/live-feed";
import { RtspView } from "@/components/monitor/rtsp-view";
import { Tile } from "@/components/monitor/tile";
import { WebcamView } from "@/components/monitor/webcam-view";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { MonitorStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

const REFRESH_MS = 2000;

export function MonitorBoard({ groupId, initial, serverless, canViewImages }: {
  groupId: string; initial: MonitorStatus; serverless: boolean; canViewImages: boolean;
}) {
  const t = useT(monitor);
  const [status, setStatus] = useState(initial);
  const [failed, setFailed] = useState<"" | "refreshFailed" | "sessionExpired">("");
  // Số người theo khung đang hiện trên từng ô, để ô và cột bên luôn khớp.
  const [seen, setSeen] = useState<Record<string, number | null>>({});
  const report = useCallback((id: string, count: number | null) => setSeen((s) => (s[id] === count ? s : { ...s, [id]: count })), []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch(`/api/monitor?group=${encodeURIComponent(groupId)}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (response.status === 401) return setFailed("sessionExpired");
        if (!response.ok) throw new Error();
        setStatus(await response.json());
        setFailed("");
      } catch {
        if (controller.signal.aborted) return;
        setFailed("refreshFailed");
      }
      timer = setTimeout(refresh, REFRESH_MS);
    };
    timer = setTimeout(refresh, REFRESH_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [groupId]);

  const rtsp = status.cameras.filter((c) => c.source === "RTSP").map((c) => c.id).join();
  const feed = useLiveFeed(groupId, rtsp, !serverless);

  const countOf = (camera: MonitorStatus["cameras"][number]) =>
    !camera.detect || (camera.source === "RTSP" && camera.state !== "running") ? null : (seen[camera.id] ?? camera.count);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        {failed && (
          <Alert variant="destructive">
            <AlertDescription>
              {t(failed)} {failed === "sessionExpired" && <Link href="/login" className="underline">{t("signInAgain")}</Link>}
            </AlertDescription>
          </Alert>
        )}
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {status.cameras.map((camera) => (
            <li key={camera.id} className="min-w-0">
              <Tile camera={camera} count={countOf(camera)} canViewImages={canViewImages}>
                {camera.source === "RTSP" ? (
                  <RtspView camera={camera} feed={feed} serverless={serverless} onCount={report} />
                ) : (
                  <WebcamView camera={camera} onCount={report} />
                )}
              </Tile>
            </li>
          ))}
        </ul>
      </div>

      <aside className="min-w-0 space-y-4">
        <section aria-label={t("current")}>
          <Card>
            <CardHeader><CardTitle>{t("current")}</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {status.cameras.map((camera) => {
                  const count = countOf(camera);
                  const crowded = count !== null && count >= camera.crowdThreshold;
                  return (
                    <li key={camera.id} className={cn("flex items-center justify-between gap-3 text-sm", crowded && "font-medium text-danger")}>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{camera.name}{crowded && ` · ${t("crowded")}`}{!camera.detect && ` · ${t("detectOff")}`}</span>
                      <span className="text-lg tabular-nums">{count ?? "-"}</span>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </section>
        <section aria-label={t("alerts")}>
          <Card>
            <CardHeader><CardTitle>{t("alerts")}</CardTitle></CardHeader>
            <CardContent>
              {status.alerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noAlerts")}</p>
              ) : (
                <ul className="space-y-3">
                  {status.alerts.map((alert) => (
                    <li key={alert.id} className="flex items-start justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                      <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                        <p className="font-medium">{alert.cameraName}</p>
                        <p>{alert.label}</p>
                        <p className="text-xs text-muted-foreground">{alert.time}</p>
                      </div>
                      {canViewImages && alert.hasSnapshot && (
                        <a href={`/api/events/${alert.id}/snapshot`} target="_blank" rel="noreferrer" className="shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/events/${alert.id}/snapshot`} alt={t("viewImage", { name: alert.cameraName, time: alert.time })} loading="lazy" className="h-12 w-16 rounded border object-cover" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>
      </aside>
    </div>
  );
}
