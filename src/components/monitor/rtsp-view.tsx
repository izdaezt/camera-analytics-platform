"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LiveFeed, LiveFrame } from "@/components/monitor/live-feed";
import { Boxes, ONLINE, type TileHead } from "@/components/monitor/tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";
import type { MonitorStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

export function RtspView({ camera, head, feed, serverless, onCount, onPause, busy }: {
  camera: MonitorStatus["cameras"][number]; head: TileHead; feed: LiveFeed; serverless: boolean; onCount: (id: string, count: number | null) => void;
  onPause?: (id: string, paused: boolean) => void; // không có = người xem không được tạm dừng
  busy: boolean;
}) {
  const t = useT(monitor);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [boxes, setBoxes] = useState<LiveFrame["boxes"]>([]);
  const [rate, setRate] = useState<{ video: number; analyzed: number } | null>(null);
  const id = camera.id;
  const state = camera.state ?? "connecting";
  const paused = state === "paused";

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    let busy = false;
    let waiting: LiveFrame | null = null;
    let shown = 0;
    let last = "";
    // Đếm theo số lượt của máy chủ: hình có thể chậm hơn nhận diện nên không đếm theo gói nhận được.
    let runs: number | null = null;
    let counted: number | null = null;
    let started = performance.now();
    const draw = async (frame: LiveFrame) => {
      busy = true;
      try {
        const bitmap = await createImageBitmap(frame.image);
        if (stopped) return bitmap.close();
        const view = canvas.current;
        if (view) {
          if (view.width !== bitmap.width || view.height !== bitmap.height) {
            view.width = bitmap.width;
            view.height = bitmap.height;
          }
          view.getContext("2d")?.drawImage(bitmap, 0, 0);
          shown += 1;
        }
        bitmap.close();
        const key = JSON.stringify(frame.boxes);
        if (key !== last) {
          last = key;
          setBoxes(frame.boxes);
        }
        onCount(id, frame.analyzed ? frame.boxes.length : null);
      } catch {
        // khung hỏng: chờ khung sau
      } finally {
        busy = false;
        const next = waiting;
        waiting = null;
        if (next) void draw(next);
      }
    };
    const unsubscribe = feed.subscribe(id, (frame) => {
      runs = frame.runs;
      counted ??= runs;
      // Đang vẽ thì chỉ giữ khung mới nhất chờ: không dồn hàng, cũng không để hình cũ đứng lại.
      if (busy) waiting = frame;
      else void draw(frame);
    });
    // Số đo thật trên trình duyệt, tính mỗi 2 giây.
    const timer = setInterval(() => {
      const seconds = (performance.now() - started) / 1000;
      const done = Math.max(0, (runs ?? 0) - (counted ?? 0)); // nguồn mở lại thì số lượt về 0
      setRate(shown ? { video: Math.round(shown / seconds), analyzed: Math.round(done / seconds) } : null);
      shown = 0;
      counted = runs;
      started = performance.now();
    }, 2000);
    return () => {
      stopped = true;
      waiting = null;
      unsubscribe();
      clearInterval(timer);
      // Tạm dừng: không giữ số, khung bao của lúc trước cho lần chạy lại.
      setRate(null);
      setBoxes([]);
      onCount(id, null);
    };
  }, [id, feed, onCount, paused]);

  const status = (
    <Badge variant={state === "error" ? "destructive" : state === "running" ? "outline" : "secondary"} className={cn(state === "running" && ONLINE)} data-testid="source-state">{t(state)}</Badge>
  );
  if (serverless) {
    return (
      <div className="space-y-2">
        {head(status)}
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("serverless")}</p>
      </div>
    );
  }
  const live = state === "running" && rate !== null;
  // Dòng tốc độ viết tắt; câu đầy đủ nằm ở title/aria-label.
  const full = rate && t(camera.detect ? "rate" : "rateVideo", rate);
  const action = t(paused ? "resume" : "pause");
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        {head(status)}
        <div className="min-h-4 text-xs [overflow-wrap:anywhere]">
          {live && full && (
            <span role="note" title={full} aria-label={full} className="text-muted-foreground tabular-nums" data-testid="rate">{t(camera.detect ? "rateShort" : "rateVideoShort", rate)}</span>
          )}
          {camera.error && <span className="text-danger">{camera.error}</span>}
        </div>
      </div>
      <div className="relative">
        <div className={cn("relative overflow-hidden rounded-lg bg-black", !live && "hidden")}>
          <canvas ref={canvas} role="img" aria-label={t("frameAlt", { name: camera.name })} className="block h-auto w-full" />
          {camera.detect && <Boxes boxes={boxes} />}
        </div>
        {!live && (
          <div className={cn("flex aspect-video items-center justify-center rounded-lg bg-black p-4 text-center text-sm text-neutral-300", paused && onPause && "pb-12")} data-testid={paused ? "paused" : undefined}>
            {t(paused ? "pausedNote" : "waiting")}
          </div>
        )}
        {/* Nằm đè lên khung hình nên thẻ không cao thêm; cùng một nút ở cả hai trạng thái để không mất focus. */}
        {onPause && (
          <Button
            size="sm"
            variant="secondary"
            className={cn("absolute", paused ? "bottom-1 left-1/2 -translate-x-1/2" : "top-1 right-1 w-7 bg-black/60 px-0 text-white hover:bg-black/80 pointer-coarse:w-11")}
            title={action}
            aria-label={`${action}: ${camera.name}`}
            aria-disabled={busy}
            onClick={() => { if (!busy) onPause(id, !paused); }}
          >
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            {paused && action}
          </Button>
        )}
      </div>
    </div>
  );
}
