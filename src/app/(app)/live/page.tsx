import { Cctv, Grid2x2 } from "lucide-react";
import Link from "next/link";
import { GroupSelect } from "@/components/monitor/group-select";
import { MonitorBoard } from "@/components/monitor/monitor-board";
import { EmptyState, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { monitor } from "@/i18n/messages/monitor";
import { getLocale, getT } from "@/i18n/server";
import { can, requirePermission } from "@/lib/auth";
import { monitorGroups, monitorStatus } from "@/lib/monitor-data";

export default async function MonitorPage({ searchParams }: { searchParams: Promise<{ group?: string | string[] }> }) {
  const user = await requirePermission("live.crowd");
  const [t, groups, params] = await Promise.all([getT(monitor), monitorGroups(), searchParams]);
  const group = groups.find((g) => g.id === params.group) ?? groups[0];
  const initial = group ? await monitorStatus(group.id, await getLocale()) : null;
  const manage = can(user, "cameras.manage");
  const toCameras = manage && <Button asChild><Link href="/cameras">{t("openCameras")}</Link></Button>;

  return (
    <>
      <PageHeader title={t("title")} description={t("description")}>
        {group && <GroupSelect groups={groups} value={group.id} />}
      </PageHeader>
      {!group || !initial ? (
        <EmptyState icon={Grid2x2} title={t("noGroup")} description={t(manage ? "noGroupAdmin" : "noGroupUser")}>{toCameras}</EmptyState>
      ) : initial.cameras.length === 0 ? (
        <EmptyState icon={Cctv} title={t("emptyGroup")}>{toCameras}</EmptyState>
      ) : (
        <MonitorBoard key={group.id} groupId={group.id} initial={initial} serverless={Boolean(process.env.VERCEL)} canViewImages={can(user, "events.view")} canManage={manage} />
      )}
    </>
  );
}
