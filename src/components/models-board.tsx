"use client";

import { Check, Download, LoaderCircle, Power, ServerOff, Upload } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { activateModel, deleteModel, downloadModel } from "@/app/actions/models";
import { ConfirmButton, Field } from "@/components/forms";
import { EmptyState } from "@/components/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import type { ActionResult, ModelInfo, ModelTask } from "@/lib/contracts";

const TASKS: Record<ModelTask, string> = {
  face_detect: "Phát hiện khuôn mặt",
  face_embed: "Nhúng khuôn mặt (nhận ra ai)",
  person_detect: "Phát hiện người",
  plate_detect: "Phát hiện biển số",
  plate_ocr: "Đọc ký tự biển số",
};

const size = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
const EMBED_WARNING = "Mẫu khuôn mặt đã đăng ký bằng model cũ sẽ không còn khớp. Cần đăng ký lại ảnh.";

function ModelItem({ model, refresh }: { model: ModelInfo; refresh: () => Promise<void> }) {
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>, success?: string) =>
    start(async () => {
      try {
        const result = await action();
        if (!result.ok) toast.error(result.error);
        else if (success) toast.success(success);
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Không gửi được tới máy chủ.");
      }
      await refresh();
    });

  const activate = () => run(() => activateModel(model.id), "Đã chọn model");

  return (
    <li aria-label={model.name} className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{model.name}</h3>
        {model.active && <Badge><Check aria-hidden />Đang dùng</Badge>}
        {model.installed ? (
          <Badge variant="outline" className="border-success/40 text-success">Đã cài</Badge>
        ) : (
          <Badge variant="outline" className="text-muted-foreground">{model.downloading ? "Đang tải" : "Chưa cài"}</Badge>
        )}
        {!model.builtin && <Badge variant="secondary">Tải lên</Badge>}
      </div>
      {model.description && <p className="text-sm text-muted-foreground">{model.description}</p>}
      <p className="text-xs text-muted-foreground">Giấy phép: {model.license || "Không rõ"} · Dung lượng: {size(model.sizeBytes)}</p>
      {model.downloading && (
        <div className="flex items-center gap-2">
          <Progress value={model.progress * 100} aria-label={`Tiến trình tải ${model.name}`} />
          <span className="text-xs tabular-nums">{Math.round(model.progress * 100)}%</span>
        </div>
      )}
      {model.error && <p role="alert" className="text-sm text-danger">{model.error}</p>}
      <div className="flex flex-wrap gap-2">
        {!model.installed && (
          <Button size="sm" disabled={pending || model.downloading} onClick={() => run(() => downloadModel(model.id))}>
            {model.downloading || pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            {model.downloading ? "Đang tải..." : "Tải về"}
          </Button>
        )}
        {model.installed && !model.active &&
          (model.task === "face_embed" ? (
            <ConfirmingActivate run={() => activateModel(model.id)} name={model.name} refresh={refresh} />
          ) : (
            <Button size="sm" variant="outline" disabled={pending} onClick={activate}><Power aria-hidden />Dùng model này</Button>
          ))}
        {!model.active && (model.installed || !model.builtin) && (
          <ConfirmButton
            run={() => deleteModel(model.id)}
            label="Xoá"
            title={`Xoá model ${model.name}?`}
            description={model.builtin ? "File model bị xoá, có thể tải lại sau." : "Model tải lên bị xoá hẳn."}
            onDone={refresh}
          />
        )}
      </div>
    </li>
  );
}

function ConfirmingActivate({ run, name, refresh }: { run: () => Promise<ActionResult>; name: string; refresh: () => Promise<void> }) {
  return (
    <ConfirmButton
      run={run}
      label="Dùng model này"
      confirmLabel="Đổi model"
      success="Đã chọn model"
      icon={<Power aria-hidden />}
      title={`Đổi sang ${name}?`}
      description={EMBED_WARNING}
      onDone={refresh}
    />
  );
}

function UploadForm({ refresh }: { refresh: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="grid gap-4 sm:grid-cols-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setError("");
        try {
          const response = await fetch("/api/models/upload", { method: "POST", body: new FormData(form) });
          const result = (await response.json()) as { ok?: boolean; error?: string };
          if (!response.ok || !result.ok) setError(result.error ?? "Không tải lên được.");
          else {
            form.reset();
            toast.success("Đã tải model lên");
            await refresh();
          }
        } catch {
          setError("Không gửi được tới máy chủ.");
        }
        setPending(false);
      }}
    >
      <Field id="model-file" name="file" type="file" accept=".onnx" required label="File ONNX" hint="Tối đa 500 MB" />
      <div className="space-y-2">
        <Label htmlFor="model-task">Tác vụ</Label>
        <NativeSelect id="model-task" name="task" className="w-full">
          {Object.entries(TASKS).map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <Field id="model-name" name="name" required maxLength={80} label="Tên model" />
      {error && <Alert variant="destructive" className="sm:col-span-3"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
          {pending ? "Đang tải lên..." : "Tải lên"}
        </Button>
      </div>
    </form>
  );
}

export function ModelsBoard({ initial }: { initial: ModelInfo[] | null }) {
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
      <EmptyState icon={ServerOff} title="Dịch vụ AI chưa sẵn sàng" description="Đang tự thử lại mỗi 5 giây.">
        <Button variant="outline" onClick={refresh}>Thử lại ngay</Button>
      </EmptyState>
    );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {(Object.keys(TASKS) as ModelTask[]).map((task) => {
          const items = models.filter((m) => m.task === task);
          return (
            <Card key={task}>
              <CardHeader><CardTitle>{TASKS[task]}</CardTitle></CardHeader>
              <CardContent>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Chưa có model cho tác vụ này.</p>
                ) : (
                  <ul className="space-y-3">{items.map((m) => <ModelItem key={m.id} model={m} refresh={refresh} />)}</ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader><CardTitle>Tải lên model của bạn</CardTitle></CardHeader>
        <CardContent><UploadForm refresh={refresh} /></CardContent>
      </Card>
    </>
  );
}
