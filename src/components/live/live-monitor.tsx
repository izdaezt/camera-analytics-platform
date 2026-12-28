"use client";

import { useLocale, useT } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { monitor } from "@/i18n/messages/monitor";
import { translateError } from "@/i18n/messages/errors";
import { views } from "@/i18n/messages/views";
import { Camera, ImageUp, LoaderCircle, RefreshCw, TriangleAlert, Users, Video, VideoOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DecisionBadge } from "@/components/badges";
import { drawOverlay } from "@/components/live/overlay";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { IMAGE_TYPES, imageFileError, toJpeg, useWebcam } from "@/components/webcam";
import type { AnalyzeResult, CameraRow, Feature } from "@/lib/contracts";
import { cn } from "@/lib/utils";

type Problem = { status: number; message: string };
const newStreamId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

async function analyze(image: Blob, cameraId: string, features: Feature[], streamId: string, signal: AbortSignal, source: "LIVE" | "UPLOAD"): Promise<AnalyzeResult> {
  const form = new FormData();
  form.set("source", source);
  form.set("image", image, "frame.jpg");
  form.set("cameraId", cameraId);
  form.set("features", features.join(","));
  form.set("streamId", streamId);
  const response = await fetch("/api/analyze", { method: "POST", body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw { status: response.status, message: body?.error ?? "" } satisfies Problem;
  }
  return response.json();
}

const toProblem = (e: unknown): Problem =>
  e && typeof e === "object" && "status" in e ? (e as Problem) : { status: 0, message: "" };

export function LiveMonitor({ cameras, permitted, canModels }: { cameras: CameraRow[]; permitted: Feature[]; canModels: boolean }) {
  const t = useT(views);
  const c = useT(common);
  const m = useT(monitor);
  const locale = useLocale();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const webcam = useWebcam(video);
  const [cameraId, setCameraId] = useState(cameras[0].id);
  const [features, setFeatures] = useState<Feature[]>(permitted);
  const [mirror, setMirror] = useState(true);
  const [image, setImage] = useState<{ blob: Blob; url: string; width: number; height: number } | null>(null);
  const [videoSize, setVideoSize] = useState({ width: 16, height: 9 });
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [totals, setTotals] = useState({ in: 0, out: 0 });
  const [stage, setStage] = useState(0); // đổi kích thước thì vẽ lại

  // Vòng lặp webcam đọc giá trị mới nhất mà không khởi động lại.
  const camera = cameras.find((c) => c.id === cameraId) ?? cameras[0];
  const detect = camera.detect;
  const settings = useRef({ cameraId, features, detect });
  useEffect(() => {
    settings.current = { cameraId, features, detect };
  }, [cameraId, features, detect]);
  const imageRequest = useRef<AbortController | null>(null);

  const live = webcam.state === "on";
  const view = live ? "webcam" : image ? "image" : "none";
  const size = view === "image" && image ? image : videoSize;
  const mirrored = view === "webcam" && mirror;

  const apply = useCallback((next: AnalyzeResult) => {
    setResult(next);
    setProblem(null);
    if (next.crowd) {
      const { in: entered, out } = next.crowd;
      setTotals((t) => ({ in: t.in + entered, out: t.out + out }));
    }
  }, []);

  // Webcam: gửi khung kế tiếp chỉ khi đã có kết quả của khung trước.
  const stopWebcam = webcam.stop;
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const { signal } = controller;
    const streamId = newStreamId();
    void (async () => {
      while (!signal.aborted) {
        let delay = 200;
        const element = video.current;
        const { cameraId, features, detect } = settings.current;
        if (element?.videoWidth && features.length && detect) {
          try {
            const next = await analyze(await toJpeg(element), cameraId, features, streamId, signal, "LIVE");
            if (signal.aborted) break;
            if (settings.current.cameraId === cameraId) apply(next); // đã đổi camera thì bỏ kết quả cũ
          } catch (e) {
            if (signal.aborted) break;
            const failed = toProblem(e);
            setProblem(failed);
            setResult(null);
            if (failed.status === 401 || failed.status === 403) {
              stopWebcam();
              break;
            }
            delay = 3000;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    })();
    return () => {
      controller.abort();
      setResult(null);
    };
  }, [live, apply, stopWebcam]);

  async function sendImage(blob: Blob) {
    imageRequest.current?.abort();
    const controller = (imageRequest.current = new AbortController());
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      const next = await analyze(blob, cameraId, features, newStreamId(), controller.signal, "UPLOAD");
      if (!controller.signal.aborted) apply(next);
    } catch (e) {
      if (!controller.signal.aborted) setProblem(toProblem(e));
    } finally {
      if (imageRequest.current === controller) setBusy(false);
    }
  }

  async function pickImage(file: File) {
    const invalid = imageFileError(file, locale);
    setFileError(invalid);
    if (invalid) return;
    webcam.stop();
    try {
      const bitmap = await createImageBitmap(file);
      const blob = await toJpeg(bitmap);
      setImage({ blob, url: URL.createObjectURL(blob), width: bitmap.width, height: bitmap.height });
      bitmap.close();
      await sendImage(blob);
    } catch {
      setFileError(t("photo.unreadable"));
    }
  }

  function startWebcam() {
    imageRequest.current?.abort();
    imageRequest.current = null;
    setBusy(false);
    setImage(null);
    setResult(null);
    setProblem(null);
    setTotals({ in: 0, out: 0 });
    void webcam.start(webcam.deviceId || undefined);
  }

  useEffect(() => () => imageRequest.current?.abort(), []);
  const imageUrl = image?.url;
  useEffect(() => () => void (imageUrl && URL.revokeObjectURL(imageUrl)), [imageUrl]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setStage(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const line = features.includes("crowd") && view !== "none" ? camera.linePosition : null;
  useEffect(() => {
    if (canvas.current) drawOverlay(canvas.current, result, line, mirrored, c, t);
  }, [result, line, mirrored, stage, size.width, size.height, c, t]);

  const readSize = () => {
    const element = video.current;
    if (element?.videoWidth) setVideoSize({ width: element.videoWidth, height: element.videoHeight });
  };
  const aspect = size.width / size.height;
  const crowd = features.includes("crowd") ? result?.crowd : null;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        <Card>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="camera">{t("live.point")}</Label>
                <NativeSelect id="camera" className="w-full" value={cameraId} onChange={(e) => { setCameraId(e.target.value); setResult(null); setProblem(null); imageRequest.current?.abort(); setBusy(false); setTotals({ in: 0, out: 0 }); }}>
                  {cameras.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="device">{t("live.device")}</Label>
                <NativeSelect id="device" className="w-full" value={webcam.deviceId} onChange={(e) => webcam.select(e.target.value)}>
                  <NativeSelectOption value="">{t("live.default")}</NativeSelectOption>
                  {webcam.devices.map((d, i) => <NativeSelectOption key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</NativeSelectOption>)}
                </NativeSelect>
              </div>
            </div>
            <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <legend className="sr-only">{t("live.features")}</legend>
              {permitted.map((f) => (
                <div key={f} className="flex items-center gap-2 pointer-coarse:min-h-11">
                  <Switch id={`feature-${f}`} checked={features.includes(f)} onCheckedChange={(on) => setFeatures(on ? permitted.filter((x) => x === f || features.includes(x)) : features.filter((x) => x !== f))} />
                  <Label htmlFor={`feature-${f}`}>{t(`feature.${f}`)}</Label>
                </div>
              ))}
              <div className="flex items-center gap-2 sm:ml-auto pointer-coarse:min-h-11">
                <Switch id="mirror" checked={mirror} onCheckedChange={setMirror} />
                <Label htmlFor="mirror">{t("live.mirror")}</Label>
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              {live || webcam.state === "starting" ? (
                <Button variant="outline" onClick={webcam.stop}><VideoOff aria-hidden />{t("live.stopWebcam")}</Button>
              ) : (
                <Button onClick={startWebcam} disabled={!features.length}><Video aria-hidden />{t("live.startWebcam")}</Button>
              )}
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Label htmlFor="still"><ImageUp className="size-4" aria-hidden />{t("live.uploadStill")}</Label>
                <input
                  id="still"
                  type="file"
                  accept={IMAGE_TYPES.join(",")}
                  disabled={!features.length || !detect}
                  className="block max-w-full text-sm file:mr-3 file:h-8 file:cursor-pointer file:rounded-lg file:border file:border-input file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void pickImage(file);
                  }}
                />
              </div>
              {view === "image" && image && (
                <Button variant="outline" disabled={busy || !features.length || !detect} onClick={() => sendImage(image.blob)}><RefreshCw aria-hidden />{t("live.again")}</Button>
              )}
            </div>
            {fileError && <p role="alert" className="text-sm text-danger">{fileError}</p>}
          </CardContent>
        </Card>

        {!detect && <Alert><AlertDescription>{t("live.detectOff")}</AlertDescription></Alert>}
        {!features.length && <Alert><AlertDescription>{t("live.enableOne")}</AlertDescription></Alert>}
        {webcam.error && (
          <Alert variant="destructive"><TriangleAlert aria-hidden /><AlertTitle>{t("live.cameraUnusable")}</AlertTitle><AlertDescription>{webcam.error}</AlertDescription></Alert>
        )}
        {webcam.state === "hidden" && (
          <Alert><VideoOff aria-hidden /><AlertTitle>{t("live.hiddenTitle")}</AlertTitle><AlertDescription>{t("live.hiddenHint")}</AlertDescription></Alert>
        )}
        {problem && (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden />
            <AlertTitle>
              {problem.status === 401 ? t("live.sessionExpired") : problem.status === 403 ? t("forbidden.title") : problem.status >= 500 ? t("live.aiNotReady") : t("live.failed")}
            </AlertTitle>
            <AlertDescription>
              {problem.message || t(problem.status ? "live.badResponse" : "live.sendFailed")}
              {problem.status === 401 && <> <Link href="/login" className="underline">{t("live.signInAgain")}</Link></>}
              {live && problem.status !== 401 && problem.status !== 403 && ` ${t("live.autoRetry")}`}
            </AlertDescription>
          </Alert>
        )}
        {!!result?.unavailable.length && (
          <Alert>
            <TriangleAlert aria-hidden />
            <AlertTitle>{t("live.missingModel", { features: result.unavailable.map((f) => t(`feature.${f}`)).join(", ") })}</AlertTitle>
            <AlertDescription>
              {canModels ? <Link href="/models" className="underline">{t("live.openModels")}</Link> : t("live.askAdmin")}
            </AlertDescription>
          </Alert>
        )}

        {/* Khung đúng tỉ lệ nguồn nên video và canvas trùng khít, không có viền đen. */}
        <div
          className="relative mx-auto w-full overflow-hidden rounded-xl border bg-black"
          style={{ aspectRatio: `${size.width} / ${size.height}`, maxWidth: `calc(70dvh * ${aspect})` }}
        >
          <video
            ref={video}
            muted
            playsInline
            onLoadedMetadata={readSize}
            onResize={readSize}
            aria-label={t("live.videoLabel")}
            className={cn("absolute inset-0 size-full object-contain", view !== "webcam" && "invisible", mirrored && "-scale-x-100")}
          />
          {view === "image" && image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.url} alt={t("live.stillAlt")} className="absolute inset-0 size-full object-contain" />
          )}
          <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
          {view === "none" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-neutral-300">
              {webcam.state === "starting" ? <LoaderCircle className="size-8 animate-spin" aria-hidden /> : <Camera className="size-8" aria-hidden />}
              <p>{t(webcam.state === "starting" ? "live.opening" : "live.startHint")}</p>
            </div>
          )}
          {busy && (
            <p role="status" className="absolute top-2 left-2 flex items-center gap-2 rounded-md bg-black/70 px-2 py-1 text-xs text-white">
              <LoaderCircle className="size-3 animate-spin" aria-hidden />{t("live.analyzing")}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {features.includes("crowd") && (
          <section aria-label={t("live.people")}>
            <Card className={cn(crowd?.alert && "ring-2 ring-danger")}>
              <CardHeader><CardTitle className="flex items-center gap-2"><Users className="size-4" aria-hidden />{t("live.peopleNow")}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className={crowd ? "text-6xl font-semibold" : "sr-only"} data-testid="people-count">{crowd ? crowd.count : "-"}</p>
                {!crowd && <p className="text-sm text-muted-foreground">{m("demoNoCount")}</p>}
                {crowd && <p className="text-sm text-muted-foreground">{t("live.threshold", { n: crowd.threshold })}</p>}
                {crowd?.alert && (
                  <p role="alert" className="flex items-center gap-2 font-medium text-danger">
                    <TriangleAlert className="size-4" aria-hidden />{t("live.crowdAlert")}
                  </p>
                )}
                {camera.linePosition !== null && (
                  <p className="text-sm">{t("live.entries")} <strong>{totals.in}</strong> · {t("live.exits")} <strong>{totals.out}</strong></p>
                )}
              </CardContent>
            </Card>
          </section>
        )}
        <section aria-label={t("live.results")} aria-busy={busy}>
          <Card>
            <CardHeader><CardTitle>{t("live.results")}</CardTitle></CardHeader>
            <CardContent>
              {!result || result.faces.length + result.plates.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t(result ? "live.nothing" : "live.noResult")}
                </p>
              ) : (
                <ul className="space-y-3">
                  {(features.includes("face") ? result.faces : []).map((f, i) => (
                    <li key={`f${i}`} className="space-y-1 border-b pb-3 last:border-0">
                      <p className="text-xs text-muted-foreground">{t("live.face")}{f.similarity !== null && ` · ${t("live.similarity", { n: Math.round(f.similarity * 100) })}`}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{f.name ?? t("live.unknown")}{f.code && <span className="ml-1 text-muted-foreground">({f.code})</span>}</span>
                        <DecisionBadge decision={f.decision} />
                      </div>
                      {f.reason && <p className="text-xs text-muted-foreground">{translateError(f.reason, locale)}</p>}
                    </li>
                  ))}
                  {(features.includes("plate") ? result.plates : []).map((p, i) => (
                    <li key={`p${i}`} className="space-y-1 border-b pb-3 last:border-0">
                      <p className="text-xs text-muted-foreground">{t("live.plate")}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-lg font-semibold">{p.text || t("live.unread")}</span>
                        <DecisionBadge decision={p.decision} />
                      </div>
                      {(p.ownerName || p.reason) && <p className="text-sm text-muted-foreground">{[p.ownerName && t("live.owner", { name: p.ownerName }), p.reason && translateError(p.reason, locale)].filter(Boolean).join(" · ")}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {result && <p className="mt-3 text-xs text-muted-foreground">{t("live.took", { ms: result.tookMs })}</p>}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
