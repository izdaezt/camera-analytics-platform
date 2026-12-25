import { cameraMessages } from "@/i18n/messages/cameras";
import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { Cctv, Layers } from "lucide-react";
import { ActiveBadge } from "@/components/badges";
import { CameraDialog, DeleteCameraButton } from "@/components/camera-controls";
import { CameraGroupDialog, DeleteCameraGroupButton } from "@/components/camera-group-controls";
import { EmptyState, PageHeader } from "@/components/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { listCameraGroups, listCameraSetup } from "@/lib/queries";

export default async function CamerasPage() {
  await requirePermission("cameras.manage");
  const [cameras, groups] = await Promise.all([listCameraSetup(), listCameraGroups()]);
  const serverless = Boolean(process.env.VERCEL);
  const m = await getT(cameraMessages);
  const choices = cameras.map(({ id, name }) => ({ id, name }));
  const groupChoices = groups.map(({ id, name }) => ({ id, name }));
  const t = await getT(views);
  const c_ = await getT(common);

  return (
    <>
      <PageHeader title={t("cameras.title")} description={t("cameras.description")}><CameraDialog groups={groupChoices} serverless={serverless} /></PageHeader>
      {serverless && <Alert><AlertDescription>{m("serverless")}</AlertDescription></Alert>}
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title={t("cameras.empty")} description={t("cameras.emptyHint")} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cameras.name")}</TableHead>
                <TableHead>{t("cameras.location")}</TableHead>
                <TableHead>{m("source")}</TableHead>
                <TableHead>{m("groups")}</TableHead>
                <TableHead>{t("cameras.threshold")}</TableHead>
                <TableHead>{t("cameras.line")}</TableHead>
                <TableHead>{m("detect")}</TableHead>
                <TableHead>{c_("status")}</TableHead>
                <TableHead className="text-right">{c_("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cameras.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.location || "-"}</TableCell>
                  <TableCell>
                    {c.source === "RTSP" ? m("sourceRtsp") : m("sourceBrowser")}
                    {c.rtspUrl && <span className="block max-w-56 truncate text-xs text-muted-foreground" title={c.rtspUrl}>{c.rtspUrl}</span>}
                  </TableCell>
                  <TableCell>{c.groups.map((g) => g.name).join(", ") || "-"}</TableCell>
                  <TableCell>{c.crowdThreshold}</TableCell>
                  <TableCell>{c.linePosition ?? t("cameras.off")}</TableCell>
                  <TableCell><ActiveBadge active={c.detect} on={m("detectOn")} off={m("detectOff")} /></TableCell>
                  <TableCell><ActiveBadge active={c.active} on={t("cameras.inUse")} off={t("cameras.paused")} /></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <CameraDialog camera={c} groups={groupChoices} serverless={serverless} />
                      <CameraDialog copyOf={c} groups={groupChoices} serverless={serverless} />
                      <DeleteCameraButton id={c.id} name={c.name} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <section aria-labelledby="camera-groups" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="camera-groups" className="text-lg font-semibold">{m("groupsTitle")}</h2>
            <p className="text-sm text-muted-foreground">{m("groupsDescription")}</p>
          </div>
          <CameraGroupDialog cameras={choices} />
        </div>
        {groups.length === 0 ? (
          <EmptyState icon={Layers} title={m("groupsEmpty")} description={m("groupsEmptyHint")} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => (
              <li key={g.id} className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 [overflow-wrap:anywhere]">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 font-medium">{g.name}</h3>
                  <div className="flex shrink-0 gap-2">
                    <CameraGroupDialog group={g} cameras={choices} />
                    <DeleteCameraGroupButton id={g.id} name={g.name} />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{g.cameras.map((c) => c.name).join(", ") || m("groupNoCameras")}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
