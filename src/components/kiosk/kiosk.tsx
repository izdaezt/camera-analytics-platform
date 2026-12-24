"use client";

import { ArrowLeft, ArrowRight, CircleCheck, CircleX, Lock, TriangleAlert, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { KioskShell } from "./shell";
import { toJpeg, useWebcam } from "@/components/webcam";
import { useT } from "@/i18n/client";
import { doorsMessages } from "@/i18n/messages/doors";
import type { KioskReply } from "@/lib/kiosk-types";
import type { Action } from "@/lib/liveness";

type View =
  | { kind: "idle" | "look" | "closer" | "multiple" | "suspended" }
  | { kind: "challenge"; action: Action }
  | { kind: "granted"; name: string | null; unlock: string }
  | { kind: "denied" }
  | { kind: "locked"; seconds: number };

const DENIED_SECONDS = 4;
const REGATE_MS = 10_000; // người vẫn đứng đó thì sau chừng này mới xét lại
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function Kiosk({ doorName }: { doorName: string }) {
  const t = useT(doorsMessages);
  const video = useRef<HTMLVideoElement>(null);
  const { state: camera, error, start } = useWebcam(video);
  const [view, setView] = useState<View>({ kind: "idle" });

  // Tự mở camera, và tự mở lại sau lỗi hoặc khi tab hiện lại.
  useEffect(() => {
    if (camera === "on" || camera === "starting") return;
    const retry = () => {
      if (!document.hidden) void start();
    };
    const timer = setTimeout(retry, error ? 5000 : 0);
    document.addEventListener("visibilitychange", retry);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [camera, error, start]);

  useEffect(() => {
    if (camera !== "on") return;
    let stopped = false;
    let challengeId = "";
    let gateUntil = 0; // sau một kết quả: chờ người đi khỏi rồi mới bắt đầu lượt mới

    async function send(): Promise<KioskReply | "revoked" | null> {
      if (!video.current?.videoWidth) return null;
      const form = new FormData();
      form.set("image", await toJpeg(video.current), "frame.jpg");
      if (challengeId) form.set("challengeId", challengeId);
      else if (Date.now() < gateUntil) form.set("probe", "1");
      const response = await fetch("/api/kiosk/frame", { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
      if (response.status === 401) return "revoked";
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    }

    // Giữ kết quả trên màn hình rồi về trạng thái chờ.
    async function hold(next: View, seconds: number) {
      challengeId = "";
      setView(next);
      await sleep(seconds * 1000);
      gateUntil = Date.now() + REGATE_MS;
      if (!stopped) setView({ kind: "idle" });
    }

    async function loop() {
      while (!stopped) {
        let pause = 250;
        try {
          const reply = await send();
          if (stopped) return;
          if (reply === "revoked") return window.location.reload();
          switch (reply?.state) {
            case "idle":
              challengeId = "";
              gateUntil = 0;
              setView({ kind: "idle" });
              break;
            case "face":
              setView((v) => (v.kind === "suspended" || v.kind === "locked" ? { kind: "idle" } : v));
              break;
            case "look":
            case "closer":
            case "multiple":
              setView({ kind: reply.state });
              break;
            case "challenge":
              challengeId = reply.challengeId;
              setView({ kind: "challenge", action: reply.action });
              pause = 0;
              break;
            case "continue":
              pause = 60;
              break;
            case "granted":
              await hold({ kind: "granted", name: reply.name, unlock: reply.unlock }, reply.seconds);
              break;
            case "denied":
              await hold({ kind: "denied" }, DENIED_SECONDS);
              break;
            case "locked":
              challengeId = "";
              setView({ kind: "locked", seconds: reply.retryAfter });
              pause = 1000;
              break;
            case "suspended":
              challengeId = "";
              setView({ kind: "suspended" });
              pause = 3000;
              break;
          }
        } catch {
          // Mất mạng, AI tắt, lỗi server: đóng cửa, báo Tạm ngưng rồi tự thử lại.
          challengeId = "";
          if (!stopped) setView({ kind: "suspended" });
          pause = 3000;
        }
        await sleep(pause);
      }
    }
    void loop();
    return () => {
      stopped = true;
    };
  }, [camera]);

  const cameraDown = camera !== "on" && Boolean(error);
  const result = !cameraDown && ["granted", "denied", "locked", "suspended"].includes(view.kind);

  let prompt = t("starting");
  if (camera === "on") {
    if (view.kind === "challenge") prompt = t(`turn${view.action}`);
    else if (view.kind === "look" || view.kind === "closer" || view.kind === "multiple" || view.kind === "idle") prompt = t(view.kind);
  }

  return (
    <KioskShell>
      <h1 className="absolute top-3 left-4 z-10 max-w-[60%] truncate rounded-lg bg-black/60 px-3 py-1 text-lg font-semibold">{doorName}</h1>
      {/* Soi gương để "trái" trên màn hình cũng là bên trái của người đứng trước. Khung gửi đi không lật. */}
      <video ref={video} muted playsInline aria-label={t("cameraLabel")} className="min-h-0 w-full flex-1 -scale-x-100 object-contain" />
      {!result && !cameraDown && (
        <div role="status" className="flex min-h-40 items-center justify-center gap-6 bg-neutral-900 px-4 py-6 text-center">
          {view.kind === "challenge" && view.action === "LEFT" && <ArrowLeft className="size-16 shrink-0 animate-pulse text-sky-400 sm:size-24" aria-hidden />}
          <div>
            <p className="text-3xl font-bold text-balance sm:text-5xl">{prompt}</p>
            {view.kind === "challenge" && <p className="mt-2 text-xl text-neutral-300">{t("turnHint")}</p>}
          </div>
          {view.kind === "challenge" && view.action === "RIGHT" && <ArrowRight className="size-16 shrink-0 animate-pulse text-sky-400 sm:size-24" aria-hidden />}
        </div>
      )}
      {cameraDown && (
        <Banner tone="bg-neutral-900" icon={<VideoOff />} title={t("cameraError")} text={t("cameraHint")} />
      )}
      {result && view.kind === "granted" && (
        <Banner
          tone="bg-green-700"
          icon={<CircleCheck />}
          title={t("granted")}
          text={view.name ? t("grantedName", { name: view.name }) : ""}
          note={view.unlock === "failed" ? t("doorFailed") : ""}
        />
      )}
      {result && view.kind === "denied" && <Banner tone="bg-red-700" icon={<CircleX />} title={t("denied")} text={t("deniedHint")} />}
      {result && view.kind === "locked" && <Banner tone="bg-red-900" icon={<Lock />} title={t("locked")} text={t("lockedHint", { n: view.seconds })} />}
      {result && view.kind === "suspended" && <Banner tone="bg-amber-700" icon={<TriangleAlert />} title={t("suspended")} text={t("suspendedHint")} />}
    </KioskShell>
  );
}

function Banner({ tone, icon, title, text, note }: { tone: string; icon: React.ReactNode; title: string; text: string; note?: string }) {
  return (
    <div role="alert" className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 p-6 text-center ${tone}`}>
      <span className="[&>svg]:size-28 sm:[&>svg]:size-44" aria-hidden>{icon}</span>
      <p className="text-5xl font-black text-balance sm:text-8xl">{title}</p>
      {text && <p className="text-2xl sm:text-4xl">{text}</p>}
      {note && <p className="rounded-lg bg-black/30 px-4 py-2 text-xl">{note}</p>}
    </div>
  );
}
