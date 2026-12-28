"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { Pencil, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addFaces, savePerson } from "@/app/actions/people";
import { ActionForm, CheckField, Field, FormDialog } from "@/components/forms";
import { FaceCapture } from "@/components/faces/face-capture";
import { Button } from "@/components/ui/button";

export type PersonValues = {
  id: string; code: string; name: string; department: string; active: boolean;
  validFrom: string; validUntil: string; accessStart: string; accessEnd: string;
};

function PersonFields({ person, minPhotos, close }: { person?: PersonValues; minPhotos: number; close: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const router = useRouter();
  const t = useT(views);

  const limits = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="validFrom" name="validFrom" type="date" label={t("people.validFrom")} defaultValue={person?.validFrom} />
      <Field id="validUntil" name="validUntil" type="date" label={t("people.validUntil")} defaultValue={person?.validUntil} />
      <Field id="accessStart" name="accessStart" type="time" label={t("people.accessStart")} defaultValue={person?.accessStart} />
      <Field id="accessEnd" name="accessEnd" type="time" label={t("people.accessEnd")} defaultValue={person?.accessEnd} hint={t("people.allDayHint")} />
    </div>
  );
  const allow = <CheckField id="active" name="active" label={t("people.allow")} defaultChecked={person?.active ?? true} />;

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
      </div>
      {person ? (
        <>
          {limits}
          {allow}
        </>
      ) : (
        <>
          <FaceCapture files={files} onChange={setFiles} minPhotos={minPhotos} legend={t("photo.legend")} uploadLabel={t("photo.upload")} inputId="photo-files" />
          <CheckField id="consent" name="consent" label={t("people.consent")} />
          <details>
            <summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-3">
              {t("people.limits")}
            </summary>
            <div className="mt-3 space-y-4">
              {limits}
              {allow}
            </div>
          </details>
        </>
      )}
    </ActionForm>
  );
}

export function PersonDialog({ person, minPhotos = 0 }: { person?: PersonValues; minPhotos?: number }) {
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
      {(close) => <PersonFields person={person} minPhotos={minPhotos} close={close} />}
    </FormDialog>
  );
}

export function AddFacesForm({ personId, minPhotos }: { personId: string; minPhotos: number }) {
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
      <FaceCapture files={files} onChange={setFiles} minPhotos={minPhotos} legend={t("photo.legend")} uploadLabel={t("photo.upload")} inputId="photo-files" />
    </ActionForm>
  );
}
