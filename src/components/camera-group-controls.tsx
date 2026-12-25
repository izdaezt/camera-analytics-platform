"use client";

import { Pencil, Plus } from "lucide-react";
import { deleteCameraGroup, saveCameraGroup } from "@/app/actions/cameras";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { cameraMessages } from "@/i18n/messages/cameras";
import type { CameraGroupRow } from "@/lib/queries";

export function CameraGroupDialog({ group, cameras }: { group?: CameraGroupRow; cameras: CameraGroupRow["cameras"] }) {
  const t = useT(cameraMessages);
  const title = group ? t("groupEdit", { name: group.name }) : t("groupAdd");
  const members = new Set(group?.cameras.map((c) => c.id));
  return (
    <FormDialog
      title={title}
      trigger={
        group ? (
          <Button variant="outline" size="icon-sm" aria-label={title}><Pencil aria-hidden /></Button>
        ) : (
          <Button variant="outline"><Plus aria-hidden />{title}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveCameraGroup} onSuccess={close}>
          {group && <input type="hidden" name="id" value={group.id} />}
          <Field id="groupName" name="name" label={t("groupName")} required maxLength={100} defaultValue={group?.name} autoFocus />
          <fieldset className="min-w-0 space-y-2">
            <legend className="mb-2 text-sm font-medium">{t("groupCameras")}</legend>
            {cameras.length === 0 && <p className="text-sm text-muted-foreground">{t("groupNoCamerasYet")}</p>}
            {cameras.map((c) => (
              <CheckField key={c.id} id={`group-camera-${c.id}`} name="cameraIds" value={c.id} label={c.name} defaultChecked={members.has(c.id)} />
            ))}
          </fieldset>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteCameraGroupButton({ id, name }: { id: string; name: string }) {
  const t = useT(cameraMessages);
  return <ConfirmButton iconOnly run={() => deleteCameraGroup(id)} label={t("groupDeleteLabel", { name })} title={t("groupDeleteTitle", { name })} description={t("groupDeleteHint")} />;
}
