"use client";

import { Pause, Play } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { setCameraPaused, setGroupPaused } from "@/app/actions/cameras";
import { LayoutPicker, useGridLayout } from "@/components/monitor/layout-picker";
import { useLiveFeed } from "@/components/monitor/live-feed";
import { RtspView } from "@/components/monitor/rtsp-view";
import { Tile } from "@/components/monitor/tile";
import { WebcamView } from "@/components/monitor/webcam-view";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/components/labels";
import { useLocale, useT } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { monitor } from "@/i18n/messages/monitor";
import type { MonitorStatus } from "@/lib/contracts";
import { GRID_CLASS } from "@/lib/monitor-layout";
import { cn } from "@/lib/utils";

const REFRESH_MS = 2000;
const ALERT_CAMERAS = 5;

export function MonitorBoard({ groupId, initial, serverless, canViewImages, canManage }: {
  groupId: string; initial: MonitorStatus; serverless: boolean; canViewImages: boolean; canManage: boolean;
}) {
  const t = useT(monitor);
  const tc = useT(common);
  const locale = useLocale();
  const layout = useGridLayout();
  const [status, setStatus] = useState(initial);
  const [failed, setFailed] = useState<"" | "refreshFailed" | "sessionExpired">("");
  // Số người theo khung đang hiện trên từng ô, để ô và cột bên luôn khớp.
  const [seen, setSeen] = useState<Record<string, number | null>>({});
  const report = useCallback((id: string, count: number | null) => setSeen((s) => (s[id] === count ? s : { ...s, [id]: count })), []);

  // Số lần đã tạm dừng/chạy lại: trạng thái tải từ trước đó là cũ, bỏ qua để nút không nhảy ngược.
  const changes = useRef(0);
  const [pausing, startPausing] = useTransition();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const refresh = async () => {
      const before = changes.current;
      try {
        const response = await fetch(`/api/monitor?group=${encodeURIComponent(groupId)}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (response.status === 401) return setFailed("sessionExpired");
        if (!response.ok) throw new Error();
        const next: MonitorStatus = await response.json();
        if (before === changes.current) setStatus(next);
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

  /** Không có `cameraId` là mọi camera RTSP của nhóm. */
  const setPaused = (paused: boolean, cameraId?: string) =>
    startPausing(async () => {
      try {
        const result = await (cameraId ? setCameraPaused(cameraId, paused) : setGroupPaused(groupId, paused));
        if (!result.ok) return void toast.error(result.error);
        changes.current += 1;
        setStatus((s) => ({
          ...s,
          cameras: s.cameras.map((c) =>
            c.source === "RTSP" && (!cameraId || c.id === cameraId) && (c.state === "paused") !== paused
              ? { ...c, state: paused ? "paused" : "connecting", error: null, count: null }
              : c,
          ),
        }));
      } catch (error) {
        unstable_rethrow(error);
        toast.error(tc("networkError"));
      }
    });
  const pauseCamera = canManage ? (id: string, paused: boolean) => setPaused(paused, id) : undefined;

  const rtspCameras = status.cameras.filter((c) => c.source === "RTSP");
  const rtsp = rtspCameras.map((c) => c.id).join();
  const pauseAll = canManage && !serverless && rtspCameras.length > 0;
  const feed = useLiveFeed(groupId, rtsp, !serverless);

  const countOf = (camera: MonitorStatus["cameras"][number]) =>
    !camera.detect || (camera.source === "RTSP" && camera.state !== "running") ? null : (seen[camera.id] ?? camera.count);

  // Một camera đông thì báo lặp liên tục: chỉ giữ cảnh báo mới nhất của mỗi camera (máy chủ trả mới nhất trước).
  const alerts = status.alerts.filter((a, i) => status.alerts.findIndex((b) => b.cameraName === a.cameraName) === i).slice(0, ALERT_CAMERAS);
  const today = formatDate(new Date(), locale);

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
        {/* Đổi bố cục chỉ đổi class của lưới: thẻ không bị dựng lại nên hình không ngắt. */}
        <div className="@container space-y-3">
          {/* Chung một hàng với nút chọn bố cục để lưới không bị đẩy xuống thêm. */}
          <div className={cn("flex-wrap items-center justify-between gap-2", pauseAll ? "flex" : "hidden @md:flex")}>
            {pauseAll && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={pausing || rtspCameras.every((c) => c.state === "paused")} onClick={() => setPaused(true)}>
                  <Pause aria-hidden />{t("pauseAll")}
                </Button>
                <Button size="sm" variant="outline" disabled={pausing || rtspCameras.every((c) => c.state !== "paused")} onClick={() => setPaused(false)}>
                  <Play aria-hidden />{t("resumeAll")}
                </Button>
              </div>
            )}
            <LayoutPicker value={layout} className="ml-auto hidden flex-wrap justify-end gap-2 @md:flex" />
          </div>
          <ul className={cn("grid gap-3", GRID_CLASS[layout])}>
            {status.cameras.map((camera) => (
              <li key={camera.id} className="min-w-0">
                <Tile camera={camera} count={countOf(camera)} canViewImages={canViewImages} canSend={canManage}>
                  {(head) => camera.source === "RTSP" ? (
                    <RtspView camera={camera} head={head} feed={feed} serverless={serverless} onCount={report} onPause={pauseCamera} busy={pausing} />
                  ) : (
                    <WebcamView camera={camera} head={head} onCount={report} />
                  )}
                </Tile>
              </li>
            ))}
          </ul>
        </div>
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
                      <span className="min-w-0 [overflow-wrap:anywhere]">{camera.name}{crowded && ` · ${t("crowded")}`}{!camera.detect && ` · ${t("detectOff")}`}{camera.state === "paused" && ` · ${t("paused")}`}</span>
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
              {alerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noAlerts")}</p>
              ) : (
                <>
                  <p className="mb-3 text-xs text-muted-foreground">{t("alertsPerCamera")}</p>
                  <ul className="space-y-3">
                    {alerts.map((alert) => {
                      const time = alert.time.replace(today, t("alertsToday"));
                      return (
                        <li key={alert.id} className="flex items-start justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                          <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
                            <p className="font-medium">{alert.cameraName}</p>
                            <p>{alert.label}</p>
                            <p className="text-xs text-muted-foreground">{time}</p>
                          </div>
                          {canViewImages && alert.hasSnapshot && (
                            <a href={`/api/events/${alert.id}/snapshot`} target="_blank" rel="noreferrer" className="shrink-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={`/api/events/${alert.id}/snapshot`} alt={t("viewImage", { name: alert.cameraName, time })} loading="lazy" className="h-12 w-16 rounded border object-cover" />
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {canViewImages && (
                <Link href="/events?type=CROWD" className="mt-3 flex min-h-11 items-center text-sm text-primary hover:underline">{t("allAlerts")}</Link>
              )}
            </CardContent>
          </Card>
        </section>
      </aside>
    </div>
  );
}
