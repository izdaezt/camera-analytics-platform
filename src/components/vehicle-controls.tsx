"use client";

import { Pencil, Plus } from "lucide-react";
import { deleteVehicle, saveVehicle } from "@/app/actions/vehicles";
import { ActionForm, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export type VehicleValues = { id: string; plate: string; ownerName: string; personId: string | null; type: string; status: "ALLOWED" | "BLOCKED"; validUntil: string };
type PersonOption = { id: string; name: string; code: string };

export function VehicleDialog({ vehicle, people }: { vehicle?: VehicleValues; people: PersonOption[] | null }) {
  const types = ["Ô tô", "Xe máy", "Xe tải", "Khác"];
  if (vehicle && !types.includes(vehicle.type)) types.push(vehicle.type);
  return (
    <FormDialog
      title={vehicle ? `Sửa biển số ${vehicle.plate}` : "Thêm biển số"}
      trigger={
        vehicle ? (
          <Button variant="outline" size="icon-sm" aria-label={`Sửa ${vehicle.plate}`}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />Thêm biển số</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveVehicle} onSuccess={close}>
          {vehicle && <input type="hidden" name="id" value={vehicle.id} />}
          <Field id="plate" name="plate" label="Biển số" required maxLength={20} defaultValue={vehicle?.plate} autoFocus hint="Dấu cách, chấm, gạch được tự bỏ" />
          <Field id="ownerName" name="ownerName" label="Chủ xe" required maxLength={100} defaultValue={vehicle?.ownerName} />
          {people ? (
            <div className="space-y-2">
              <Label htmlFor="personId">Liên kết người đã đăng ký</Label>
              <NativeSelect id="personId" name="personId" defaultValue={vehicle?.personId ?? ""} className="w-full">
                <NativeSelectOption value="">Không liên kết</NativeSelectOption>
                {vehicle?.personId && !people.some((p) => p.id === vehicle.personId) && <NativeSelectOption value={vehicle.personId}>Đang liên kết</NativeSelectOption>}
                {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.code} - {p.name}</NativeSelectOption>)}
              </NativeSelect>
            </div>
          ) : (
            <input type="hidden" name="personId" value={vehicle?.personId ?? ""} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="type">Loại xe</Label>
              <NativeSelect id="type" name="type" defaultValue={vehicle?.type ?? "Ô tô"} className="w-full">
                {types.map((t) => <NativeSelectOption key={t} value={t}>{t}</NativeSelectOption>)}
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="status">Trạng thái</Label>
              <NativeSelect id="status" name="status" defaultValue={vehicle?.status ?? "ALLOWED"} className="w-full">
                <NativeSelectOption value="ALLOWED">Được phép</NativeSelectOption>
                <NativeSelectOption value="BLOCKED">Bị chặn</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
          <Field id="validUntil" name="validUntil" type="date" label="Hiệu lực đến" defaultValue={vehicle?.validUntil} hint="Để trống = không giới hạn" />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteVehicleButton({ id, plate }: { id: string; plate: string }) {
  return <ConfirmButton iconOnly run={() => deleteVehicle(id)} label={`Xoá ${plate}`} title={`Xoá biển số ${plate}?`} description="Biển số này sẽ không còn được nhận là xe đã đăng ký." />;
}
