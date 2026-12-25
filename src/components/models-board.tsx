"use client";

import { useLocale, useT } from "@/i18n/client";
import { intlLocale } from "@/i18n/core";
import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { Check, Download, LoaderCircle, Power, ServerOff, Upload } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { activateModel, deleteModel, downloadModel } from "@/app/actions/models";
import { ConfirmButton, Field } from "@/components/forms";
import { EmptyState } from "@/components/page";
import { ReembedPanel } from "@/components/reembed-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import type { ActionResult, ModelInfo, ModelTask } from "@/lib/contracts";

const TASKS: ModelTask[] = ["face_detect", "face_embed", "person_detect", "plate_detect", "plate_ocr", "face_liveness"];
// Chống giả mạo chỉ dùng model có sẵn (xem BUILTIN_ONLY ở ai/app/catalog.py).
const UPLOAD_TASKS = TASKS.filter((task) => task !== "face_liveness");
const MB = 1024 * 1024;

function ModelItem({ model, refresh }: { model: ModelInfo; refresh: () => Promise<void> }) {
  const t = useT(views);
  const c = useT(common);
  const locale = useLocale();
  const size = `${(model.sizeBytes / MB).toLocaleString(intlLocale(locale), { maximumFractionDigits: 1 })} MB`;
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>, success?: string) =>
    start(async () => {
      try {
        const result = await action();
        if (!result.ok) toast.error(result.error);
        else if (success) toast.success(success);
      } catch (e) {
        unstable_rethrow(e);
        toast.error(t("models.sendFailed"));
      }
      await refresh();
    });

  const activate = () => run(() => activateModel(model.id), t("models.selected"));

  return (
    <li aria-label={model.name} className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{model.name}</h3>
        {model.active && <Badge><Check aria-hidden />{t("models.inUse")}</Badge>}
        {model.installed ? (
          <Badge variant="outline" className="border-success/40 text-success">{t("models.installed")}</Badge>
        ) : (
          <Badge variant="outline" className="text-muted-foreground">{t(model.downloading ? "models.downloading" : "models.notInstalled")}</Badge>
        )}
        {!model.builtin && <Badge variant="secondary">{t("models.uploaded")}</Badge>}
      </div>
      {model.description && <p className="text-sm text-muted-foreground">{model.description}</p>}
      <p className="text-xs text-muted-foreground">{t("models.license", { license: model.license || t("models.unknownLicense"), size })}</p>
      {model.threshold != null && <p className="text-xs text-muted-foreground">{t("models.threshold", { value: model.threshold.toFixed(2) })}</p>}
      {model.downloading && (
        <div className="flex items-center gap-2">
          <Progress value={model.progress * 100} aria-label={t("models.progress", { name: model.name })} />
          <span className="text-xs tabular-nums">{Math.round(model.progress * 100)}%</span>
        </div>
      )}
      {model.error && <p role="alert" className="text-sm text-danger">{model.error}</p>}
      <div className="flex flex-wrap gap-2">
        {!model.installed && !model.locked && (
          <Button size="sm" disabled={pending || model.downloading} onClick={() => run(() => downloadModel(model.id))}>
            {model.downloading || pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            {t(model.downloading ? "models.downloadingDots" : "models.download")}
          </Button>
        )}
        {model.installed && !model.active && !model.locked &&
          (model.task === "face_embed" ? (
            <ConfirmingActivate run={() => activateModel(model.id)} name={model.name} refresh={refresh} />
          ) : (
            <Button size="sm" variant="outline" disabled={pending} onClick={activate}><Power aria-hidden />{t("models.use")}</Button>
          ))}
        {!model.active && !model.locked && (model.installed || !model.builtin) && (
          <ConfirmButton
            run={() => deleteModel(model.id)}
            label={c("delete")}
            title={t("models.deleteTitle", { name: model.name })}
            description={t(model.builtin ? "models.deleteBuiltin" : "models.deleteCustom")}
            onDone={refresh}
          />
        )}
      </div>
    </li>
  );
}

function ConfirmingActivate({ run, name, refresh }: { run: () => Promise<ActionResult>; name: string; refresh: () => Promise<void> }) {
  const t = useT(views);
  return (
    <ConfirmButton
      run={run}
      label={t("models.use")}
      confirmLabel={t("models.switch")}
      success={t("models.selected")}
      icon={<Power aria-hidden />}
      title={t("models.switchTitle", { name })}
      description={t("models.embedWarning")}
      onDone={refresh}
    />
  );
}

