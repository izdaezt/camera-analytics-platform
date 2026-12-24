"use client";

import { useT } from "@/i18n/client";
import { views } from "@/i18n/messages/views";
import { useRouter } from "next/navigation";
import { deleteFace, deletePerson } from "@/app/actions/people";
import { ConfirmButton } from "@/components/forms";

export function DeletePersonButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const t = useT(views);
  return (
    <ConfirmButton
      run={() => deletePerson(id)}
      label={t("people.deletePerson")}
      title={t("people.deleteTitle", { name })}
      description={t("people.deleteHint")}
      onDone={() => router.push("/people")}
    />
  );
}

export function DeleteFaceButton({ id, index }: { id: string; index: number }) {
  const router = useRouter();
  const t = useT(views);
  return (
    <ConfirmButton
      iconOnly
      run={() => deleteFace(id)}
      label={t("people.deleteSample", { n: index })}
      title={t("people.deleteSampleTitle")}
      description={t("people.deleteSampleHint")}
      onDone={() => router.refresh()}
    />
  );
}
