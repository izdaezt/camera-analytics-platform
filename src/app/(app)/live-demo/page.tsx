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
import { db } from "@/lib/db";
import { monitor } from "@/i18n/messages/monitor";

export default async function LiveDemoPage() {
  const user = await requireUser();
  const permitted = (["face", "plate", "crowd"] as Feature[]).filter((f) => can(user, `live.${f}`));
  if (!permitted.length) redirect("/forbidden"); // cần ít nhất một quyền live.*
  // Chỉ camera webcam: camera RTSP do máy chủ đọc, không được ghi hình của máy này vào đó.
  const cameras = await db.camera.findMany({
    where: { active: true, source: "BROWSER" },
    select: { id: true, name: true, location: true, crowdThreshold: true, linePosition: true, active: true, detect: true },
    orderBy: { name: "asc" },
  });
  const manage = can(user, "cameras.manage");
  const [t, m] = await Promise.all([getT(views), getT(monitor)]);

  return (
    <>
      <PageHeader title={t("demo.title")} description={t("live.description")} />
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title={m("demoNoWebcam")} description={m(manage ? "demoNoWebcamAdmin" : "demoNoWebcamUser")}>
          {manage && <Button asChild><Link href="/cameras">{t("cameras.add")}</Link></Button>}
        </EmptyState>
      ) : (
        <LiveMonitor cameras={cameras} permitted={permitted} canModels={can(user, "models.manage")} />
      )}
    </>
  );
}