function UploadForm({ refresh, maxBytes }: { refresh: () => Promise<void>; maxBytes: number }) {
  const t = useT(views);
  const hosted = maxBytes < 500 * MB;
  const mb = Math.floor(maxBytes / MB);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="grid gap-4 sm:grid-cols-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const file = new FormData(form).get("file");
        setError("");
        // Nền tảng chặn thân request lớn: báo trước thay vì để trả về lỗi 413.
        if (hosted && file instanceof File && file.size > maxBytes) return setError(t("models.tooLargeHosted", { mb }));
        setPending(true);
        try {
          const response = await fetch("/api/models/upload", { method: "POST", body: new FormData(form) });
          const result = (await response.json()) as { ok?: boolean; error?: string };
          if (!response.ok || !result.ok) setError(result.error ?? t("models.uploadFailed"));
          else {
            form.reset();
            toast.success(t("models.uploadedToast"));
            await refresh();
          }
        } catch {
          setError(t("models.sendFailed"));
        }
        setPending(false);
      }}
    >
      <Field id="model-file" name="file" type="file" accept=".onnx" required label={t("models.file")} hint={hosted ? t("models.maxSizeHosted", { mb }) : t("models.maxSize")} />
      <div className="space-y-2">
        <Label htmlFor="model-task">{t("models.task")}</Label>
        <NativeSelect id="model-task" name="task" className="w-full">
          {UPLOAD_TASKS.map((task) => <NativeSelectOption key={task} value={task}>{t(`task.${task}`)}</NativeSelectOption>)}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">{t("models.embedFormat")}</p>
      </div>
      <Field id="model-name" name="name" required maxLength={80} label={t("models.name")} />
      {error && <Alert variant="destructive" className="sm:col-span-3"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
          {t(pending ? "models.uploading" : "models.uploadSubmit")}
        </Button>
      </div>
    </form>
  );
}

export function ModelsBoard({ initial, maxUploadBytes }: { initial: ModelInfo[] | null; maxUploadBytes: number }) {
  const t = useT(views);
  const [models, setModels] = useState(initial);
  const [source, setSource] = useState(initial);
  if (initial !== source) {
    setSource(initial);
    setModels(initial);
  }

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/models", { cache: "no-store" });
      if (response.status === 401) return window.location.assign("/login");
      setModels(response.ok ? await response.json() : null);
    } catch {
      setModels(null);
    }
  }, []);

  // Poll khi đang tải (hoặc khi AI chưa trả lời), lượt sau chỉ hẹn sau khi lượt trước xong.
  const wait = models === null ? 5000 : models.some((m) => m.downloading) ? 1000 : 0;
  useEffect(() => {
    if (!wait) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, wait);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [wait, refresh]);

  if (models === null)
    return (
      <EmptyState icon={ServerOff} title={t("models.aiDown")} description={t("models.aiDownHint")}>
        <Button variant="outline" onClick={refresh}>{t("models.retryNow")}</Button>
      </EmptyState>
    );

  const locked = models.some((m) => m.locked);
  return (
    <>
      {locked && (
        <Alert>
          <AlertTitle>{t("models.readonlyTitle")}</AlertTitle>
          <AlertDescription>{t("models.readonlyHint")}</AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {TASKS.map((task) => {
          const items = models.filter((m) => m.task === task);
          return (
            <Card key={task}>
              <CardHeader><CardTitle>{t(`task.${task}`)}</CardTitle></CardHeader>
              <CardContent>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("models.none")}</p>
                ) : (
                  <ul className="space-y-3">{items.map((m) => <ModelItem key={m.id} model={m} refresh={refresh} />)}</ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <ReembedPanel modelId={models.find((m) => m.task === "face_embed" && m.active)?.id ?? null} />
      {!locked && (
        <Card>
          <CardHeader><CardTitle>{t("models.uploadTitle")}</CardTitle></CardHeader>
          <CardContent><UploadForm refresh={refresh} maxBytes={maxUploadBytes} /></CardContent>
        </Card>
      )}
    </>
  );
}
