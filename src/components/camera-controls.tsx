"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { deleteCamera, saveCamera } from "@/app/actions/cameras";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cameraMessages } from "@/i18n/messages/cameras";
import type { CameraSetupRow } from "@/lib/queries";
import { splitRtspUrl } from "@/lib/rtsp-url";

export function CameraDialog({ camera, serverless }: { camera?: CameraSetupRow; serverless: boolean }) {
  const t = useT(views);
  return (
    <FormDialog
      title={camera ? t("cameras.editTitle", { name: camera.name }) : t("cameras.add")}
      trigger={
        camera ? (
          <Button variant="outline" size="icon-sm" aria-label={t("cameras.editTitle", { name: camera.name })}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />{t("cameras.add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveCamera} onSuccess={close}>
          {camera && <input type="hidden" name="id" value={camera.id} />}
          <Field id="name" name="name" label={t("cameras.name")} required maxLength={100} defaultValue={camera?.name} autoFocus />
          <Field id="location" name="location" label={t("cameras.location")} maxLength={200} defaultValue={camera?.location} />
          <Field id="crowdThreshold" name="crowdThreshold" type="number" min={1} max={10000} step={1} required label={t("cameras.thresholdLabel")} defaultValue={camera?.crowdThreshold ?? 5} />
          <Field id="linePosition" name="linePosition" type="number" min={0} max={1} step={0.01} label={t("cameras.lineLabel")} defaultValue={camera?.linePosition ?? ""} hint={t("cameras.lineHint")} />
          <SourceFields camera={camera} serverless={serverless} />
          <CheckField id="active" name="active" label={t("cameras.activeLabel")} defaultChecked={camera?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

// Ô riêng cho từng lần mở hộp thoại: mật khẩu luôn trống, không nhận từ máy chủ.
function SourceFields({ camera, serverless }: { camera?: CameraSetupRow; serverless: boolean }) {
  const t = useT(cameraMessages);
  const [source, setSource] = useState(camera?.source ?? "BROWSER");

  // Dán rtsp://user:pass@host thì chuyển user/mật khẩu sang ô riêng.
  function split(input: HTMLInputElement) {
    const parts = splitRtspUrl(input.value);
    if (typeof parts === "string" || !(parts.user || parts.password)) return;
    input.value = parts.url;
    const fill = (name: string, value: string) => {
      const field = input.form?.elements.namedItem(name);
      if (value && field instanceof HTMLInputElement) field.value = value;
    };
    fill("rtspUser", parts.user);
    fill("rtspPassword", parts.password);
  }

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="source">{t("source")}</Label>
        <NativeSelect id="source" name="source" className="w-full" value={source} onChange={(e) => setSource(e.target.value === "RTSP" ? "RTSP" : "BROWSER")}>
          <NativeSelectOption value="BROWSER">{t("sourceBrowser")}</NativeSelectOption>
          <NativeSelectOption value="RTSP">{t("sourceRtsp")}</NativeSelectOption>
        </NativeSelect>
      </div>
      {source === "RTSP" && (
        <>
          {serverless && <Alert><AlertDescription>{t("serverless")}</AlertDescription></Alert>}
          <Field
            id="rtspUrl" name="rtspUrl" label={t("url")} required maxLength={500} defaultValue={camera?.rtspUrl ?? ""}
            placeholder="rtsp://192.168.1.10:554/stream1" autoComplete="off" spellCheck={false} hint={t("urlHint")}
            onBlur={(e) => split(e.currentTarget)}
            onPaste={(e) => { const input = e.currentTarget; setTimeout(() => split(input)); }}
          />
          <Field id="rtspUser" name="rtspUser" label={t("user")} maxLength={100} defaultValue={camera?.rtspUser ?? ""} autoComplete="off" />
          <Field
            id="rtspPassword" name="rtspPassword" type="password" label={t("password")} maxLength={200} autoComplete="new-password"
            hint={camera?.hasPassword ? t("passwordKeep") : undefined}
          />
          {camera?.hasPassword && <CheckField id="clearPassword" name="clearPassword" label={t("passwordClear")} />}
        </>
      )}
    </>
  );
}

export function DeleteCameraButton({ id, name }: { id: string; name: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteCamera(id)} label={t("cameras.deleteLabel", { name })} title={t("cameras.deleteTitle", { name })} description={t("cameras.deleteHint")} />;
}
