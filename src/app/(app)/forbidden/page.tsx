import { getT } from "@/i18n/server";
import { views } from "@/i18n/messages/views";
import { ShieldX } from "lucide-react";
import { EmptyState } from "@/components/page";

export default async function ForbiddenPage() {
  const t = await getT(views);
  return (
    <EmptyState icon={ShieldX} title={t("forbidden.title")} description={t("forbidden.description")} />
  );
}
