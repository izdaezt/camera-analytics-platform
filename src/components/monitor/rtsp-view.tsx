"use client";

import { useEffect, useState } from "react";
import { Boxes } from "@/components/monitor/tile";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { Box, MonitorStatus } from "@/lib/contracts";

type Frame = { url: string; boxes: { box: Box; trackId: number }[] };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function RtspView({ camera, serverless, onCount }: {
  camera: MonitorStatus["cameras"][number]; serverless: boolean; onCount: (id: string, count: number | null) => void;
}) {
  const t = useT(monitor);
  const [frame, setFrame] = useState<Frame | null>(null);
  const id = camera.id;

  // Lấy khung kế tiếp khi khung trước đã về.
  useEffect(() => {
    if (serverless) return;
    const controller = new AbortController();
    let url = "";
    void (async () => {
      while (!controller.signal.aborted) {
        let delay = 2000;
        if (!document.hidden) {
          try {
            const response = await fetch(`/api/cameras/${encodeURIComponent(id)}/frame`, {
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
            });
            if (response.status === 401 || response.status === 403) break;
            if (!response.ok) throw new Error();
            const boxes = JSON.parse(response.headers.get("x-boxes") || "[]") as Frame["boxes"];
            const count = Number(response.headers.get("x-count"));
            const blob = await response.blob();
            if (controller.signal.aborted) break;
            if (url) URL.revokeObjectURL(url);
            url = URL.createObjectURL(blob);
            setFrame({ url, boxes });
            onCount(id, Number.isFinite(count) ? count : null);
            delay = 500;
          } catch {
            if (controller.signal.aborted) break;
            setFrame(null);
            onCount(id, null);
          }
        }
        await sleep(delay);
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, serverless, onCount]);

  if (serverless) return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("serverless")}</p>;
  const state = camera.state ?? "connecting";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={state === "error" ? "destructive" : state === "running" ? "default" : "secondary"} data-testid="source-state">{t(state)}</Badge>
        <span className="text-xs text-muted-foreground">RTSP</span>
        {camera.error && <span className="min-w-0 text-xs text-danger [overflow-wrap:anywhere]">{camera.error}</span>}
      </div>
      {frame ? (
        <div className="relative overflow-hidden rounded-lg bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={frame.url} alt={t("frameAlt", { name: camera.name })} className="block h-auto w-full" />
          <Boxes boxes={frame.boxes} />
        </div>
      ) : (
        <div className="flex aspect-video items-center justify-center rounded-lg bg-black p-4 text-center text-sm text-neutral-300">{t("waiting")}</div>
      )}
    </div>
  );
}
