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

  return (
    <>
      <PageHeader title="Camera" description="Điểm giám sát, ngưỡng đông và vạch đếm"><CameraDialog /></PageHeader>
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title="Chưa có camera" description="Thêm một điểm giám sát để bắt đầu." />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tên</TableHead>
                <TableHead>Vị trí</TableHead>
                <TableHead>Ngưỡng đông</TableHead>
                <TableHead>Vạch đếm</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cameras.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.location || "-"}</TableCell>
                  <TableCell>{c.crowdThreshold}</TableCell>
                  <TableCell>{c.linePosition ?? "Tắt"}</TableCell>
                  <TableCell><ActiveBadge active={c.active} on="Đang dùng" off="Tạm tắt" /></TableCell>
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
