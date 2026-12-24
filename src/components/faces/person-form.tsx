"use client";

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

  return (
    <ActionForm
      action={savePerson}
      success={person ? "Đã lưu thông tin" : "Đã đăng ký"}
      submitLabel={person ? "Lưu" : "Đăng ký"}
      extend={(form) => files.forEach((f) => form.append("photos", f))}
      onSuccess={() => { close(); router.refresh(); }}
    >
      {person && <input type="hidden" name="id" value={person.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="code" name="code" label="Mã" required maxLength={50} defaultValue={person?.code} autoFocus />
        <Field id="name" name="name" label="Họ tên" required maxLength={100} defaultValue={person?.name} />
        <Field id="department" name="department" label="Phòng ban" maxLength={100} defaultValue={person?.department} className="sm:col-span-2" />
        <Field id="validFrom" name="validFrom" type="date" label="Hiệu lực từ" defaultValue={person?.validFrom} />
        <Field id="validUntil" name="validUntil" type="date" label="Hiệu lực đến" defaultValue={person?.validUntil} />
        <Field id="accessStart" name="accessStart" type="time" label="Giờ vào từ" defaultValue={person?.accessStart} />
        <Field id="accessEnd" name="accessEnd" type="time" label="Giờ vào đến" defaultValue={person?.accessEnd} hint="Để trống = cả ngày" />
      </div>
      <CheckField id="active" name="active" label="Cho phép ra vào" defaultChecked={person?.active ?? true} />
      {!person && (
        <>
          <PhotoPicker files={files} onChange={setFiles} />
          <CheckField id="consent" name="consent" label="Người được đăng ký đã được thông báo mục đích (kiểm soát ra vào) và đồng ý cho lưu ảnh, đặc trưng khuôn mặt cho đến khi bị xoá; họ có quyền yêu cầu xoá bất cứ lúc nào" />
        </>
      )}
    </ActionForm>
  );
}

export function PersonDialog({ person }: { person?: PersonValues }) {
  return (
    <FormDialog
      title={person ? "Sửa thông tin" : "Đăng ký người"}
      trigger={
        <Button variant={person ? "outline" : "default"}>
          {person ? <Pencil aria-hidden /> : <UserPlus aria-hidden />}
          {person ? "Sửa thông tin" : "Đăng ký người"}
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
  return (
    <ActionForm
      action={addFaces}
      success="Đã thêm ảnh"
      submitLabel="Lưu ảnh"
      extend={(form) => files.forEach((f) => form.append("photos", f))}
      onSuccess={() => { setFiles([]); router.refresh(); }}
    >
      <input type="hidden" name="personId" value={personId} />
      <PhotoPicker files={files} onChange={setFiles} />
    </ActionForm>
  );
}
