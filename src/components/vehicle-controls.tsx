"use client";

import { useT } from "@/i18n/client";
import { common, vehicleTypeLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { Pencil, Plus } from "lucide-react";
import { deleteVehicle, saveVehicle } from "@/app/actions/vehicles";
import { ActionForm, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export type VehicleValues = { id: string; plate: string; ownerName: string; personId: string | null; type: string; status: "ALLOWED" | "BLOCKED"; validUntil: string };
type PersonOption = { id: string; name: string; code: string };

export function VehicleDialog({ vehicle, people }: { vehicle?: VehicleValues; people: PersonOption[] | null }) {
  const t = useT(views);
  const c = useT(common);
  const types = ["Ô tô", "Xe máy", "Xe tải", "Khác"];
  if (vehicle && !types.includes(vehicle.type)) types.push(vehicle.type);
  return (
    <FormDialog
      title={vehicle ? t("vehicles.editTitle", { plate: vehicle.plate }) : t("vehicles.add")}
      trigger={
        vehicle ? (
          <Button variant="outline" size="icon-sm" aria-label={t("vehicles.edit", { plate: vehicle.plate })}><Pencil aria-hidden /></Button>
        ) : (
          <Button><Plus aria-hidden />{t("vehicles.add")}</Button>
        )
      }
    >
      {(close) => (
        <ActionForm action={saveVehicle} onSuccess={close}>
          {vehicle && <input type="hidden" name="id" value={vehicle.id} />}
          <Field id="plate" name="plate" label={t("vehicles.plate")} required maxLength={20} defaultValue={vehicle?.plate} autoFocus hint={t("vehicles.plateHint")} />
          <Field id="ownerName" name="ownerName" label={t("vehicles.owner")} required maxLength={100} defaultValue={vehicle?.ownerName} />
          {people ? (
            <div className="space-y-2">
              <Label htmlFor="personId">{t("vehicles.link")}</Label>
              <NativeSelect id="personId" name="personId" defaultValue={vehicle?.personId ?? ""} className="w-full">
                <NativeSelectOption value="">{t("vehicles.noLink")}</NativeSelectOption>
                {vehicle?.personId && !people.some((p) => p.id === vehicle.personId) && <NativeSelectOption value={vehicle.personId}>{t("vehicles.linked")}</NativeSelectOption>}
                {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.code} - {p.name}</NativeSelectOption>)}
              </NativeSelect>
            </div>
          ) : (
            <input type="hidden" name="personId" value={vehicle?.personId ?? ""} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="type">{t("vehicles.vehicleType")}</Label>
              <NativeSelect id="type" name="type" defaultValue={vehicle?.type ?? "Ô tô"} className="w-full">
                {types.map((type) => <NativeSelectOption key={type} value={type}>{vehicleTypeLabel(type, c)}</NativeSelectOption>)}
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="status">{c("status")}</Label>
              <NativeSelect id="status" name="status" defaultValue={vehicle?.status ?? "ALLOWED"} className="w-full">
                <NativeSelectOption value="ALLOWED">{t("vehicles.allowed")}</NativeSelectOption>
                <NativeSelectOption value="BLOCKED">{t("vehicles.blocked")}</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
          <Field id="validUntil" name="validUntil" type="date" label={t("people.validUntil")} defaultValue={vehicle?.validUntil} hint={t("vehicles.noLimitHint")} />
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeleteVehicleButton({ id, plate }: { id: string; plate: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteVehicle(id)} label={t("vehicles.deleteLabel", { plate })} title={t("vehicles.deleteTitle", { plate })} description={t("vehicles.deleteHint")} />;
}
