"use client";

import { Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Boxes, ONLINE, type TileHead } from "@/components/monitor/tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toJpeg, useWebcam } from "@/components/webcam";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { AnalyzeResult, MonitorStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function WebcamView({ camera, head, onCount }: { camera: MonitorStatus["cameras"][number]; head: TileHead; onCount: (id: string, count: number | null) => void }) {
  const t = useT(monitor);
  const video = useRef<HTMLVideoElement>(null);
  const webcam = useWebcam(video);
  const [crowd, setCrowd] = useState<AnalyzeResult["crowd"]>(null);
  const [problem, setProblem] = useState("");
  const { id, detect } = camera;
  const live = webcam.state === "on";
  const stop = webcam.stop;

  // Cùng cách gửi khung như màn demo: chờ kết quả rồi mới gửi khung kế.
  useEffect(() => {
    if (!live || !detect) return; // tắt nhận diện: chỉ xem hình, không gửi khung đi
    const controller = new AbortController();
    const { signal } = controller;
    const streamId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    void (async () => {
      while (!signal.aborted) {
        let delay = 200;
        const element = video.current;
        if (element?.videoWidth) {
          try {
            const form = new FormData();
            form.set("image", await toJpeg(element), "frame.jpg");
            form.set("cameraId", id);
            form.set("features", "crowd");
            form.set("streamId", streamId);
            form.set("source", "LIVE");
            const response = await fetch("/api/analyze", { method: "POST", body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) });
            const body = (await response.json().catch(() => null)) as (AnalyzeResult & { error?: string }) | null;
            if (signal.aborted) break;
            if (!response.ok || !body) {
              setProblem(body?.error ?? t("sendFailed"));
              setCrowd(null);
              onCount(id, null);
              if (response.status === 401 || response.status === 403) {
                stop();
                break;
              }
              delay = 3000;
            } else {
              setProblem(body.unavailable.includes("crowd") ? t("noModel") : "");
              setCrowd(body.crowd);
              onCount(id, body.crowd?.count ?? null);
            }
          } catch {
            if (signal.aborted) break;
            setProblem(t("sendFailed"));
            delay = 3000;
          }
        }
        await sleep(delay);
      }
    })();
    return () => {
      controller.abort();
      setCrowd(null);
      onCount(id, null);
    };
  }, [live, detect, id, onCount, stop, t]);

  const active = live || webcam.state === "starting";
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        {head(<Badge variant={live ? "outline" : "secondary"} className={cn(live && ONLINE)}>{t(live ? "webcamOn" : "webcamOff")}</Badge>)}
        {(webcam.error || (detect && problem)) && <p role="alert" className="text-xs text-danger">{webcam.error || problem}</p>}
      </div>
      <div className="relative overflow-hidden rounded-lg bg-black">
        {/* Video cao theo đúng tỉ lệ nguồn nên khung người khớp. */}
        <video ref={video} muted playsInline aria-label={t("frameAlt", { name: camera.name })} className={cn("block h-auto w-full", !live && "invisible absolute")} />
        {!live && (
          <div className="flex aspect-video items-center justify-center p-4 text-center text-sm text-neutral-300">
            {t(webcam.state === "hidden" ? "hidden" : detect ? "webcamHint" : "webcamHintOff")}
          </div>
        )}
        {live && detect && <Boxes boxes={crowd?.boxes ?? []} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label={`${t("device")}: ${camera.name}`} size="sm" className="max-w-full min-w-24 flex-1" value={webcam.deviceId} onChange={(e) => webcam.select(e.target.value)}>
          <NativeSelectOption value="">{t("deviceDefault")}</NativeSelectOption>
          {webcam.devices.map((d, i) => <NativeSelectOption key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</NativeSelectOption>)}
        </NativeSelect>
        {active ? (
          <Button size="sm" variant="outline" onClick={stop}><VideoOff aria-hidden />{t("stopWebcam")}</Button>
        ) : (
          <Button size="sm" onClick={() => { setProblem(""); void webcam.start(webcam.deviceId || undefined); }}><Video aria-hidden />{t("startWebcam")}</Button>
        )}
      </div>
    </div>
  );
}
