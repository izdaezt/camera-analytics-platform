"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Copy, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { deleteCamera, saveCamera } from "@/app/actions/cameras";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { NxCameraField } from "@/components/nx-camera-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cameraMessages } from "@/i18n/messages/cameras";
import type { CameraSetupRow } from "@/lib/queries";
import { copyName } from "@/lib/copy-name";
import { splitRtspUrl } from "@/lib/rtsp-url";

export function CameraDialog({ camera, copyOf, groups, serverless }: {
  camera?: CameraSetupRow; copyOf?: CameraSetupRow; groups: CameraSetupRow["groups"]; serverless: boolean;
}) {
  const t = useT(views);
  const m = useT(cameraMessages);
  const from = camera ?? copyOf; // giá trị điền sẵn
  const member = new Set(from?.groups.map((g) => g.id));
  const copyLabel = copyOf ? m("cameraCopy", { name: copyOf.name }) : "";
  return (
    <FormDialog
      title={camera ? t("cameras.editTitle", { name: camera.name }) : copyOf ? copyLabel : t("cameras.add")}
      trigger={
        camera ? (
          <Button variant="outline" size="icon-sm" aria-label={t("cameras.editTitle", { name: camera.name })}><Pencil aria-hidden /></Button>
        ) : copyOf ? (
          <Button variant="outline" size="icon-sm" aria-label={copyLabel}><Copy aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />{t("cameras.add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveCamera} onSuccess={close}>
          {camera && <input type="hidden" name="id" value={camera.id} />}
          {copyOf && <input type="hidden" name="cloneFrom" value={copyOf.id} />}
          <Field id="name" name="name" label={t("cameras.name")} required maxLength={100} defaultValue={copyOf ? copyName(copyOf.name, (name) => m("copyName", { name })) : camera?.name} autoFocus />
          <Field id="location" name="location" label={t("cameras.location")} maxLength={200} defaultValue={from?.location} />
          <Field id="crowdThreshold" name="crowdThreshold" type="number" min={1} max={10000} step={1} required label={t("cameras.thresholdLabel")} defaultValue={from?.crowdThreshold ?? 5} />
          <SourceFields camera={from} copy={Boolean(copyOf)} serverless={serverless} />
          {/* Bản sao thường là kênh khác nên không chép ID Nx. */}
          <NxCameraField defaultValue={camera?.nxCameraId ?? ""} />
          <fieldset className="min-w-0 space-y-2">
            <legend className="mb-2 text-sm font-medium">{m("groups")}</legend>
            {groups.length === 0 && <p className="text-sm text-muted-foreground">{m("cameraNoGroupsYet")}</p>}
            {groups.map((g) => (
              <CheckField key={g.id} id={`camera-group-${g.id}`} name="groupIds" value={g.id} label={g.name} defaultChecked={member.has(g.id)} />
            ))}
          </fieldset>
          <CheckField id="active" name="active" label={t("cameras.activeLabel")} defaultChecked={from?.active ?? true} />
          <CheckField id="detect" name="detect" label={m("detectLabel")} defaultChecked={from?.detect ?? true} />
          <p className="text-xs text-muted-foreground">{m("detectHint")}</p>
        </ActionForm>
      )}
    </FormDialog>
  );
}

// Ô riêng cho từng lần mở hộp thoại: mật khẩu luôn trống, không nhận từ máy chủ.
function SourceFields({ camera, copy, serverless }: { camera?: CameraSetupRow; copy: boolean; serverless: boolean }) {
  const t = useT(cameraMessages);
  const [source, setSource] = useState(camera?.source ?? "BROWSER");
  const views_ = useT(views);
  const [line, setLine] = useState(String(camera?.linePosition ?? ""));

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
      {source === "BROWSER" ? (
        <Field
          id="linePosition" name="linePosition" type="number" min={0} max={1} step={0.01} label={views_("cameras.lineLabel")}
          value={line} onChange={(e) => setLine(e.target.value)} hint={views_("cameras.lineHint")}
        />
      ) : (
        // Vẫn gửi giá trị cũ để đổi qua RTSP không làm mất vạch đã lưu.
        <input type="hidden" id="linePosition" name="linePosition" value={line} />
      )}
      {source === "RTSP" && (
        <>
          <p className="text-sm text-muted-foreground">{t("lineRtspNote")}</p>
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
            hint={camera?.hasPassword ? t(copy ? "passwordFromSource" : "passwordKeep") : undefined}
          />
          {camera?.hasPassword && <CheckField id="clearPassword" name="clearPassword" label={t("passwordClear")} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="liveFps" name="liveFps" type="number" min={5} max={30} step={1} required label={t("liveFps")} defaultValue={camera?.liveFps ?? 25} />
            <Field id="analyzeFps" name="analyzeFps" type="number" min={1} max={15} step={1} required label={t("analyzeFps")} defaultValue={camera?.analyzeFps ?? 10} />
          </div>
        </>
      )}
    </>
  );
}

export function DeleteCameraButton({ id, name }: { id: string; name: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteCamera(id)} label={t("cameras.deleteLabel", { name })} title={t("cameras.deleteTitle", { name })} description={t("cameras.deleteHint")} />;
}
