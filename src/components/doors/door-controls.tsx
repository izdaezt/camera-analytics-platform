"use client";

import { Copy, KeyRound, LoaderCircle, MonitorX, Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createActivation, deleteDoor, revokeDevice, saveDoor } from "@/app/actions/doors";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { doorsMessages } from "@/i18n/messages/doors";

export type DoorFormValue = {
  id: string; name: string; location: string; direction: "IN" | "OUT" | "BOTH"; accessMode: "ALL" | "LIST";
  unlockSeconds: number; livenessRequired: boolean; showName: boolean; active: boolean;
};

export function DoorDialog({ door }: { door?: DoorFormValue }) {
  const t = useT(doorsMessages);
  return (
    <FormDialog
      title={door ? t("edit", { name: door.name }) : t("add")}
      description={t("formHint")}
      trigger={
        door ? (
          <Button variant="outline" size="sm" aria-label={t("edit", { name: door.name })}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />{t("add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveDoor} onSuccess={close} submitLabel={t("save")} success={t("saved")}>
          {door && <input type="hidden" name="id" value={door.id} />}
          <Field id="name" name="name" label={t("name")} required maxLength={100} defaultValue={door?.name} autoFocus />
          <Field id="location" name="location" label={t("location")} maxLength={200} defaultValue={door?.location} />
          <div className="space-y-2">
            <Label htmlFor="direction">{t("direction")}</Label>
            <NativeSelect id="direction" name="direction" defaultValue={door?.direction ?? "BOTH"} className="w-full">
              {(["IN", "OUT", "BOTH"] as const).map((v) => <NativeSelectOption key={v} value={v}>{t(v)}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="accessMode">{t("accessMode")}</Label>
            <NativeSelect id="accessMode" name="accessMode" defaultValue={door?.accessMode ?? "ALL"} className="w-full">
              {(["ALL", "LIST"] as const).map((v) => <NativeSelectOption key={v} value={v}>{t(v)}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <Field id="unlockSeconds" name="unlockSeconds" type="number" min={1} max={60} step={1} required label={t("unlockSeconds")} defaultValue={door?.unlockSeconds ?? 5} />
          <CheckField id="livenessRequired" name="livenessRequired" label={t("liveness")} defaultChecked={door?.livenessRequired ?? true} />
          <CheckField id="showName" name="showName" label={t("showName")} defaultChecked={door?.showName ?? true} />
          <CheckField id="active" name="active" label={t("active")} defaultChecked={door?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

function ActivationPanel({ id }: { id: string }) {
  const t = useT(doorsMessages);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {link ? (
        <div className="space-y-2">
          <Label htmlFor="activation-link">{t("link")}</Label>
          <Input id="activation-link" readOnly value={link} onFocus={(e) => e.target.select()} />
          <Button
            variant="outline"
            onClick={() => navigator.clipboard?.writeText(link).then(() => toast.success(t("copied")), () => {})}
          >
            <Copy aria-hidden />{t("copy")}
          </Button>
        </div>
      ) : (
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                const result = await createActivation(id);
                // Mã nằm sau dấu # nên không vào log máy chủ.
                if (result.ok) setLink(`${window.location.origin}/kiosk/activate#${result.token}`);
                else setError(result.error);
              } catch {
                setError(t("network"));
              }
            })
          }
        >
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {pending ? t("creating") : t("create")}
        </Button>
      )}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    </div>
  );
}

export function ActivationDialog({ id, name }: { id: string; name: string }) {
  const t = useT(doorsMessages);
  return (
    <FormDialog
      title={t("activateTitle", { name })}
      description={t("activateBody")}
      trigger={<Button size="sm"><KeyRound aria-hidden />{t("activate")}</Button>}
    >
      {() => <ActivationPanel id={id} />}
    </FormDialog>
  );
}

export function RevokeButton({ id, name }: { id: string; name: string }) {
  const t = useT(doorsMessages);
  return (
    <ConfirmButton
      run={() => revokeDevice(id)}
      label={t("revoke")}
      title={t("revokeTitle", { name })}
      description={t("revokeBody")}
      confirmLabel={t("revoke")}
      success={t("revoked")}
      icon={<MonitorX aria-hidden />}
    />
  );
}

export function DeleteDoorButton({ id, name }: { id: string; name: string }) {
  const t = useT(doorsMessages);
  return (
    <ConfirmButton
      iconOnly
      run={() => deleteDoor(id)}
      label={t("remove", { name })}
      title={t("removeTitle", { name })}
      description={t("removeBody")}
      confirmLabel={t("removeConfirm")}
      success={t("removed")}
    />
  );
}
