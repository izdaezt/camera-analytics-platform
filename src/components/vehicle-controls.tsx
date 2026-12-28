"use client";

import { useT } from "@/i18n/client";
import { common, vehicleTypeLabel } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { deleteVehicle, saveVehicle } from "@/app/actions/vehicles";
import { ActionForm, ConfirmButton, Field, FormDialog } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
            <PersonPicker people={people} linked={vehicle?.personId ?? ""} />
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

// Bỏ dấu để gõ "nguyen" vẫn ra "Nguyễn".
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();

// State nằm trong hộp thoại nên mở lại là về người đang liên kết.
function PersonPicker({ people, linked }: { people: PersonOption[]; linked: string }) {
  const t = useT(views);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(linked);
  const needle = plain(query.trim());
  const found = needle ? people.filter((p) => plain(`${p.code} ${p.name}`).includes(needle)) : people;
  // Người đang chọn luôn còn trong ô, lọc không làm đổi giá trị gửi đi.
  const shown = picked && !found.some((p) => p.id === picked) ? [...people.filter((p) => p.id === picked), ...found] : found;
  return (
    <div className="space-y-2">
      <Label htmlFor="personSearch">{t("vehicles.findPerson")}</Label>
      <Input
        id="personSearch" type="search" value={query} autoComplete="off"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
      />
      <p role="status" className="text-xs text-muted-foreground">{needle ? t("vehicles.found", { n: found.length }) : ""}</p>
      <Label htmlFor="personId">{t("vehicles.link")}</Label>
      <NativeSelect id="personId" name="personId" value={picked} onChange={(e) => setPicked(e.target.value)} className="w-full">
        <NativeSelectOption value="">{t("vehicles.noLink")}</NativeSelectOption>
        {linked && !people.some((p) => p.id === linked) && <NativeSelectOption value={linked}>{t("vehicles.linked")}</NativeSelectOption>}
        {shown.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.code} - {p.name}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}

export function DeleteVehicleButton({ id, plate }: { id: string; plate: string }) {
  const t = useT(views);
  return <ConfirmButton iconOnly run={() => deleteVehicle(id)} label={t("vehicles.deleteLabel", { plate })} title={t("vehicles.deleteTitle", { plate })} description={t("vehicles.deleteHint")} />;
}
