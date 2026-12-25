"use client";

import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useT } from "@/i18n/client";
import { monitor } from "@/i18n/messages/monitor";

export function GroupSelect({ groups, value }: { groups: { id: string; name: string }[]; value: string }) {
  const t = useT(monitor);
  const router = useRouter();
  return (
    <div className="w-full space-y-1 sm:w-64">
      <Label htmlFor="group">{t("group")}</Label>
      <NativeSelect id="group" className="w-full" value={value} onChange={(e) => router.push(`/live?group=${encodeURIComponent(e.target.value)}`)}>
        {groups.map((g) => <NativeSelectOption key={g.id} value={g.id}>{g.name}</NativeSelectOption>)}
      </NativeSelect>
    </div>
  );
}
