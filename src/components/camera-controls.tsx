"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Pencil, Plus } from "lucide-react";
import { deleteCamera, saveCamera } from "@/app/actions/cameras";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import type { CameraRow } from "@/lib/contracts";

export function CameraDialog({ camera }: { camera?: CameraRow }) {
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
          <CheckField id="active" name="active" label={t("cameras.activeLabel")} defaultChecked={camera?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteCameraButton({ id, name }: { id: string; name: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteCamera(id)} label={t("cameras.deleteLabel", { name })} title={t("cameras.deleteTitle", { name })} description={t("cameras.deleteHint")} />;
}
