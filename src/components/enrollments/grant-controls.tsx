"use client";

import { X } from "lucide-react";
import { grantAccess, revokeAccess } from "@/app/actions/enrollments";
import { ActionForm, ConfirmButton } from "@/components/forms";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { messages } from "@/i18n/messages/enroll";

export function GrantForm({ doorId, kind, options }: { doorId: string; kind: "personId" | "department"; options: { value: string; label: string }[] }) {
  const t = useT(messages);
  const person = kind === "personId";
  return (
    <ActionForm action={grantAccess} success={t("granted")} submitLabel={t(person ? "grantPerson" : "grantDepartment")}>
      <input type="hidden" name="doorId" value={doorId} />
      <div className="space-y-2">
        <Label htmlFor={kind}>{t(person ? "person" : "department")}</Label>
        <NativeSelect id={kind} name={kind} required className="w-full">
          {options.map((o) => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
        </NativeSelect>
      </div>
    </ActionForm>
  );
}

export function RevokeAccessButton({ doorId, personId, department, name }: { doorId: string; personId?: string; department?: string; name: string }) {
  const t = useT(messages);
  const label = t(department ? "revokeDepartment" : "revokePerson", { name });
  return (
    <ConfirmButton
      iconOnly={!department}
      run={() => revokeAccess(doorId, department ? { department } : { personId })}
      label={label}
      confirmLabel={t("revoke")}
      title={`${label}?`}
      description={t("revokeGrantText")}
      success={t("revoked")}
      icon={<X aria-hidden />}
    />
  );
}
