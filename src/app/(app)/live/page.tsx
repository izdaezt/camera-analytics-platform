import { Cctv } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LiveMonitor } from "@/components/live/live-monitor";
import { EmptyState, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { can, requireUser } from "@/lib/auth";
import type { Feature } from "@/lib/contracts";
import { listCameras } from "@/lib/queries";

export default async function LivePage() {
  const user = await requireUser();
  const permitted = (["face", "plate", "crowd"] as Feature[]).filter((f) => can(user, `live.${f}`));
  if (!permitted.length) redirect("/forbidden"); // cần ít nhất một quyền live.*
  const cameras = await listCameras({ activeOnly: true });
  const manage = can(user, "cameras.manage");

  return (
    <>
      <PageHeader title="Giám sát" description="Nhận diện trực tiếp từ webcam hoặc ảnh tải lên" />
      {cameras.length === 0 ? (
        <EmptyState icon={Cctv} title="Chưa có camera đang dùng" description={manage ? "Thêm một điểm giám sát trước." : "Nhờ quản trị viên thêm điểm giám sát."}>
          {manage && <Button asChild><Link href="/cameras">Thêm camera</Link></Button>}
        </EmptyState>
      ) : (
        <LiveMonitor cameras={cameras} permitted={permitted} canModels={can(user, "models.manage")} />
      )}
    </>
  );
}
