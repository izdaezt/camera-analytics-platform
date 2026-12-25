import { PageHeader } from "@/components/page";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { requirePermission } from "@/lib/auth";

export default async function MonitorPage() {
  await requirePermission("live.crowd");
  const t = await getT(views);
  return <PageHeader title={t("live.title")} />;
}
