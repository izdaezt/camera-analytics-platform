"use client";

import { Pencil, Plus } from "lucide-react";
import { deleteCamera, saveCamera } from "@/app/actions/cameras";
import { ActionForm, CheckField, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import type { CameraRow } from "@/lib/contracts";

export function CameraDialog({ camera }: { camera?: CameraRow }) {
  return (
    <FormDialog
      title={camera ? `Sửa ${camera.name}` : "Thêm camera"}
      trigger={
        camera ? (
          <Button variant="outline" size="icon-sm" aria-label={`Sửa ${camera.name}`}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />Thêm camera</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveCamera} onSuccess={close}>
          {camera && <input type="hidden" name="id" value={camera.id} />}
          <Field id="name" name="name" label="Tên" required maxLength={100} defaultValue={camera?.name} autoFocus />
          <Field id="location" name="location" label="Vị trí" maxLength={200} defaultValue={camera?.location} />
          <Field id="crowdThreshold" name="crowdThreshold" type="number" min={1} max={10000} step={1} required label="Ngưỡng cảnh báo đông (người)" defaultValue={camera?.crowdThreshold ?? 5} />
          <Field id="linePosition" name="linePosition" type="number" min={0} max={1} step={0.01} label="Vạch đếm (0 đến 1)" defaultValue={camera?.linePosition ?? ""} hint="Vị trí ngang của vạch dọc trên khung hình gốc: 0.5 là giữa. Để trống = không đếm vào/ra." />
          <CheckField id="active" name="active" label="Đang sử dụng" defaultChecked={camera?.active ?? true} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteCameraButton({ id, name }: { id: string; name: string }) {
  return <ConfirmButton iconOnly run={() => deleteCamera(id)} label={`Xoá ${name}`} title={`Xoá camera ${name}?`} description="Số liệu đếm người của camera này bị xoá. Sự kiện cũ vẫn giữ." />;
}
