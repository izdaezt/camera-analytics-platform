import { common } from "@/i18n/messages/common";
import { views } from "@/i18n/messages/views";
import { getT } from "@/i18n/server";
import { Cctv } from "lucide-react";
import { ActiveBadge } from "@/components/badges";
import { CameraDialog, DeleteCameraButton } from "@/components/camera-controls";
import { EmptyState, PageHeader } from "@/components/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { listCameras } from "@/lib/queries";

export default async function CamerasPage() {
  await requirePermission("cameras.manage");
  const cameras = await listCameras();
  const t = await getT(views);
  const c_ = await getT(common);

  return (
    <>
      <PageHeader title={t("cameras.title")} description={t("cameras.description")}><CameraDialog /></PageHeader>
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title={t("cameras.empty")} description={t("cameras.emptyHint")} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cameras.name")}</TableHead>
                <TableHead>{t("cameras.location")}</TableHead>
                <TableHead>{t("cameras.threshold")}</TableHead>
                <TableHead>{t("cameras.line")}</TableHead>
                <TableHead>{c_("status")}</TableHead>
                <TableHead className="text-right">{c_("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cameras.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.location || "-"}</TableCell>
                  <TableCell>{c.crowdThreshold}</TableCell>
                  <TableCell>{c.linePosition ?? t("cameras.off")}</TableCell>
                  <TableCell><ActiveBadge active={c.active} on={t("cameras.inUse")} off={t("cameras.paused")} /></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <CameraDialog camera={c} />
                      <DeleteCameraButton id={c.id} name={c.name} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
