"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Pencil, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addFaces, savePerson } from "@/app/actions/people";
import { ActionForm, CheckField, Field, FormDialog } from "@/components/forms";
import { PhotoPicker } from "@/components/faces/photo-picker";
import { Button } from "@/components/ui/button";

export type PersonValues = {
  id: string; code: string; name: string; department: string; active: boolean;
  validFrom: string; validUntil: string; accessStart: string; accessEnd: string;
};

function PersonFields({ person, close }: { person?: PersonValues; close: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const router = useRouter();
  const t = useT(views);

  return (
    <ActionForm
      action={savePerson}
      success={t(person ? "people.savedInfo" : "people.registered")}
      submitLabel={person ? undefined : t("people.register")}
      extend={(form) => files.forEach((f) => form.append("photos", f))}
      onSuccess={() => { close(); router.refresh(); }}
    >
      {person && <input type="hidden" name="id" value={person.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="code" name="code" label={t("people.code")} required maxLength={50} defaultValue={person?.code} autoFocus />
        <Field id="name" name="name" label={t("people.name")} required maxLength={100} defaultValue={person?.name} />
        <Field id="department" name="department" label={t("people.department")} maxLength={100} defaultValue={person?.department} className="sm:col-span-2" />
        <Field id="validFrom" name="validFrom" type="date" label={t("people.validFrom")} defaultValue={person?.validFrom} />
        <Field id="validUntil" name="validUntil" type="date" label={t("people.validUntil")} defaultValue={person?.validUntil} />
        <Field id="accessStart" name="accessStart" type="time" label={t("people.accessStart")} defaultValue={person?.accessStart} />
        <Field id="accessEnd" name="accessEnd" type="time" label={t("people.accessEnd")} defaultValue={person?.accessEnd} hint={t("people.allDayHint")} />
      </div>
      <CheckField id="active" name="active" label={t("people.allow")} defaultChecked={person?.active ?? true} />
      {!person && (
        <>
          <PhotoPicker files={files} onChange={setFiles} />
          <CheckField id="consent" name="consent" label={t("people.consent")} />
        </>
      )}
    </ActionForm>
  );
}

export function PersonDialog({ person }: { person?: PersonValues }) {
  const t = useT(views);
  return (
    <FormDialog
      title={t(person ? "people.editTitle" : "people.registerTitle")}
      trigger={
        <Button variant={person ? "outline" : "default"}>
          {person ? <Pencil aria-hidden /> : <UserPlus aria-hidden />}
          {t(person ? "people.editTitle" : "people.registerTitle")}
        </Button>
      }
    >
      {(close) => <PersonFields person={person} close={close} />}
    </FormDialog>
  );
}

export function AddFacesForm({ personId }: { personId: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const router = useRouter();
  const t = useT(views);
  return (
    <ActionForm
      action={addFaces}
      success={t("people.photosAdded")}
      submitLabel={t("people.savePhotos")}
      extend={(form) => files.forEach((f) => form.append("photos", f))}
      onSuccess={() => { setFiles([]); router.refresh(); }}
    >
      <input type="hidden" name="personId" value={personId} />
      <PhotoPicker files={files} onChange={setFiles} />
    </ActionForm>
  );
}
