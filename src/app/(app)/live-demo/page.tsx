import { getT } from "@/i18n/server";
import { views } from "@/i18n/messages/views";
import { Cctv } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LiveMonitor } from "@/components/live/live-monitor";
import { EmptyState, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { can, requireUser } from "@/lib/auth";
import type { Feature } from "@/lib/contracts";
import { listCameras } from "@/lib/queries";

export default async function LiveDemoPage() {
  const user = await requireUser();
  const permitted = (["face", "plate", "crowd"] as Feature[]).filter((f) => can(user, `live.${f}`));
  if (!permitted.length) redirect("/forbidden"); // cần ít nhất một quyền live.*
  const cameras = await listCameras({ activeOnly: true });
  const manage = can(user, "cameras.manage");
  const t = await getT(views);

  return (
    <>
      <PageHeader title={t("demo.title")} description={t("live.description")} />
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title={t("live.noCamera")} description={t(manage ? "live.noCameraAdmin" : "live.noCameraUser")}>
          {manage && <Button asChild><Link href="/cameras">{t("cameras.add")}</Link></Button>}
        </EmptyState>
      ) : (
        <LiveMonitor cameras={cameras} permitted={permitted} canModels={can(user, "models.manage")} />
      )}
    </>
  );
}
