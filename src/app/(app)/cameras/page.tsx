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

const WIDE = "hidden @4xl:table-cell";
// Bảng này đủ 9 cột: bỏ bề ngang tối thiểu 12rem mặc định của TableCell, khung bên trong tự giới hạn bề ngang.
const WRAP = `${WIDE} min-w-0 whitespace-normal [overflow-wrap:anywhere]`;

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
        // Khung hẹp: chỉ còn tên và thao tác, thông tin khác nằm dưới tên.
        <div className="@container rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cameras.name")}</TableHead>
                <TableHead className={WIDE}>{t("cameras.location")}</TableHead>
                <TableHead className={WIDE}>{m("source")}</TableHead>
                <TableHead className={WIDE}>{m("groups")}</TableHead>
                <TableHead className={`${WIDE} whitespace-normal`}>{t("cameras.threshold")}</TableHead>
                <TableHead className={`${WIDE} whitespace-normal`}>{t("cameras.line")}</TableHead>
                <TableHead className={`${WIDE} whitespace-normal`}>{m("detect")}</TableHead>
                <TableHead className={WIDE}>{c_("status")}</TableHead>
                <TableHead className="text-right">{c_("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cameras.map((c) => {
                const source = c.source === "RTSP" ? m("sourceRtsp") : m("sourceBrowser");
                const groupNames = c.groups.map((g) => g.name).join(", ");
                // RTSP không đếm vạch: vạch đã lưu vẫn giữ nhưng không hiện như đang chạy.
                const line = c.linePosition === null ? t("cameras.off") : c.source === "RTSP" ? m("lineWebcamOnly") : c.linePosition;
                const detect = <ActiveBadge active={c.detect} on={m("detectOn")} off={m("detectOff")} />;
                const status = <ActiveBadge active={c.active} on={t("cameras.inUse")} off={t("cameras.paused")} />;
                return (
                  <TableRow key={c.id}>
                    <TableCell className="min-w-0 font-medium whitespace-normal">
                      <div className="max-w-64 min-w-28 [overflow-wrap:anywhere]">
                        {c.name}
                        <div className="mt-1 space-y-1 text-xs font-normal text-muted-foreground @4xl:hidden">
                          <p>{[c.location, source, groupNames].filter(Boolean).join(" · ")}</p>
                          <p>{t("cameras.threshold")}: {c.crowdThreshold} · {t("cameras.line")}: {line}</p>
                          <p className="flex flex-wrap items-center gap-1">{m("detect")}: {detect} {status}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className={WRAP}><div className="max-w-40 min-w-16">{c.location || "-"}</div></TableCell>
                    <TableCell className={`${WIDE} min-w-0`}>
                      {source}
                      {c.rtspUrl && <span className="block max-w-28 truncate text-xs text-muted-foreground" title={c.rtspUrl}>{c.rtspUrl}</span>}
                    </TableCell>
                    <TableCell className={WRAP}><div className="max-w-40 min-w-16">{groupNames || "-"}</div></TableCell>
                    <TableCell className={WIDE}>{c.crowdThreshold}</TableCell>
                    <TableCell className={WIDE}>{line}</TableCell>
                    <TableCell className={WIDE}>{detect}</TableCell>
                    <TableCell className={WIDE}>{status}</TableCell>
                    <TableCell>
                      <div className="flex flex-col items-end gap-2 @4xl:flex-row @4xl:justify-end @4xl:gap-1">
                        <CameraDialog camera={c} groups={groupChoices} serverless={serverless} />
                        <CameraDialog copyOf={c} groups={groupChoices} serverless={serverless} />
                        <DeleteCameraButton id={c.id} name={c.name} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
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
